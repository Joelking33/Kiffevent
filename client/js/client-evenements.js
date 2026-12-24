(async function(){
  'use strict';

  /* ================= Données (exemples, sans backend) ================= */
  const MAXP = 100000, PER_PAGE = 8;
  const MONTHS = ['Janv.','Févr.','Mars','Avr.','Mai','Juin','Juil.','Août','Sept.','Oct.','Nov.','Déc.'];

  const CATS = [
    {k:'all',        l:'Toutes les catégories', i:'grid'},
    {k:'concerts',   l:'Concerts',              b:'Concert',    i:'music'},
    {k:'sport',      l:'Sport',                 b:'Sport',      i:'ball'},
    {k:'theatre',    l:'Théâtre & Spectacles',  b:'Théâtre',    i:'masks'},
    {k:'conferences',l:'Conférences',           b:'Conférence', i:'mic'},
    {k:'festivals',  l:'Festivals',             b:'Festival',   i:'spark'},
    {k:'formation',  l:'Formation',             b:'Formation',  i:'book'},
    {k:'autres',     l:'Autres',                b:'Autres',     i:'dots'}
  ];
  const CAT = Object.fromEntries(CATS.map(c => [c.k, c]));

  /* Source unique : js/client-data.js (window.KIFF.events), la même que la fiche et la commande.
     Les événements créés par un organisateur (localStorage « kiffevent:createdEvents ») y sont déjà fusionnés. */
  const CAT_KEY = {'Concerts':'concerts','Sport':'sport','Théâtre':'theatre','Conférences':'conferences','Festivals':'festivals','Formation':'formation'};
  await ClientAPI.ready();
  const today = new Date(); today.setHours(0,0,0,0);
  let SRC = [];
  try { SRC = await ClientAPI.getEvents(); }
  catch (err) {
    const g = document.getElementById('grid');
    if (g) ClientUI.state.error(g, err.message, () => location.reload());
    return;
  }
  const EVENTS = SRC.map((e,i) => ({
    id: e.id,                                             // même identifiant que evenement.html?id= et commande.html?id=
    title: e.title,
    cat: CAT_KEY[e.cat] || 'autres',
    city: (e.city || '').split(',').pop().trim() || 'Abidjan',
    venue: e.place,
    date: KIFF.startDate(e),
    price: Math.min.apply(null, e.tickets.map(t => t.price)),
    rating: e.rating, reviews: e.reviewsCount,
    featured: e.tag === 'EN VEDETTE', ended: e.ended,
    order: i, image: e.image
  }));
  const CITIES = [...new Set(EVENTS.map(e => e.city))].sort((a,b) => a.localeCompare(b,'fr'));

  function imgHTML(e){
    return `<img src="${esc(e.image)}" alt="" loading="lazy" decoding="async">`;
  }

  /* ================= Outils ================= */
  const $ = (s,ctx=document) => ctx.querySelector(s);
  const $$ = (s,ctx=document) => [...ctx.querySelectorAll(s)];
  const ico = (n,cls='') => `<svg class="ic ${cls}"><use href="#i-${n}"/></svg>`;
  const fmt = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g,'\u00a0');
  const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const pad = n => String(n).padStart(2,'0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
  const esc = s => s.replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const shortK = n => n>=1000 ? (n/1000).toFixed(1).replace('.',',')+'k' : String(n);

  let favs = new Set(await ClientAPI.getFavorites());

  /* ================= État ================= */
  const state = {q:'', cat:'all', city:'all', from:'', to:'', pmin:0, pmax:MAXP, sort:'recent', view:'grid', page:1};

  /* Périodes prédéfinies */
  function presetRange(k){
    const d0 = new Date(today), dow = (d0.getDay()+6)%7; // lundi = 0
    if(k==='week'){ const e=new Date(d0); e.setDate(d0.getDate()+(6-dow)); return [iso(d0),iso(e)]; }
    if(k==='weekend'){
      const s=new Date(d0); if(dow<5) s.setDate(d0.getDate()+(5-dow));
      const e=new Date(d0); e.setDate(d0.getDate()+(6-dow));
      return [iso(s),iso(e)];
    }
    if(k==='month'){ const e=new Date(d0.getFullYear(), d0.getMonth()+1, 0); return [iso(d0),iso(e)]; }
    return ['',''];
  }
  const PRICE_PRESETS = {all:[0,MAXP], free:[0,0], lt10:[0,10000], mid:[10000,25000], gt25:[25000,MAXP]};

  /* ================= Éléments ================= */
  const el = {
    grid:$('#grid'), count:$('#count'), pag:$('#pagination'), cats:$('#cats'), results:$('#results'),
    q:$('#q'), selCity:$('#selCity'), selDate:$('#selDate'), selPrice:$('#selPrice'), selSort:$('#selSort'),
    dFrom:$('#dFrom'), dTo:$('#dTo'), dateToggle:$('#dateToggle'), datePanel:$('#datePanel'), dateLabel:$('#dateLabel'),
    rMin:$('#rMin'), rMax:$('#rMax'), pMin:$('#pMin'), pMax:$('#pMax'), range:$('#range'),
    filters:$('#filters'), backdrop:$('#backdrop'), openF:$('#openFilters'), closeF:$('#closeFilters'), fCount:$('#fCount'),
    nav:$('#mainNav'), burger:$('#burger')
  };

  /* ================= Rendu ================= */
  function buildStatic(){
    el.cats.innerHTML = CATS.map(c =>
      `<button type="button" class="cat" data-cat="${c.k}" aria-pressed="${c.k==='all'}">${ico(c.i, c.k==='autres'?'fill':'')}<span>${c.l}</span></button>`
    ).join('');
    el.selCity.innerHTML = `<option value="all">Lieu</option>` + CITIES.map(c => `<option>${esc(c)}</option>`).join('');
  }

  function cardHTML(e){
    const c = CAT[e.cat];
    const label = e.ended ? 'Terminé' : (e.featured ? 'En vedette' : c.b);
    const badgeCls = e.ended ? 'b-ended' : (e.featured ? 'b-featured' : 'b-'+e.cat);
    const d = e.date;
    const dateTxt = `${pad(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()} • ${pad(d.getHours())}h${pad(d.getMinutes())}`;
    const price = e.price===0 ? 'Gratuit' : `${fmt(e.price)} <small>FCFA</small>`;
    const on = favs.has(e.id);
    return `<article class="card" data-id="${esc(e.id)}">
      <div class="media">${imgHTML(e)}
        <span class="badge ${badgeCls}">${label}</span>
        <button class="fav" type="button" data-id="${e.id}" aria-pressed="${on}" aria-label="${on?'Retirer des favoris':'Ajouter aux favoris'} : ${esc(e.title)}">${ico('heart')}</button>
      </div>
      <div class="body">
        <h3 class="title"><a class="card-link" href="evenement.html?id=${encodeURIComponent(e.id)}">${esc(e.title)}</a></h3>
        <p class="meta">${ico('calendar')}<span>${dateTxt}</span></p>
        <p class="meta">${ico('pin')}<span>${esc(e.venue)}${e.city==='En ligne' ? '' : ', '+esc(e.city)}</span></p>
        <div class="foot">
          <span class="price">${price}</span>
          <span class="rating">${ico('star','fill')}${(e.rating||0).toFixed(1).replace('.',',')} <em>(${shortK(e.reviews)})</em></span>
        </div>
      </div>
    </article>`;
  }

  function filtered(){
    const q = norm(state.q.trim());
    const from = state.from ? new Date(state.from+'T00:00:00') : null;
    const to = state.to ? new Date(state.to+'T23:59:59') : null;
    const list = EVENTS.filter(e => {
      if(state.cat!=='all' && e.cat!==state.cat) return false;
      if(state.city!=='all' && e.city!==state.city) return false;
      if(q && !norm(`${e.title} ${e.venue} ${e.city} ${CAT[e.cat].l}`).includes(q)) return false;
      if(e.price < state.pmin) return false;
      if(state.pmax < MAXP && e.price > state.pmax) return false;
      if(from && e.date < from) return false;
      if(to && e.date > to) return false;
      return true;
    });
    const by = {
      recent:(a,b)=>a.order-b.order,
      date:(a,b)=>a.date-b.date,
      'price-asc':(a,b)=>a.price-b.price || a.order-b.order,
      'price-desc':(a,b)=>b.price-a.price || a.order-b.order,
      rating:(a,b)=>b.rating-a.rating || b.reviews-a.reviews
    };
    return list.sort(by[state.sort]);
  }

  function pageList(cur,total){
    const s = new Set([1,total,cur-1,cur,cur+1]);
    if(cur<=3){ s.add(2); s.add(3); }
    if(cur>=total-2){ s.add(total-1); s.add(total-2); }
    const arr = [...s].filter(n => n>=1 && n<=total).sort((a,b)=>a-b), out=[];
    arr.forEach((n,i) => { if(i && n-arr[i-1]>1) out.push('…'); out.push(n); });
    return out;
  }

  function activeCount(){
    let n = 0;
    if(state.cat!=='all') n++;
    if(state.city!=='all') n++;
    if(state.from || state.to) n++;
    if(state.pmin>0 || state.pmax<MAXP) n++;
    if(state.q.trim()) n++;
    return n;
  }

  function render(){
    const list = filtered();
    const total = Math.max(1, Math.ceil(list.length / PER_PAGE));
    if(state.page > total) state.page = total;
    const slice = list.slice((state.page-1)*PER_PAGE, state.page*PER_PAGE);

    el.grid.classList.toggle('is-list', state.view==='list');
    el.grid.innerHTML = slice.length ? slice.map(cardHTML).join('') : `
      <div class="empty">${ico('empty')}
        <h2>Aucun événement trouvé</h2>
        <p>Essayez d’élargir la recherche, la période ou la fourchette de prix.</p>
        <button class="btn btn-primary" type="button" data-reset>Réinitialiser les filtres</button>
      </div>`;
    el.count.textContent = `${list.length} événement${list.length>1?'s':''} trouvé${list.length>1?'s':''}`;

    if(list.length && total>1){
      const cur = state.page;
      el.pag.hidden = false;
      el.pag.innerHTML =
        `<button class="pg" type="button" data-page="${cur-1}" ${cur===1?'disabled':''} aria-label="Page précédente">${ico('chev','flip')}</button>` +
        pageList(cur,total).map(p => p==='…'
          ? `<span class="pg-gap" aria-hidden="true">…</span>`
          : `<button class="pg" type="button" data-page="${p}" ${p===cur?'aria-current="page"':''} aria-label="Page ${p}">${p}</button>`).join('') +
        `<button class="pg" type="button" data-page="${cur+1}" ${cur===total?'disabled':''} aria-label="Page suivante">${ico('chev','flip-r')}</button>`;
    } else { el.pag.hidden = true; el.pag.innerHTML = ''; }

    $$('.cat').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cat===state.cat)));
    const n = activeCount();
    el.fCount.hidden = n===0; el.fCount.textContent = n;
  }

  /* ================= Synchronisation des champs ================= */
  function paintRange(){
    const a=+el.rMin.value, b=+el.rMax.value;
    el.range.style.setProperty('--a', a/MAXP);
    el.range.style.setProperty('--b', b/MAXP);
    el.rMin.style.zIndex = a >= MAXP-5000 ? 3 : 1;
    el.rMax.style.zIndex = 2;
  }
  const priceTxt = p => p>=MAXP ? fmt(MAXP)+'+' : fmt(p);
  function writeDraft(){
    el.dFrom.value = state.from; el.dTo.value = state.to;
    el.rMin.value = state.pmin; el.rMax.value = state.pmax;
    el.pMin.value = priceTxt(state.pmin); el.pMax.value = priceTxt(state.pmax);
    paintRange(); paintDateLabel();
  }
  function paintDateLabel(){
    const f = v => { const d=new Date(v+'T00:00:00'); return `${d.getDate()} ${MONTHS[d.getMonth()].toLowerCase()}`; };
    const a=el.dFrom.value, b=el.dTo.value;
    if(a||b){
      el.dateLabel.className='val';
      el.dateLabel.textContent = a&&b ? `${f(a)} – ${f(b)}` : a ? `À partir du ${f(a)}` : `Jusqu’au ${f(b)}`;
    } else { el.dateLabel.className='ph'; el.dateLabel.textContent='Sélectionner une période'; }
  }
  function syncToolbar(){
    el.selCity.value = state.city;
    el.selSort.value = state.sort;
    let dv = 'all';
    if(state.from || state.to){
      dv = 'custom';
      ['week','weekend','month'].forEach(k => { const [a,b]=presetRange(k); if(a===state.from && b===state.to) dv=k; });
    }
    el.selDate.value = dv;
    let pv = 'custom';
    Object.entries(PRICE_PRESETS).forEach(([k,[a,b]]) => { if(a===state.pmin && b===state.pmax) pv=k; });
    el.selPrice.value = pv;
    if(state.from || state.to){ el.datePanel.hidden=false; el.dateToggle.setAttribute('aria-expanded','true'); }
  }
  function update(resetPage=true){ if(resetPage) state.page=1; writeDraft(); syncToolbar(); render(); }

  /* ================= Événements ================= */
  // Recherche (en direct)
  let t; el.q.addEventListener('input', () => { clearTimeout(t); t=setTimeout(()=>{ state.q=el.q.value; state.page=1; render(); },140); });
  $('#searchForm').addEventListener('submit', e => { e.preventDefault(); state.q=el.q.value; state.page=1; render(); });

  // Catégories
  el.cats.addEventListener('click', e => {
    const b = e.target.closest('.cat'); if(!b) return;
    state.cat = b.dataset.cat; state.page=1; render();
  });

  // Barre d'outils
  el.selCity.addEventListener('change', () => { state.city=el.selCity.value; update(); });
  el.selSort.addEventListener('change', () => { state.sort=el.selSort.value; update(); });
  el.selDate.addEventListener('change', () => {
    if(el.selDate.value==='custom') return;
    const [a,b] = presetRange(el.selDate.value); state.from=a; state.to=b; update();
    if(!a && !b){ el.datePanel.hidden=true; el.dateToggle.setAttribute('aria-expanded','false'); }
  });
  el.selPrice.addEventListener('change', () => {
    const p = PRICE_PRESETS[el.selPrice.value]; if(!p) return;
    state.pmin=p[0]; state.pmax=p[1]; update();
  });
  $$('.view button').forEach(b => b.addEventListener('click', () => {
    state.view=b.dataset.view;
    $$('.view button').forEach(x => x.setAttribute('aria-pressed', String(x===b)));
    render();
  }));

  // Filtres (colonne gauche)
  el.dateToggle.addEventListener('click', () => {
    const open = el.datePanel.hidden;
    el.datePanel.hidden = !open; el.dateToggle.setAttribute('aria-expanded', String(open));
  });
  [el.dFrom, el.dTo].forEach(i => i.addEventListener('input', paintDateLabel));

  el.rMin.addEventListener('input', () => {
    if(+el.rMin.value > +el.rMax.value) el.rMin.value = el.rMax.value;
    el.pMin.value = priceTxt(+el.rMin.value); paintRange();
  });
  el.rMax.addEventListener('input', () => {
    if(+el.rMax.value < +el.rMin.value) el.rMax.value = el.rMin.value;
    el.pMax.value = priceTxt(+el.rMax.value); paintRange();
  });
  function fromText(input, range, isMax){
    const digits = input.value.replace(/\D/g,'');
    let v = digits==='' ? (isMax?MAXP:0) : Math.min(MAXP, parseInt(digits,10));
    if(isMax && v < +el.rMin.value) v = +el.rMin.value;
    if(!isMax && v > +el.rMax.value) v = +el.rMax.value;
    range.value = v; input.value = priceTxt(+range.value); paintRange();
  }
  el.pMin.addEventListener('change', () => fromText(el.pMin, el.rMin, false));
  el.pMax.addEventListener('change', () => fromText(el.pMax, el.rMax, true));
  [el.pMin, el.pMax].forEach(i => i.addEventListener('focus', () => i.select()));

  $('#apply').addEventListener('click', () => {
    let a=el.dFrom.value, b=el.dTo.value;
    if(a && b && a>b) [a,b]=[b,a];
    state.from=a; state.to=b;
    state.pmin=+el.rMin.value; state.pmax=+el.rMax.value;
    update(); closeDrawer();
  });

  function resetAll(){
    Object.assign(state, {q:'', cat:'all', city:'all', from:'', to:'', pmin:0, pmax:MAXP});
    el.q.value=''; el.datePanel.hidden=true; el.dateToggle.setAttribute('aria-expanded','false');
    update();
  }
  $('#reset').addEventListener('click', resetAll);
  el.grid.addEventListener('click', e => {
    if(e.target.closest('[data-reset]')){ resetAll(); return; }
    const fav = e.target.closest('.fav'); if(!fav) return;
    const id = fav.dataset.id, ev = EVENTS.find(x => x.id===id), on = !favs.has(id);
    ClientAPI.toggleFavorite(id); on ? favs.add(id) : favs.delete(id);
    fav.setAttribute('aria-pressed', String(on));
    fav.setAttribute('aria-label', `${on?'Retirer des favoris':'Ajouter aux favoris'} : ${ev.title}`);
  });

  // Pagination
  el.pag.addEventListener('click', e => {
    const b = e.target.closest('[data-page]'); if(!b || b.disabled) return;
    state.page = +b.dataset.page; render();
    el.results.scrollIntoView({behavior: reduceMotion() ? 'auto' : 'smooth', block:'start'});
  });

  // Tiroir de filtres (mobile)
  function openDrawer(){
    el.filters.classList.add('open'); el.backdrop.classList.add('show'); document.body.classList.add('no-scroll');
    el.closeF.focus({preventScroll:true});
  }
  function closeDrawer(){
    if(!el.filters.classList.contains('open')) return;
    el.filters.classList.remove('open'); el.backdrop.classList.remove('show'); document.body.classList.remove('no-scroll');
    if(window.matchMedia('(max-width:900px)').matches) el.openF.focus({preventScroll:true});
  }
  el.openF.addEventListener('click', openDrawer);
  el.closeF.addEventListener('click', closeDrawer);
  el.backdrop.addEventListener('click', closeDrawer);

  // Menu (mobile)
  el.burger.addEventListener('click', () => {
    const open = el.nav.classList.toggle('open');
    el.burger.setAttribute('aria-expanded', String(open));
    el.burger.setAttribute('aria-label', open ? 'Fermer le menu' : 'Ouvrir le menu');
  });
  document.addEventListener('keydown', e => {
    if(e.key!=='Escape') return;
    closeDrawer();
    if(el.nav.classList.contains('open')){ el.nav.classList.remove('open'); el.burger.setAttribute('aria-expanded','false'); el.burger.focus(); }
  });
  window.matchMedia('(min-width:901px)').addEventListener('change', e => {
    if(e.matches){ closeDrawer(); el.nav.classList.remove('open'); el.burger.setAttribute('aria-expanded','false'); }
  });

  // Placeholder plus court sur petit écran
  const mqSmall = window.matchMedia('(max-width:560px)');
  const setPh = () => { el.q.placeholder = mqSmall.matches ? 'Événement, artiste, lieu…' : 'Rechercher un événement, un artiste, un lieu...'; };
  mqSmall.addEventListener('change', setPh); setPh();

  /* ================= Init ================= */
  buildStatic();
  update(false);
})();
