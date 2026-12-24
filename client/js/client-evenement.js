/* ==========================================================
   evenement.js — page de détail d'un événement
   Lit l'événement demandé dans l'adresse (evenement.html?id=...),
   récupère ses informations dans events-data.js et construit la page.
   ========================================================== */
(async function () {
  "use strict";

  /* ---------- Outils ---------- */
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ico = (n, cls = "") => `<svg class="ev-i ${cls}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
  const CAT_LABEL = { Concerts: "Concert", Sport: "Sport", Théâtre: "Théâtre", Conférences: "Conférence", Festivals: "Festival", Formation: "Formation", Autres: "Autre" };
  const initials = name => String(name).split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase();
  const AVATAR_COLORS = ["#179be8", "#0a76b8", "#5bb8ee", "#0f5f95", "#2b8fd0"];
  const pad = n => String(n).padStart(2, "0");
  const fcfa = KIFF.fcfa;

  const root = document.getElementById("evRoot");
  await ClientAPI.ready();
  let ev = null;
  try { ev = await ClientAPI.getEvent(new URLSearchParams(location.search).get("id")); } catch (_) { ev = null; }

  if (!ev) {
    document.title = "Événement introuvable — KiffEvent";
    root.innerHTML = `
      <section class="ev-notfound">
        <h1>Événement introuvable</h1>
        <p>Cet événement n’existe pas ou n’est plus disponible.</p>
        <a class="ev-buy" href="evenements.html">Voir tous les événements</a>
      </section>`;
    return;
  }

  document.title = `${ev.title} — KiffEvent`;
  const metaDesc = document.querySelector('meta[name="description"]');
  if (metaDesc && ev.description[0]) metaDesc.content = ev.description[0];

  /* ---------- Données dérivées ---------- */
  const gallery = (ev.gallery && ev.gallery.length ? ev.gallery : [ev.image]).slice(0, 8);
  const bigImg = u => u.replace("w=900", "w=1400");
  const org = ev.organizer || null;
  const maxOf = t => Math.min(t.max || 10, t.remaining == null ? 10 : t.remaining);
  const qty = {};
  ev.tickets.forEach(t => { qty[t.id] = 0; });
  const startTime = KIFF.startDate(ev).getTime();
  let salesOpen = startTime > Date.now();

  const reviewsLabel = KIFF.compact(ev.reviewsCount);
  const TABS = [
    ["description", "Description"],
    ["billets", "Billets"],
    ["lieu", "Lieu"],
    ["programme", "Programme"],
    ["avis", ev.reviewsCount ? `Avis (${reviewsLabel})` : "Avis"],
    ["organisateur", "Organisateur"]
  ].filter(([k]) => (k !== "programme" || ev.program.length) && (k !== "avis" || ev.rating) && (k !== "organisateur" || org));

  const stars = (value, big) =>
    `<span class="ev-stars${big ? " big" : ""}" style="--pct:${Math.max(0, Math.min(100, value / 5 * 100))}%" role="img" aria-label="Note : ${value} sur 5"></span>`;

  /* ---------- Sections ---------- */
  function crumbsHTML() {
    return `
      <div class="ev-crumbs">
        <a class="ev-back" id="evBack" href="../index.html#evenements">${ico("arrow-l")}Retour</a>
        <nav aria-label="Fil d’Ariane">
          <ol>
            <li><a href="../index.html">Accueil</a></li>
            <li><a href="../index.html#evenements">Événements</a></li>
            <li><a href="../index.html?cat=${encodeURIComponent(ev.cat)}#evenements">${esc(ev.cat)}</a></li>
            <li aria-current="page">${esc(ev.title)}</li>
          </ol>
        </nav>
      </div>`;
  }

  function galleryHTML() {
    const multi = gallery.length > 1;
    return `
      <div class="ev-gallery" id="evGallery" tabindex="0" role="group" aria-roledescription="carrousel" aria-label="Photos de l’événement">
        <img id="galImg" src="${esc(bigImg(gallery[0]))}" alt="${esc(ev.title)} — photo 1 sur ${gallery.length}" />
        ${ev.featured ? `<span class="ev-feat">EN VEDETTE</span>` : ""}
        <div class="ev-round-group">
          <button class="ev-round" type="button" data-fav aria-pressed="false" aria-label="Ajouter aux favoris">${ico("heart")}</button>
        </div>
        ${multi ? `
        <button class="ev-gal-nav prev" id="galPrev" type="button" aria-label="Photo précédente">${ico("chev-l")}</button>
        <button class="ev-gal-nav next" id="galNext" type="button" aria-label="Photo suivante">${ico("chev-r")}</button>
        <span class="ev-gal-count">${ico("image")}<span id="galCount">1/${gallery.length}</span></span>` : ""}
      </div>`;
  }

  function infoHTML() {
    const avatars = [0, 1, 2, 3].map(i => `<span style="background:${AVATAR_COLORS[i]}">${ico("user")}</span>`).join("");
    return `
      <div class="ev-info">
        <span class="ev-cat">${esc(CAT_LABEL[ev.cat] || ev.cat)}</span>
        <h1 class="ev-title">${esc(ev.title)}</h1>

        <div class="ev-rating">
          ${ev.rating ? `${ico("star", "fill ev-gold")}<b>${ev.rating.toFixed(1)}</b><span class="ev-muted">(${reviewsLabel} avis)</span>` : ""}
          ${ev.rating && ev.popular ? `<span class="ev-sep" aria-hidden="true"></span>` : ""}
          ${ev.popular ? `<span class="ev-pop">${ico("flame")}Très populaire</span>` : ""}
        </div>

        <ul class="ev-facts">
          <li>${ico("calendar")}<span>${esc(KIFF.longDate(ev))}</span></li>
          <li>${ico("clock")}<span>${esc(ev.time)}${ev.doors ? ` (Ouverture des portes : ${esc(ev.doors)})` : ""}</span></li>
          <li>${ico("pin")}<span>${esc([ev.place, ev.city].filter(Boolean).join(", "))}</span>
              <a class="ev-link" href="${esc(KIFF.mapUrl(ev))}" target="_blank" rel="noopener">Voir sur la carte</a></li>
        </ul>

        ${ev.interested ? `
        <div class="ev-interested">
          <span class="ev-avatars" aria-hidden="true">${avatars}</span>
          <span>+${ev.interested} participants intéressés</span>
        </div>` : ""}

        <div class="ev-countdown" id="evCountdown" role="timer">
          <p id="cdTitle">L’événement commence dans</p>
          <div class="ev-cd" id="cdGrid">
            <div><strong id="cdD">00</strong><span>Jours</span></div><i>:</i>
            <div><strong id="cdH">00</strong><span>Heures</span></div><i>:</i>
            <div><strong id="cdM">00</strong><span>Min</span></div><i>:</i>
            <div><strong id="cdS">00</strong><span>Sec</span></div>
          </div>
        </div>
      </div>`;
  }

  function descriptionPanel() {
    const url = encodeURIComponent(location.href), txt = encodeURIComponent(ev.title);
    return `
      <h2 class="ev-h2">À propos de l’événement</h2>
      ${ev.description.map(p => `<p class="ev-text">${esc(p)}</p>`).join("")}
      ${ev.features.length ? `<ul class="ev-chips">${ev.features.map(f => `<li>${ico("check-c")}${esc(f)}</li>`).join("")}</ul>` : ""}
      ${ev.audience ? `<h2 class="ev-h2">À qui s’adresse cet événement ?</h2><p class="ev-text">${esc(ev.audience)}</p>` : ""}
      <h2 class="ev-h2">Partager l’événement</h2>
      <div class="ev-share">
        <a class="ev-share-btn fb" href="https://www.facebook.com/sharer/sharer.php?u=${url}" target="_blank" rel="noopener" aria-label="Partager sur Facebook"><b>f</b></a>
        <a class="ev-share-btn wa" href="https://wa.me/?text=${txt}%20${url}" target="_blank" rel="noopener" aria-label="Partager sur WhatsApp">${ico("chat")}</a>
        <a class="ev-share-btn tw" href="https://twitter.com/intent/tweet?text=${txt}&url=${url}" target="_blank" rel="noopener" aria-label="Partager sur X"><b>X</b></a>
        <button class="ev-share-btn cp" id="copyBtn" type="button" aria-label="Copier le lien">${ico("link")}</button>
      </div>`;
  }

  function ticketsPanel() {
    return `
      <h2 class="ev-h2">Types de billets</h2>
      <ul class="ev-tk-detail">
        ${ev.tickets.map(t => `
          <li style="--tk:${esc(t.color || "#179be8")}">
            <div><strong>${esc(t.name)}</strong>${t.badge ? `<span class="ev-tk-badge">${esc(t.badge)}</span>` : ""}<p>${esc(t.desc)}</p></div>
            <span class="ev-tk-amount">${fcfa(t.price)}</span>
          </li>`).join("")}
      </ul>
      <h2 class="ev-h2">Conditions</h2>
      <ul class="ev-list">${ev.policies.map(p => `<li>${ico("check-c")}<span>${esc(p)}</span></li>`).join("")}</ul>`;
  }

  function venuePanel() {
    return `
      <h2 class="ev-h2">Lieu de l’événement</h2>
      <div class="ev-venue">
        <span class="ev-venue-ic">${ico("pin")}</span>
        <div>
          <strong>${esc(ev.place)}</strong>
          ${ev.city ? `<span>${esc(ev.city)}</span>` : ""}
          ${ev.address ? `<span>${esc(ev.address)}</span>` : ""}
        </div>
        <a class="ev-btn-outline" href="${esc(KIFF.mapUrl(ev))}" target="_blank" rel="noopener">Voir sur la carte</a>
      </div>
      ${ev.doors ? `<p class="ev-text">Ouverture des portes à <b>${esc(ev.doors)}</b>, début de l’événement à <b>${esc(ev.time)}</b>.</p>` : ""}
      <p class="ev-text ev-muted">Les informations d’accès complémentaires sont envoyées avec votre billet.</p>`;
  }

  function programPanel() {
    return `
      <h2 class="ev-h2">Programme</h2>
      <ol class="ev-timeline">
        ${ev.program.map(p => `
          <li><time>${esc(p.time)}</time><div><strong>${esc(p.title)}</strong>${p.desc ? `<span>${esc(p.desc)}</span>` : ""}</div></li>`).join("")}
      </ol>`;
  }

  function reviewsPanel() {
    const dist = ev.ratingDist || [];
    return `
      <h2 class="ev-h2">Avis des participants</h2>
      <div class="ev-score-box">
        <div class="ev-score">
          <strong>${ev.rating.toFixed(1)}</strong>
          ${stars(ev.rating, true)}
          <span class="ev-muted">${reviewsLabel} avis</span>
        </div>
        ${dist.length ? `
        <div class="ev-dist">
          ${dist.map((v, i) => `<div><span>${5 - i} ★</span><i><b style="width:${v}%"></b></i><span>${v}%</span></div>`).join("")}
        </div>` : ""}
      </div>
      ${ev.reviews.length ? `
      <ul class="ev-reviews">
        ${ev.reviews.map((r, i) => `
          <li>
            <div class="ev-rv-top">
              <span class="ev-org-logo sm" style="background:${AVATAR_COLORS[i % AVATAR_COLORS.length]}">${esc(initials(r.name))}</span>
              <div><strong>${esc(r.name)}</strong><span class="ev-muted">${esc(r.when || "")}</span></div>
              ${stars(r.rating)}
            </div>
            <p>${esc(r.text)}</p>
          </li>`).join("")}
      </ul>` : ""}`;
  }

  function orgLogo(size) {
    return `<span class="ev-org-logo ${size || ""}" aria-hidden="true">${esc(org.initials || initials(org.name))}</span>`;
  }

  function organizerPanel() {
    return `
      <h2 class="ev-h2">Organisateur</h2>
      <div class="ev-org-big">
        ${orgLogo("lg")}
        <div>
          <strong>${esc(org.name)} ${org.verified ? `<span class="ev-ver" title="Organisateur vérifié">${ico("verified")}</span>` : ""}</strong>
          ${org.eventsCount ? `<span class="ev-muted">+${org.eventsCount} événements organisés</span>` : ""}
        </div>
      </div>
      ${org.about ? `<p class="ev-text">${esc(org.about)}</p>` : ""}
      <button class="ev-btn-outline" type="button" data-soon="Le profil de l’organisateur sera bientôt disponible.">Voir le profil</button>`;
  }

  const PANELS = {
    description: descriptionPanel, billets: ticketsPanel, lieu: venuePanel,
    programme: programPanel, avis: reviewsPanel, organisateur: () => (org ? organizerPanel() : "")
  };

  function ticketBoxHTML() {
    return `
      <aside class="ev-ticket" id="evTicket" aria-labelledby="tkTitle">
        <h2 id="tkTitle">Choisir un billet</h2>
        <ul class="ev-tk-list">
          ${ev.tickets.map(t => {
            const low = t.remaining != null && t.remaining > 0 && t.remaining <= 10;
            const out = t.remaining === 0;
            return `
            <li class="ev-tk" data-id="${esc(t.id)}" style="--tk:${esc(t.color || "#179be8")}">
              <div class="ev-tk-info">
                <div class="ev-tk-name"><strong>${esc(t.name)}</strong>${t.badge ? `<span class="ev-tk-badge">${esc(t.badge)}</span>` : ""}</div>
                <p>${esc(t.desc)}</p>
                ${low ? `<small class="ev-tk-low">Plus que ${t.remaining} places</small>` : ""}
                ${out ? `<small class="ev-tk-low">Épuisé</small>` : ""}
              </div>
              <div class="ev-tk-buy">
                <span class="ev-tk-price">${fcfa(t.price)}</span>
                <div class="ev-qty" role="group" aria-label="Quantité : ${esc(t.name)}">
                  <button type="button" data-act="dec" aria-label="Retirer un billet ${esc(t.name)}" disabled>−</button>
                  <output aria-live="polite">0</output>
                  <button type="button" data-act="inc" aria-label="Ajouter un billet ${esc(t.name)}" ${out ? "disabled" : ""}>+</button>
                </div>
              </div>
            </li>`;
          }).join("")}
        </ul>
        <div class="ev-total" id="evTotal" hidden><span>Total</span><strong id="evTotalVal"></strong></div>
        <button class="ev-buy" id="buyBtn" type="button">Acheter maintenant ${ico("ticket")}</button>
        <p class="ev-closed" id="evClosed" hidden>Les ventes sont terminées pour cet événement.</p>
        <p class="ev-secure">${ico("lock")}Paiement 100% sécurisé</p>
      </aside>`;
  }

  function sideHTML() {
    return `
      <aside class="ev-side" aria-label="Informations complémentaires">
        ${org ? `
        <section class="ev-card">
          <h2>Organisateur</h2>
          <div class="ev-org">
            ${orgLogo()}
            <div>
              <strong>${esc(org.name)} ${org.verified ? `<span class="ev-ver" title="Organisateur vérifié">${ico("verified")}</span>` : ""}</strong>
              ${org.verified ? `<span>Organisateur vérifié</span>` : ""}
              ${org.eventsCount ? `<span>+${org.eventsCount} événements organisés</span>` : ""}
            </div>
          </div>
          <button class="ev-btn-outline block" type="button" data-soon="Le profil de l’organisateur sera bientôt disponible.">Voir le profil</button>
        </section>` : ""}

        <section class="ev-card">
          <h2>Informations pratiques</h2>
          <dl class="ev-practical">
            <div>${ico("calendar")}<dt>Date</dt><dd>${esc(KIFF.shortDate(ev))}</dd></div>
            <div>${ico("clock")}<dt>Heure</dt><dd>${esc(ev.time)}</dd></div>
            <div>${ico("pin")}<dt>Lieu</dt><dd>${esc([ev.place, ev.city].filter(Boolean).join(", "))}
              <a class="ev-link" href="${esc(KIFF.mapUrl(ev))}" target="_blank" rel="noopener">Voir sur la carte</a></dd></div>
          </dl>
        </section>

        <section class="ev-card">
          <h2>Besoin d’aide ?</h2>
          <p class="ev-muted">Notre équipe est disponible pour vous accompagner.</p>
          <button class="ev-btn-outline block" type="button" data-soon="Le support sera bientôt disponible.">${ico("headset")}Contacter le support</button>
        </section>
      </aside>`;
  }

  /* ---------- Construction de la page ---------- */
  root.innerHTML = `
    ${crumbsHTML()}
    <section class="ev-top">
      ${galleryHTML()}
      ${infoHTML()}
    </section>

    <div class="ev-main-grid">
      <section class="ev-tabs-card">
        <div class="ev-tabs" role="tablist" aria-label="Détails de l’événement">
          ${TABS.map(([k, label], i) => `<button class="ev-tab" role="tab" id="tab-${k}" data-tab="${k}" aria-controls="panel-${k}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" type="button">${esc(label)}</button>`).join("")}
        </div>
        <div class="ev-panels">
          ${TABS.map(([k], i) => `<div class="ev-panel" role="tabpanel" id="panel-${k}" data-panel="${k}" aria-labelledby="tab-${k}" tabindex="0" ${i === 0 ? "" : "hidden"}>${PANELS[k]()}</div>`).join("")}
        </div>
        ${ticketBoxHTML()}
      </section>
      ${sideHTML()}
    </div>`;

  /* ==========================================================
     Comportements
     ========================================================== */

  /* ----- Retour ----- */
  function goBack(e) {
    if (document.referrer && history.length > 1) { e.preventDefault(); history.back(); }
    else if (e.currentTarget.tagName === "BUTTON") location.href = "../index.html#evenements";
  }
  $("#evBack").addEventListener("click", goBack);
  $("#navBack").addEventListener("click", goBack);
  $("#hdBell").addEventListener("click", () => showToast("Aucune nouvelle notification"));

  /* ----- Galerie ----- */
  const galImg = $("#galImg"), galCount = $("#galCount"), galleryEl = $("#evGallery");
  let gi = 0;
  function showImage(n) {
    gi = (n + gallery.length) % gallery.length;
    galImg.src = bigImg(gallery[gi]);
    galImg.alt = `${ev.title} — photo ${gi + 1} sur ${gallery.length}`;
    if (galCount) galCount.textContent = `${gi + 1}/${gallery.length}`;
  }
  if (gallery.length > 1) {
    $("#galPrev").addEventListener("click", () => showImage(gi - 1));
    $("#galNext").addEventListener("click", () => showImage(gi + 1));
    galleryEl.addEventListener("keydown", e => {
      if (e.key === "ArrowLeft") showImage(gi - 1);
      if (e.key === "ArrowRight") showImage(gi + 1);
    });
    let x0 = null;                                             // balayage au doigt
    galleryEl.addEventListener("touchstart", e => { x0 = e.touches[0].clientX; }, { passive: true });
    galleryEl.addEventListener("touchend", e => {
      if (x0 == null) return;
      const dx = e.changedTouches[0].clientX - x0;
      if (Math.abs(dx) > 45) showImage(gi + (dx < 0 ? 1 : -1));
      x0 = null;
    });
  }

  /* ----- Favoris ----- */
  const favBtns = $$("[data-fav]");
  function paintFav(on) {
    favBtns.forEach(b => {
      b.setAttribute("aria-pressed", String(on));
      b.setAttribute("aria-label", on ? "Retirer des favoris" : "Ajouter aux favoris");
    });
  }
  ClientAPI.getFavorites().then(list => paintFav(list.includes(ev.id)));
  favBtns.forEach(b => b.addEventListener("click", async () => {
    const on = await ClientAPI.toggleFavorite(ev.id);
    paintFav(on);
    showToast(on ? "Événement ajouté aux favoris" : "Retiré des favoris");
  }));

  /* ----- Partage ----- */
  async function copyLink() {
    const url = location.href;
    try { await navigator.clipboard.writeText(url); }
    catch (_) {
      const ta = document.createElement("textarea");
      ta.value = url; ta.style.cssText = "position:fixed;opacity:0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); } catch (__) {}
      ta.remove();
    }
    showToast("Lien copié");
  }
  const copyBtn = $("#copyBtn");
  if (copyBtn) copyBtn.addEventListener("click", copyLink);
  $$("[data-share]").forEach(b => b.addEventListener("click", () => {
    if (navigator.share) navigator.share({ title: ev.title, url: location.href }).catch(() => {});
    else copyLink();
  }));
  $$("[data-soon]").forEach(b => b.addEventListener("click", () => showToast(b.dataset.soon)));

  /* ----- Onglets (clavier : ← → Début Fin) ----- */
  const tabEls = $$(".ev-tab"), panelEls = $$(".ev-panel");
  function selectTab(key, focus) {
    tabEls.forEach(b => {
      const on = b.dataset.tab === key;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    });
    panelEls.forEach(p => { p.hidden = p.dataset.panel !== key; });
  }
  tabEls.forEach((b, i) => {
    b.addEventListener("click", () => selectTab(b.dataset.tab, false));
    b.addEventListener("keydown", e => {
      const map = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabEls.length - 1 };
      if (!(e.key in map)) return;
      e.preventDefault();
      selectTab(tabEls[(map[e.key] + tabEls.length) % tabEls.length].dataset.tab, true);
    });
  });

  /* ----- Billets ----- */
  const totalBox = $("#evTotal"), totalVal = $("#evTotalVal"), buyBtn = $("#buyBtn"), closedNote = $("#evClosed");

  function refreshTickets() {
    let total = 0, count = 0;
    ev.tickets.forEach(t => {
      const q = qty[t.id], li = $(`.ev-tk[data-id="${CSS.escape(t.id)}"]`);
      total += q * t.price; count += q;
      li.classList.toggle("is-on", q > 0);
      $("output", li).textContent = q;
      $('[data-act="dec"]', li).disabled = !salesOpen || q <= 0;
      $('[data-act="inc"]', li).disabled = !salesOpen || q >= maxOf(t);
    });
    totalBox.hidden = count === 0;
    totalVal.textContent = fcfa(total);
    return { total, count };
  }

  $(".ev-tk-list").addEventListener("click", e => {
    const btn = e.target.closest("[data-act]");
    if (!btn || btn.disabled) return;
    const t = ev.tickets.find(x => x.id === btn.closest(".ev-tk").dataset.id);
    qty[t.id] = Math.max(0, Math.min(maxOf(t), qty[t.id] + (btn.dataset.act === "inc" ? 1 : -1)));
    refreshTickets();
  });

  function setSalesOpen(open) {
    salesOpen = open;
    buyBtn.disabled = !open;
    closedNote.hidden = open;
    refreshTickets();
  }

  /* ----- Achat : on transmet le panier à la page de commande (commande.html) ----- */
  function goToCheckout() {
    if (!salesOpen) return;
    const items = ev.tickets.filter(t => qty[t.id] > 0)
      .map(t => ({ id: t.id, name: t.name, desc: t.desc, price: t.price, qty: qty[t.id], color: t.color }));
    if (!items.length) { showToast("Choisissez au moins un billet."); return; }
    const cart = {
      eventId: ev.id, title: ev.title, image: ev.image,
      dateLabel: KIFF.shortDate(ev), time: ev.time, place: ev.place, city: ev.city,
      items
    };
    try { sessionStorage.setItem("kiffevent:checkout", JSON.stringify(cart)); } catch (_) {}
    const target = "commande.html?id=" + encodeURIComponent(ev.id);
    // L'achat demande un compte : après connexion on revient directement à la commande
    location.href = ClientAPI.currentUser() ? target : "connexion.html?next=" + encodeURIComponent(target);
  }
  buyBtn.addEventListener("click", goToCheckout);

  /* ----- Compte à rebours ----- */
  const cd = { d: $("#cdD"), h: $("#cdH"), m: $("#cdM"), s: $("#cdS") }, cdBox = $("#evCountdown");
  let timer = null;
  function tick() {
    const diff = startTime - Date.now();
    if (diff <= 0) {
      cdBox.classList.add("is-over");
      $("#cdTitle").textContent = "Cet événement a déjà commencé";
      $("#cdGrid").hidden = true;
      setSalesOpen(false);
      clearInterval(timer);
      return;
    }
    const s = Math.floor(diff / 1000);
    cd.d.textContent = pad(Math.floor(s / 86400));
    cd.h.textContent = pad(Math.floor(s % 86400 / 3600));
    cd.m.textContent = pad(Math.floor(s % 3600 / 60));
    cd.s.textContent = pad(s % 60);
  }

  setSalesOpen(salesOpen);
  tick();
  if (salesOpen) timer = setInterval(tick, 1000);
})();
