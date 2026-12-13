/* KiffEvent — page d'accueil (un seul JS). Données : client/js/client-data.js (KIFF). Animations : GSAP + ScrollTrigger (assets/vendor). */
const DISPLAY_TITLES = {
  "fally-ipupa-live-abidjan": "Fally Ipupa Live Abidjan 2026",
  "finale-championnat-national": "Finale Championnat National",
  "abidjan-music-festival": "Abidjan Music Festival",
  "leadership-innovation": "Leadership & Innovation",
  "le-malade-imaginaire": "Le Malade imaginaire",
  "masterclass-creation-digitale": "Masterclass Création Digitale",
  "soiree-afrobeat": "Soirée Afrobeat"
};
const TAGS = { Concerts: "CONCERT", Sport: "SPORT", Festivals: "FESTIVAL", Conférences: "CONFÉRENCE", Théâtre: "THÉÂTRE", Formation: "FORMATION" };

/* Avis clients : uniquement de VRAIS avis (participants ou organisateurs qui ont réellement utilisé KiffEvent).
   Ajoutez-les ici (5 recommandés) ; tant que la liste est vide, la section reste masquée.
   Modèle : { name:"Prénom N.", city:"Abidjan", rating:5, text:"Leur message, avec leur accord.", event:"Nom de l'événement", photo:"assets/avis/prenom.jpg" }
   « photo » est facultatif (photo fournie par la personne avec son accord) ; sinon l'initiale s'affiche. */
/* ⚠ DONNÉES DE TEST : avis fictifs pour montrer le rendu de la section. À REMPLACER par de vrais avis avant la mise en ligne. */
const REVIEWS = [
  { name: "Awa Koné", city: "Cocody, Abidjan", rating: 5, text: "J'ai payé avec Wave en deux minutes et le billet est arrivé directement sur mon téléphone. À l'entrée, un scan et c'était réglé.", event: "Concert" },
  { name: "Kouadio Yao", city: "Yopougon, Abidjan", rating: 5, text: "Fini les files pour acheter les tickets. Je choisis, je paie en Orange Money, et je retrouve tout dans Mes billets.", event: "Match de gala" },
  { name: "Mariam Traoré", city: "Marcory, Abidjan", rating: 5, text: "Le billet est aux couleurs de la soirée, c'est joli et on a envie de le garder. Mes copines ont toutes pris le leur le même soir.", event: "Soirée Afrobeat" },
  { name: "Serge N'Guessan", city: "Bouaké", rating: 4, text: "Côté organisateur, mon équipe a contrôlé les entrées avec un simple lien, sans rien installer. Les ventes se suivent en direct.", event: "Festival" },
  { name: "Fatoumata Coulibaly", city: "Yamoussoukro", rating: 5, text: "Inscription rapide, paiement sécurisé et remboursement clair quand l'événement a été reporté. Je recommande.", event: "Théâtre" }
];

const CITIES = [
  { name: "Abidjan", slug: "abidjan", a: "#14439a", b: "#0c1f52" }, { name: "Yamoussoukro", slug: "yamoussoukro", a: "#0b7a52", b: "#063d29" },
  { name: "Bouaké", slug: "bouake", a: "#c2570c", b: "#612c06" }, { name: "San-Pédro", slug: "san-pedro", a: "#6d3fd1", b: "#362068" },
  { name: "Korhogo", slug: "korhogo", a: "#1b9bf0", b: "#193d96" }, { name: "Grand-Bassam", slug: "grand-bassam", a: "#0f6fc4", b: "#081640" }
];

const ICON = {
  cal: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>',
  pin: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6.2 6.8.8-5 4.7 1.3 6.7L12 17.5l-6 3.4 1.3-6.7-5-4.7 6.8-.8z"/></svg>'
};
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const MONTHS = ["JAN", "FÉV", "MAR", "AVR", "MAI", "JUN", "JUL", "AOÛ", "SEP", "OCT", "NOV", "DÉC"];
const dayMs = 86400000;
const daysFromNow = iso => { const d = new Date(iso + "T00:00:00"); const t = new Date(); t.setHours(0, 0, 0, 0); return Math.round((d - t) / dayMs); };

const events = KIFF.events.map(e => {
  const d = new Date(e.dateISO + "T00:00:00");
  const min = Math.min.apply(null, e.tickets.map(t => t.price));
  return {
    ...e,
    displayTitle: DISPLAY_TITLES[e.id] || e.title,
    tag: e.tag || TAGS[e.cat] || "AUTRE",
    minPrice: min,
    price: min === 0 ? "Gratuit" : "Dès " + KIFF.fcfa(min),
    day: d.getDate(), mon: MONTHS[d.getMonth()],
    dateLong: d.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" }) + " · " + e.time,
    inDays: daysFromNow(e.dateISO), dow: d.getDay()
  };
}).sort((a, b) => a.inDays - b.inDays);

const grid = document.getElementById("eventsGrid");
const upGrid = document.getElementById("upcomingGrid");
const toast = document.getElementById("toast");
const modal = document.getElementById("modal");
const modalTitle = document.getElementById("modalTitle");
let activeCategory = "all", activeWhen = "all", activeCity = "", search = "";

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(window.__toast);
  window.__toast = setTimeout(() => toast.classList.remove("show"), 2200);
}

function matches(e, withWhen) {
  const text = `${e.title} ${e.cat} ${e.place} ${e.city}`.toLowerCase();
  if (activeCategory !== "all" && e.cat !== activeCategory) return false;
  if (search && !text.includes(search.toLowerCase())) return false;
  if (activeCity && !e.city.toLowerCase().includes(activeCity.toLowerCase())) return false;
  if (withWhen) {
    if (activeWhen === "free" && e.minPrice !== 0) return false;
    if (activeWhen === "month" && !(e.inDays >= 0 && e.inDays <= 30)) return false;
    if (activeWhen === "weekend" && !((e.dow === 6 || e.dow === 0) && e.inDays >= 0 && e.inDays <= 7)) return false;
  }
  return true;
}

const evUrl = e => "client/evenement.html?id=" + encodeURIComponent(e.id);

function cardHTML(e) {
  return `<a class="ev-card" href="${evUrl(e)}" aria-label="${esc(e.displayTitle)}">
    <div class="ev-photo" style="background-image:url('${esc(e.image)}')"><span class="ev-tag">${esc(e.tag)}</span><span class="ev-price">${esc(e.price)}</span></div>
    <div class="ev-body"><h3>${esc(e.displayTitle)}</h3>
      <div class="ev-line">${ICON.cal}<span>${esc(e.dateLong)}</span></div>
      <div class="ev-line">${ICON.pin}<span>${esc(e.place)}</span></div></div></a>`;
}
function upHTML(e) {
  return `<a class="up-card" href="${evUrl(e)}" aria-label="${esc(e.displayTitle)}">
    <div class="up-photo" style="background-image:url('${esc(e.image)}')"></div>
    <div class="up-body"><div class="up-date"><b>${e.mon}</b><span>${e.day}</span></div>
    <div><h3>${esc(e.displayTitle)}</h3><p>${esc(e.place)} · ${esc(e.price)}</p></div></div></a>`;
}

function renderEvents() {
  const list = events.filter(e => matches(e, false));
  grid.innerHTML = list.length ? list.map(cardHTML).join("") : '<div class="empty">Aucun événement trouvé.</div>';
  const up = events.filter(e => matches(e, true));
  upGrid.innerHTML = up.length ? up.map(upHTML).join("") : '<div class="empty">Aucun événement pour ce filtre pour le moment.</div>';
  buildDots();
}

/* Points du slider (créés selon le nombre de cartes, mis à jour au défilement) */
const dotsBox = document.getElementById("sliderDots");
function buildDots() {
  const n = grid.querySelectorAll(".ev-card").length;
  dotsBox.innerHTML = n > 1 ? Array.from({ length: n }, (_, i) => `<i class="${i ? "" : "on"}"></i>`).join("") : "";
  grid.scrollLeft = 0;
}
grid.addEventListener("scroll", () => {
  const c = grid.querySelector(".ev-card"); if (!c) return;
  const step = c.getBoundingClientRect().width + 20;
  const i = Math.min(dotsBox.children.length - 1, Math.round(grid.scrollLeft / step));
  Array.from(dotsBox.children).forEach((d, k) => d.classList.toggle("on", k === i));
}, { passive: true });

function scrollToEvents() { document.getElementById("prochainement").scrollIntoView({ behavior: "smooth", block: "start" }); }

document.getElementById("searchForm").addEventListener("submit", e => {
  e.preventDefault();
  search = document.getElementById("searchInput").value.trim();
  renderEvents();
  document.getElementById("evenements").scrollIntoView({ behavior: "smooth" });
  showToast(search ? `Recherche : ${search}` : "Affichage de tous les événements");
});

/* Catégories : recliquer sur la catégorie active enlève le filtre */
document.querySelectorAll(".category").forEach(btn => {
  btn.addEventListener("click", () => {
    const same = btn.classList.contains("active");
    document.querySelectorAll(".category").forEach(x => x.classList.remove("active"));
    activeCategory = same ? "all" : btn.dataset.category;
    if (!same) btn.classList.add("active");
    renderEvents();
    document.getElementById("evenements").scrollIntoView({ behavior: "smooth", block: "start" });
  });
});

document.querySelectorAll("#whenChips .chip").forEach(chip => {
  chip.addEventListener("click", () => {
    document.querySelectorAll("#whenChips .chip").forEach(x => x.classList.remove("active"));
    chip.classList.add("active");
    activeWhen = chip.dataset.when;
    renderEvents();
  });
});

/* Villes : un clic filtre les grilles, un second clic enlève le filtre */
const citiesRow = document.getElementById("citiesRow");
citiesRow.innerHTML = CITIES.map(c => `<button class="city" type="button" data-city="${esc(c.name)}" style="background-image:url('assets/cities/${c.slug}.svg'),linear-gradient(160deg,${c.a},${c.b})"><span>${esc(c.name)}</span></button>`).join("");
citiesRow.querySelectorAll(".city").forEach(b => b.addEventListener("click", () => {
  const same = b.classList.contains("active");
  citiesRow.querySelectorAll(".city").forEach(x => x.classList.remove("active"));
  activeCity = same ? "" : b.dataset.city;
  if (!same) b.classList.add("active");
  renderEvents();
  if (!same) {
    const any = events.some(e => matches(e, true));
    showToast(any ? "Événements à " + b.dataset.city : "Pas encore d'événement à " + b.dataset.city);
    scrollToEvents();
  }
}));

document.getElementById("seeAll").addEventListener("click", () => {
  activeCategory = "all"; activeWhen = "all"; activeCity = ""; search = "";
  document.getElementById("searchInput").value = "";
  document.querySelectorAll(".category,.city").forEach(x => x.classList.remove("active"));
  document.querySelectorAll("#whenChips .chip").forEach(x => x.classList.toggle("active", x.dataset.when === "all"));
  renderEvents();
  showToast("Tous les événements sont affichés");
});

const slideStep = () => { const c = grid.querySelector(".ev-card"); return c ? c.getBoundingClientRect().width + 20 : 0; };
document.getElementById("prevBtn").addEventListener("click", () => grid.scrollBy({ left: -slideStep(), behavior: "smooth" }));
document.getElementById("nextBtn").addEventListener("click", () => grid.scrollBy({ left: slideStep(), behavior: "smooth" }));

/* Avis */
function renderReviews() {
  const sec = document.getElementById("avis"), row = document.getElementById("reviewsRow");
  if (!REVIEWS.length) { sec.hidden = true; return; }
  sec.hidden = false;
  const card = (r, hidden) => `<figure class="review"${hidden ? ' aria-hidden="true"' : ""}>
    <div class="stars" role="img" aria-label="${r.rating} sur 5">${Array.from({ length: r.rating }, () => ICON.star).join("")}</div>
    <blockquote>${esc(r.text)}</blockquote>
    <figcaption><span class="av">${r.photo ? `<img src="${esc(r.photo)}" alt="" loading="lazy">` : esc(r.name.charAt(0))}</span><span><b>${esc(r.name)}</b><small>${esc(r.city)}${r.event ? " · " + esc(r.event) : ""}</small></span></figcaption></figure>`;
  // piste doublée : défilement automatique sans coupure (GSAP), pause au survol
  row.innerHTML = `<div class="rv-track">${REVIEWS.map(r => card(r)).join("")}${REVIEWS.map(r => card(r, true)).join("")}</div>`;
}

/* ==========================================================
   Billets de la page d'accueil (gabarits fixes, même rendu que le billet du site)
   ========================================================== */
const QR_PATH = "M0 0h7v1h-7zM8 0h5v1h-5zM14 0h2v1h-2zM19 0h1v1h-1zM22 0h7v1h-7zM0 1h1v1h-1zM6 1h1v1h-1zM8 1h2v1h-2zM11 1h2v1h-2zM15 1h1v1h-1zM20 1h1v1h-1zM22 1h1v1h-1zM28 1h1v1h-1zM0 2h1v1h-1zM2 2h3v1h-3zM6 2h1v1h-1zM10 2h1v1h-1zM12 2h1v1h-1zM17 2h2v1h-2zM20 2h1v1h-1zM22 2h1v1h-1zM24 2h3v1h-3zM28 2h1v1h-1zM0 3h1v1h-1zM2 3h3v1h-3zM6 3h1v1h-1zM8 3h2v1h-2zM12 3h4v1h-4zM18 3h3v1h-3zM22 3h1v1h-1zM24 3h3v1h-3zM28 3h1v1h-1zM0 4h1v1h-1zM2 4h3v1h-3zM6 4h1v1h-1zM8 4h11v1h-11zM22 4h1v1h-1zM24 4h3v1h-3zM28 4h1v1h-1zM0 5h1v1h-1zM6 5h1v1h-1zM10 5h1v1h-1zM12 5h1v1h-1zM17 5h3v1h-3zM22 5h1v1h-1zM28 5h1v1h-1zM0 6h7v1h-7zM8 6h1v1h-1zM10 6h1v1h-1zM12 6h1v1h-1zM14 6h1v1h-1zM16 6h1v1h-1zM18 6h1v1h-1zM20 6h1v1h-1zM22 6h7v1h-7zM8 7h2v1h-2zM12 7h3v1h-3zM17 7h1v1h-1zM0 8h1v1h-1zM3 8h4v1h-4zM8 8h3v1h-3zM12 8h2v1h-2zM16 8h1v1h-1zM21 8h4v1h-4zM26 8h2v1h-2zM1 9h1v1h-1zM5 9h1v1h-1zM7 9h2v1h-2zM14 9h1v1h-1zM19 9h1v1h-1zM21 9h1v1h-1zM26 9h1v1h-1zM1 10h6v1h-6zM10 10h1v1h-1zM13 10h1v1h-1zM16 10h1v1h-1zM18 10h1v1h-1zM22 10h2v1h-2zM25 10h3v1h-3zM0 11h1v1h-1zM2 11h3v1h-3zM7 11h1v1h-1zM11 11h3v1h-3zM15 11h3v1h-3zM20 11h2v1h-2zM25 11h2v1h-2zM28 11h1v1h-1zM0 12h1v1h-1zM4 12h1v1h-1zM6 12h1v1h-1zM8 12h2v1h-2zM12 12h2v1h-2zM15 12h7v1h-7zM23 12h1v1h-1zM25 12h4v1h-4zM0 13h1v1h-1zM3 13h2v1h-2zM8 13h1v1h-1zM11 13h1v1h-1zM15 13h1v1h-1zM19 13h5v1h-5zM25 13h3v1h-3zM2 14h7v1h-7zM12 14h1v1h-1zM14 14h5v1h-5zM20 14h1v1h-1zM22 14h7v1h-7zM0 15h1v1h-1zM7 15h2v1h-2zM10 15h1v1h-1zM13 15h1v1h-1zM19 15h1v1h-1zM0 16h5v1h-5zM6 16h1v1h-1zM11 16h1v1h-1zM17 16h1v1h-1zM19 16h3v1h-3zM23 16h1v1h-1zM27 16h2v1h-2zM4 17h2v1h-2zM8 17h1v1h-1zM10 17h3v1h-3zM16 17h1v1h-1zM18 17h3v1h-3zM22 17h1v1h-1zM25 17h2v1h-2zM0 18h3v1h-3zM4 18h1v1h-1zM6 18h1v1h-1zM9 18h1v1h-1zM14 18h1v1h-1zM17 18h2v1h-2zM20 18h5v1h-5zM26 18h1v1h-1zM0 19h1v1h-1zM4 19h2v1h-2zM9 19h5v1h-5zM15 19h1v1h-1zM17 19h2v1h-2zM20 19h2v1h-2zM1 20h1v1h-1zM3 20h1v1h-1zM6 20h2v1h-2zM9 20h4v1h-4zM15 20h1v1h-1zM17 20h1v1h-1zM19 20h7v1h-7zM28 20h1v1h-1zM10 21h2v1h-2zM13 21h4v1h-4zM18 21h1v1h-1zM20 21h1v1h-1zM24 21h3v1h-3zM0 22h7v1h-7zM8 22h1v1h-1zM13 22h3v1h-3zM20 22h1v1h-1zM22 22h1v1h-1zM24 22h1v1h-1zM26 22h1v1h-1zM0 23h1v1h-1zM6 23h1v1h-1zM9 23h2v1h-2zM12 23h3v1h-3zM18 23h3v1h-3zM24 23h1v1h-1zM27 23h2v1h-2zM0 24h1v1h-1zM2 24h3v1h-3zM6 24h1v1h-1zM11 24h1v1h-1zM13 24h1v1h-1zM15 24h2v1h-2zM18 24h1v1h-1zM20 24h5v1h-5zM26 24h3v1h-3zM0 25h1v1h-1zM2 25h3v1h-3zM6 25h1v1h-1zM10 25h2v1h-2zM14 25h1v1h-1zM16 25h7v1h-7zM24 25h1v1h-1zM26 25h2v1h-2zM0 26h1v1h-1zM2 26h3v1h-3zM6 26h1v1h-1zM9 26h2v1h-2zM13 26h3v1h-3zM17 26h1v1h-1zM20 26h2v1h-2zM24 26h1v1h-1zM26 26h3v1h-3zM0 27h1v1h-1zM6 27h1v1h-1zM9 27h3v1h-3zM14 27h1v1h-1zM20 27h3v1h-3zM24 27h2v1h-2zM27 27h2v1h-2zM0 28h7v1h-7zM8 28h1v1h-1zM11 28h3v1h-3zM19 28h1v1h-1zM21 28h1v1h-1zM23 28h1v1h-1zM25 28h4v1h-4z";
const WAVES = '<svg class="tk-pat" viewBox="0 0 650 310" preserveAspectRatio="xMidYMid slice" fill="none" stroke="#fff" stroke-width="2" aria-hidden="true"><path d="M-20 70C100 10 200 130 330 70S560 10 680 80"/><path d="M-20 120C100 60 200 180 330 120S560 60 680 130"/><path d="M-20 170C100 110 200 230 330 170S560 110 680 180"/><path d="M-20 220C100 160 200 280 330 220S560 160 680 230"/><path d="M-20 270C100 210 200 330 330 270S560 210 680 280"/></svg>';
const THEMES = {
  std: { a: "#2457d6", a2: "#1f4bb8", stub: "#193d96", shade: "#122c6b", badge: "#ffc933" },
  vip: { a: "#c2570c", a2: "#a74b0a", stub: "#883d08", shade: "#612c06", badge: "#ffc933" },
  free: { a: "#0b7a52", a2: "#096947", stub: "#085539", shade: "#063d29", badge: "#ffc933" },
  violet: { a: "#6d3fd1", a2: "#5e36b4", stub: "#4c2c92", shade: "#362068", badge: "#ffc933" }
};
const PAT = {
  cercles: '<span class="tk-pat tk-c1" aria-hidden="true"></span><span class="tk-pat tk-c2" aria-hidden="true"></span><span class="tk-pat tk-c3" aria-hidden="true"></span>',
  rayures: '<span class="tk-pat tk-stripes" aria-hidden="true"></span>', vagues: WAVES, aucun: ""
};
function shade(hex, k) { // k<0 assombrit
  const n = parseInt(hex.slice(1), 16), f = c => Math.max(0, Math.min(255, Math.round(c * (1 + k))));
  return "#" + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(f).map(v => v.toString(16).padStart(2, "0")).join("");
}
function themeFrom(hex) { return { a: hex, a2: shade(hex, -.1), stub: shade(hex, -.25), shade: shade(hex, -.45), badge: "#ffc933" }; }
function ticketHTML(o) {
  const t = o.hex ? themeFrom(o.hex) : THEMES[o.theme || "std"], photo = !!o.image;
  const vars = `--tk-a:${t.a};--tk-a2:${t.a2};--tk-stub:${t.stub};--tk-shade:${t.shade};--tk-badge:${t.badge}`;
  return `<div class="tk-box"><div class="tk ${photo ? "tk-photo" : ""}" style="${vars}">
    <div class="tk-main ${photo ? (o.tint === "color" ? "tint-color" : "tint-dark") : ""}">
      ${photo ? `<div class="tk-img" style="background-image:url('${esc(o.image)}')"></div><div class="tk-veil"></div>` : (PAT[o.pattern || "vagues"])}
      <div class="tk-left"><span class="tk-label">${esc(o.label)}</span><div><h3 class="tk-title">${esc(o.title)}</h3><p class="tk-org">${esc(o.org || "KiffEvent")}</p></div></div>
      <div class="tk-right"><div class="tk-info"><strong>${esc(o.date)}</strong><span>${esc(o.place)}</span></div>
        <div class="tk-cells"><div><small>Porte</small><b>${esc(o.door || "18h00")}</b></div><div><small>Billet</small><b>${esc(o.kind)}</b></div></div></div>
      <div class="tk-price"><small>PRIX</small><b>${esc(o.price)}</b></div>
    </div>
    <div class="tk-stub ${photo ? (o.tint === "color" ? "" : "tint-dark") : ""}"><div class="tk-qrcard"><span>Scannez-moi</span><div class="tk-qr"><svg viewBox="0 0 29 29" shape-rendering="crispEdges" aria-hidden="true"><use href="#qr"/></svg></div></div><code>KE-2026-0001</code></div>
  </div></div>`;
}
function renderTickets() {
  if (!document.getElementById("qr")) {
    document.body.insertAdjacentHTML("beforeend", `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><path id="qr" d="${QR_PATH}"/></defs></svg>`);
  }
  const e0 = events[0] || {}, e1 = events[1] || e0;
  const put = (id, o) => { const el = document.getElementById(id); if (el) el.innerHTML = ticketHTML(o); };
  put("tkHeroFront", { theme: "std", label: e0.cat ? e0.cat.replace(/s$/, "") : "Concert", title: e0.displayTitle || "Votre événement", date: e0.dateLong || "Samedi · 20h00", place: e0.place || "Abidjan", kind: "Standard", price: e0.price ? e0.price.replace("Dès ", "") : "10 000 F", pattern: "vagues" });
  put("tkHeroBack", { theme: "violet", label: e1.cat ? e1.cat.replace(/s$/, "") : "Festival", title: e1.displayTitle || "Votre soirée", date: e1.dateLong || "Dimanche · 18h00", place: e1.place || "Abidjan", kind: "VIP", price: "25 000 F", pattern: "cercles" });
  put("tkStd", { theme: "std", pattern: "vagues", label: "Concert", title: "Soirée Afrobeat", date: "Sam. 14 mars · 20h", place: "Palais de la Culture", kind: "Standard", price: "10 000 F" });
  put("tkVip", { theme: "vip", image: e0.image, label: "VIP", title: "Nuit Live", date: "Ven. 20 mars · 21h", place: "Sofitel Ivoire", kind: "VIP", price: "30 000 F" });
  put("tkFree", { theme: "free", pattern: "cercles", label: "Gratuit", title: "Masterclass Digitale", date: "Sam. 28 mars · 10h", place: "Cocody", kind: "Gratuit", price: "0 F" });
}
/* Éditeur d'essai (section organisateurs) : tout est cliquable et le billet change en direct */
const ED = { mode: "same", type: "std", std: { hex: "#2457d6", pat: "vagues", photo: "none" }, vip: { hex: "#c2570c", pat: "cercles", photo: "none" } };
function renderEditor() {
  const box = document.getElementById("orgPreview"); if (!box) return;
  const cur = ED[ED.mode === "same" ? "std" : ED.type];
  const vip = ED.mode === "types" && ED.type === "vip";
  box.innerHTML = ticketHTML({ hex: cur.hex, pattern: cur.pat, image: cur.photo === "none" ? null : (events[0] || {}).image || "x", tint: cur.photo, label: vip ? "VIP" : "Concert", title: "Votre événement", date: "Sam. 14 mars · 20h", place: "Votre lieu", kind: vip ? "VIP" : "Standard", price: vip ? "30 000 F" : "10 000 F" });
  const on = (sel, attr, val) => document.querySelectorAll(sel).forEach(b => b.classList.toggle("on", b.dataset[attr] === val));
  on("#edMode button", "mode", ED.mode); on("#edTabs button", "type", ED.type);
  on("#edPats button", "pat", cur.pat); on("#edPhoto button", "photo", cur.photo);
  document.querySelectorAll("#edColors .sw").forEach(b => b.classList.toggle("on", b.dataset.color === cur.hex));
  document.getElementById("edTabs").hidden = ED.mode === "same";
}
function initEditor() {
  const ed = document.getElementById("orgEditor"); if (!ed) return;
  const cur = () => ED[ED.mode === "same" ? "std" : ED.type];
  ed.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b || !ed.contains(b)) return;
    if (b.dataset.mode) ED.mode = b.dataset.mode;
    else if (b.dataset.type) ED.type = b.dataset.type;
    else if (b.dataset.color) cur().hex = b.dataset.color;
    else if (b.dataset.pat) cur().pat = b.dataset.pat;
    else if (b.dataset.photo) cur().photo = b.dataset.photo;
    else return;
    renderEditor();
    if (window.gsap && !matchMedia("(prefers-reduced-motion: reduce)").matches) gsap.fromTo("#orgPreview .tk", { scale: .97 }, { scale: 1, duration: .4, ease: "back.out(2)", clearProps: "transform" });
  });
  const cp = document.getElementById("copyStaff");
  if (cp) cp.addEventListener("click", () => {
    const txt = "https://" + document.getElementById("staffLink").textContent;
    (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).catch(() => { }).finally(() => showToast("Lien copié (exemple). Chaque événement a le sien."));
    cp.textContent = "Copié";
    setTimeout(() => { cp.textContent = "Copier"; }, 1800);
  });
  renderEditor();
}
const ctaBtn = document.getElementById("ctaSignup");
if (ctaBtn) ctaBtn.addEventListener("click", () => openRoleModal());
/* Billets de la page cliquables : couleur par couleur, mode par mode */
const PALETTE = ["#2457d6", "#14296b", "#0b7a52", "#6d3fd1", "#c2255c", "#c2570c", "#111827"];
const MODES = [
  { pat: "vagues", photo: "none", name: "Vagues" }, { pat: "cercles", photo: "none", name: "Cercles" }, { pat: "rayures", photo: "none", name: "Rayures" },
  { pat: "aucun", photo: "none", name: "Uni" }, { pat: "aucun", photo: "dark", name: "Photo, voile sombre" }, { pat: "aucun", photo: "color", name: "Photo, teinte" }
];
function mountInteractive() {
  const photo = (events[0] || {}).image || "x";
  const base = {
    tkStd: { hex: "#2457d6", mode: 0, o: { label: "Concert", title: "Soirée Afrobeat", date: "Sam. 14 mars · 20h", place: "Palais de la Culture", kind: "Standard", price: "10 000 F" } },
    tkVip: { hex: "#c2570c", mode: 4, o: { label: "VIP", title: "Nuit Live", date: "Ven. 20 mars · 21h", place: "Sofitel Ivoire", kind: "VIP", price: "30 000 F" } },
    tkFree: { hex: "#0b7a52", mode: 1, o: { label: "Gratuit", title: "Masterclass Digitale", date: "Sam. 28 mars · 10h", place: "Cocody", kind: "Gratuit", price: "0 F" } }
  };
  Object.keys(base).forEach(id => {
    const slot = document.getElementById(id), st = base[id]; if (!slot) return;
    const draw = (animate) => {
      const m = MODES[st.mode];
      slot.querySelector(".tk-live").innerHTML = ticketHTML(Object.assign({ hex: st.hex, pattern: m.pat, image: m.photo === "none" ? null : photo, tint: m.photo }, st.o));
      slot.querySelectorAll(".sw").forEach(b => b.classList.toggle("on", b.dataset.color === st.hex));
      slot.querySelector(".mode-btn span").textContent = m.name;
      if (animate && window.gsap && !matchMedia("(prefers-reduced-motion: reduce)").matches) gsap.fromTo(slot.querySelector(".tk"), { scale: .96, rotation: -1 }, { scale: 1, rotation: 0, duration: .45, ease: "back.out(2.2)", clearProps: "transform" });
    };
    slot.innerHTML = `<div class="tk-live" tabindex="0" role="button" aria-label="Changer la couleur du billet" title="Cliquez pour changer la couleur"></div>
      <div class="tk-tools" role="group" aria-label="Personnaliser ce billet">${PALETTE.map(c => `<button type="button" class="sw" data-color="${c}" style="background:${c}" aria-label="Couleur ${c}"></button>`).join("")}
      <button type="button" class="mode-btn" aria-label="Changer de mode">Mode : <span></span></button></div>`;
    const nextColor = () => { st.hex = PALETTE[(PALETTE.indexOf(st.hex) + 1) % PALETTE.length]; draw(true); };
    const live = slot.querySelector(".tk-live");
    live.addEventListener("click", nextColor);
    live.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); nextColor(); } });
    slot.querySelectorAll(".sw").forEach(b => b.addEventListener("click", () => { st.hex = b.dataset.color; draw(true); }));
    slot.querySelector(".mode-btn").addEventListener("click", () => { st.mode = (st.mode + 1) % MODES.length; draw(true); });
    draw(false);
  });
  // billets du hero : un clic change la couleur
  [["tkHeroFront", 0], ["tkHeroBack", 3]].forEach(([id, start]) => {
    const el = document.getElementById(id); if (!el) return;
    let i = start;
    const tk = () => el.querySelector(".tk");
    el.setAttribute("role", "button"); el.setAttribute("tabindex", "0"); el.setAttribute("aria-label", "Changer la couleur du billet"); el.style.cursor = "pointer";
    const next = () => {
      i = (i + 1) % PALETTE.length;
      const t = themeFrom(PALETTE[i]), n = tk(); if (!n) return;
      n.style.setProperty("--tk-a", t.a); n.style.setProperty("--tk-a2", t.a2); n.style.setProperty("--tk-stub", t.stub); n.style.setProperty("--tk-shade", t.shade);
      if (window.gsap && !matchMedia("(prefers-reduced-motion: reduce)").matches) gsap.fromTo(n, { scale: .96 }, { scale: 1, duration: .45, ease: "back.out(2.2)", clearProps: "transform" });
    };
    el.addEventListener("click", next);
    el.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); next(); } });
  });
}
function renderAll() { renderEvents(); renderReviews(); renderTickets(); mountInteractive(); initEditor(); }

/* ==========================================================
   Animations GSAP (aucune animation de progression : pas de barres ni de compteurs)
   Le contenu reste visible sans GSAP : les états de départ sont posés ici, jamais en CSS.
   ========================================================== */
function initAnimations() {
  if (typeof gsap === "undefined") return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (typeof ScrollTrigger !== "undefined") gsap.registerPlugin(ScrollTrigger);
  const hasST = typeof ScrollTrigger !== "undefined";
  const mm = gsap.matchMedia();

  // Barre : descend au chargement
  gsap.from(".navbar", { yPercent: -100, duration: .7, ease: "power3.out", clearProps: "transform" });

  // Titre du hero : chaque ligne monte depuis un masque
  const tl = gsap.timeline({ defaults: { ease: "power4.out" }, delay: .1 });
  tl.from(".hl > span", { yPercent: 115, duration: 1, stagger: .14 })
    .from("[data-hero]", { y: 26, opacity: 0, duration: .8, stagger: .1, clearProps: "transform,opacity" }, "-=.7")
    .from(".ht-back", { x: -80, y: 40, rotation: -16, opacity: 0, duration: 1.1, ease: "back.out(1.4)" }, "-=1")
    .from(".ht-front", { x: 90, y: 60, rotation: 12, opacity: 0, duration: 1.1, ease: "back.out(1.4)" }, "<.15");

  // Lueur du hero : dérive douce
  gsap.to(".hero-glow", { x: -60, y: 40, scale: 1.15, duration: 7, ease: "sine.inOut", repeat: -1, yoyo: true });

  mm.add("(min-width: 861px)", () => {
    // Les deux billets flottent et suivent la souris
    gsap.to(".ht-back", { y: "-=14", duration: 3.2, ease: "sine.inOut", repeat: -1, yoyo: true, delay: 1.4 });
    gsap.to(".ht-front", { y: "+=16", duration: 3.8, ease: "sine.inOut", repeat: -1, yoyo: true, delay: 1.4 });
    const hero = document.querySelector(".hero");
    const move = e => {
      const r = hero.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width - .5, ny = (e.clientY - r.top) / r.height - .5;
      gsap.to(".hero-tickets", { rotationY: nx * 8, rotationX: -ny * 6, x: nx * 14, duration: .8, ease: "power2.out", transformPerspective: 900 });
    };
    const leave = () => gsap.to(".hero-tickets", { rotationY: 0, rotationX: 0, x: 0, duration: 1, ease: "power3.out" });
    hero.addEventListener("pointermove", move); hero.addEventListener("pointerleave", leave);
    return () => { hero.removeEventListener("pointermove", move); hero.removeEventListener("pointerleave", leave); };
  });
  mm.add("(max-width: 860px)", () => {
    gsap.to(".ht-back", { y: "-=8", duration: 3, ease: "sine.inOut", repeat: -1, yoyo: true, delay: 1.4 });
    gsap.to(".ht-front", { y: "+=8", duration: 3.6, ease: "sine.inOut", repeat: -1, yoyo: true, delay: 1.4 });
  });

  // Avis : défilement automatique en boucle, pause au survol / au focus
  const rvTrack = document.querySelector(".rv-track");
  if (rvTrack) {
    document.getElementById("reviewsRow").classList.add("auto");
    const loop = gsap.to(rvTrack, { xPercent: -50, duration: REVIEWS.length * 9, ease: "none", repeat: -1 });
    const box = document.getElementById("reviewsRow");
    box.addEventListener("pointerenter", () => gsap.to(loop, { timeScale: 0, duration: .5 }));
    box.addEventListener("pointerleave", () => gsap.to(loop, { timeScale: 1, duration: .5 }));
    box.addEventListener("focusin", () => loop.pause());
    box.addEventListener("focusout", () => loop.play());
  }

  // Pastilles de catégories
  gsap.from(".category", { y: 18, opacity: 0, duration: .6, stagger: .06, ease: "power3.out", delay: .9, clearProps: "transform,opacity" });

  if (!hasST) return;

  // Apparition au défilement : titres, étapes, grilles, avis, FAQ
  const reveal = (sel, vars) => ScrollTrigger.batch(sel, {
    start: "top 88%", once: true,
    onEnter: els => gsap.fromTo(els, { y: 36, opacity: 0 }, Object.assign({ y: 0, opacity: 1, duration: .8, ease: "power3.out", stagger: .1, overwrite: true, clearProps: "transform,opacity" }, vars || {}))
  });
  gsap.set(".sec-head, .step, .up-card, .city, .faq, .org-list li, .card-editor, .card-staff, .billets-head, .billets-points li, .billets-grid figure, .cta", { opacity: 0 });
  ["sec-head", "step", "up-card", "city", "faq", "org-list li", "card-editor", "card-staff", "billets-head", "billets-points li", "cta"].forEach(c => reveal("." + c.replace(" ", " ")));
  // billets : entrée avec une légère rotation
  ScrollTrigger.batch(".billets-grid figure", {
    start: "top 85%", once: true,
    onEnter: els => gsap.fromTo(els, { y: 70, rotation: -3, opacity: 0 }, { y: 0, rotation: 0, opacity: 1, duration: 1, ease: "back.out(1.3)", stagger: .18, clearProps: "transform,opacity" })
  });
  // Cartes du slider : arrivée en cascade
  gsap.from(".ev-card", { scrollTrigger: { trigger: "#eventsGrid", start: "top 85%", once: true }, x: 80, opacity: 0, duration: .8, stagger: .1, ease: "power3.out", clearProps: "transform,opacity" });
  // Étapes : l'icône « pop »
  gsap.from(".step-ic", { scrollTrigger: { trigger: ".steps", start: "top 85%", once: true }, scale: .4, rotation: -18, duration: .8, stagger: .18, ease: "back.out(2)", clearProps: "transform" });
  // Pastilles de prix des billets : petit balancement
  gsap.to(".billets .tk-price", { scrollTrigger: { trigger: ".billets-grid", start: "top 75%", once: true }, rotation: "+=10", duration: .35, yoyo: true, repeat: 3, ease: "sine.inOut", delay: .8 });
  // Parallaxe douce des billets du hero au défilement
  mm.add("(min-width: 861px)", () => {
    gsap.to(".hero-tickets", { scrollTrigger: { trigger: ".hero", start: "top top", end: "bottom top", scrub: true }, yPercent: 12, ease: "none" });
  });
  // Les cartes ajoutées par un filtre réapparaissent en douceur
  window.__animateCards = () => {
    gsap.from("#upcomingGrid .up-card, #eventsGrid .ev-card", { y: 20, opacity: 0, duration: .5, stagger: .06, ease: "power2.out", clearProps: "transform,opacity" });
  };
}
const _render = renderEvents;
renderEvents = function () { _render(); if (window.__animateCards && window.__ready) window.__animateCards(); };

function openModal(title) {
  modalTitle.textContent = title;
  modal.classList.add("open");
}
document.getElementById("loginBtn").addEventListener("click", () => { window.location.href = "client/connexion.html"; });
document.getElementById("modalClose").addEventListener("click", () => modal.classList.remove("open"));
modal.addEventListener("click", e => { if (e.target === modal) modal.classList.remove("open") });


/* ==========================================================
   Menu mobile (le bouton « S'inscrire » doit rester accessible sur téléphone)
   ========================================================== */
const navbar = document.querySelector(".navbar");
const menuBtn = document.getElementById("menuBtn");
function closeMenu() {
  navbar.classList.remove("menu-open");
  document.body.classList.remove("no-scroll");
  menuBtn.setAttribute("aria-expanded", "false");
}
menuBtn.addEventListener("click", () => {
  const open = navbar.classList.toggle("menu-open");
  document.body.classList.toggle("no-scroll", open);
  if (open && typeof gsap !== "undefined" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    gsap.from(".navbar.menu-open .main-nav a, .navbar.menu-open .nav-actions .btn", { y: 24, opacity: 0, duration: .45, stagger: .07, ease: "power3.out", clearProps: "transform,opacity" });
  }
  menuBtn.setAttribute("aria-expanded", String(open));
});
document.querySelectorAll(".main-nav a").forEach(a => a.addEventListener("click", closeMenu));
document.getElementById("loginBtn").addEventListener("click", closeMenu);
window.matchMedia("(min-width:861px)").addEventListener("change", e => { if (e.matches) closeMenu(); });

/* ==========================================================
   Menu « Client / Organisateur » — s'ouvre avec le bouton « S'inscrire »
   ========================================================== */
// Pages vers lesquelles envoyer chaque profil après « Continuer ».
// Laisse vide pour ouvrir le formulaire « Créer un compte » existant. Exemple : client:"client.html"
const ROUTES = { client: "client/inscription.html", organisateur: "organisateur/index.html" };

const signupBtn = document.getElementById("signupBtn");
const roleModal = document.getElementById("roleModal");
const roleForm = document.getElementById("roleForm");
const roleContinue = document.getElementById("roleContinue");
const roleHint = document.getElementById("roleHint");

const selectedRole = () => roleForm.querySelector('input[name="role"]:checked');

function syncRole() {
  const choice = selectedRole();
  roleContinue.disabled = !choice;                     // « Continuer » actif seulement si un choix est fait
  roleHint.textContent = choice
    ? "Vous pourrez modifier ce choix à tout moment."
    : "Sélectionnez une option pour continuer.";
}

function openRoleModal() {
  closeMenu();
  roleForm.reset();
  syncRole();
  roleModal.classList.add("open");
  document.body.classList.add("no-scroll");
  roleForm.querySelector("input").focus();
}

function closeRoleModal(restoreFocus = true) {
  roleModal.classList.remove("open");
  document.body.classList.remove("no-scroll");
  if (restoreFocus) (signupBtn.offsetParent ? signupBtn : menuBtn).focus();
}

signupBtn.addEventListener("click", openRoleModal);
document.getElementById("roleClose").addEventListener("click", () => closeRoleModal());
roleModal.addEventListener("click", e => { if (e.target === roleModal) closeRoleModal(); });
roleForm.addEventListener("change", syncRole);

roleForm.addEventListener("submit", e => {
  e.preventDefault();
  const choice = selectedRole();
  if (!choice) { roleHint.textContent = "Veuillez choisir une option avant de continuer."; return; }

  try { localStorage.setItem("kiffevent:role", choice.value); } catch (_) { }   // mémorise le profil

  const url = ROUTES[choice.value];
  if (url) {
    window.location.href = url + (url.includes("?") ? "&" : "?") + "role=" + encodeURIComponent(choice.value);
    return;
  }
  closeRoleModal(false);
  openModal(choice.value === "client" ? "Créer un compte client" : "Créer un compte organisateur");
});

// Clavier : Échap ferme, Tab reste dans la fenêtre ouverte
document.addEventListener("keydown", e => {
  if (e.key === "Escape") {
    if (roleModal.classList.contains("open")) closeRoleModal();
    modal.classList.remove("open");
    closeMenu();
    return;
  }
  if (e.key === "Tab" && roleModal.classList.contains("open")) {
    const stops = [document.getElementById("roleClose"), selectedRole() || roleForm.querySelector("input")];
    if (!roleContinue.disabled) stops.push(roleContinue);
    const i = stops.indexOf(document.activeElement);
    if (!e.shiftKey && i === stops.length - 1) { e.preventDefault(); stops[0].focus(); }
    else if (e.shiftKey && i <= 0) { e.preventDefault(); stops[stops.length - 1].focus(); }
  }
});

renderAll();
initAnimations();
setTimeout(() => { window.__ready = true; }, 2500);
// Arrivée depuis une autre page via « S'inscrire » : ouvre le choix du profil
if (location.hash === "#inscription") { document.getElementById("signupBtn").click(); }

// Utilisateur connecté : « Connexion » devient « Mes billets » et « S'inscrire » disparaît
(function () {
  let me = null;
  try { me = JSON.parse(localStorage.getItem("kiffevent:session") || "null"); } catch (_) { }
  if (!me || !me.email) return;
  const login = document.getElementById("loginBtn"), signup = document.getElementById("signupBtn");
  if (login) { login.textContent = me.name ? me.name.split(" ")[0] : "Mon compte"; login.onclick = null; login.replaceWith(Object.assign(login.cloneNode(true), {})); }
  const l2 = document.getElementById("loginBtn");
  if (l2) l2.addEventListener("click", () => { window.location.href = "client/mes-billets.html"; }, true);
  if (signup) signup.style.display = "none";
})();

/* Information sur le stockage local (aucun traceur) — mémorisée dans kiffevent:notice */
(function () {
  try { if (localStorage.getItem("kiffevent:notice") === "1") return; } catch (_) { return; }
  var d = document.createElement("div");
  d.setAttribute("role", "region"); d.setAttribute("aria-label", "Information sur le stockage local");
  d.style.cssText = "position:fixed;left:12px;right:12px;bottom:12px;z-index:900;max-width:640px;margin:0 auto;background:#0f1f4d;color:#fff;border-radius:14px;padding:12px 14px;display:flex;gap:12px;align-items:center;flex-wrap:wrap;box-shadow:0 12px 32px rgba(8,16,48,.35);font:13.5px/1.45 system-ui,sans-serif";
  d.innerHTML = '<p style="margin:0;flex:1;min-width:200px">KiffEvent utilise uniquement le stockage de votre navigateur pour votre session et votre panier. Aucun traceur publicitaire. <a href="client/confidentialite.html" style="color:#9cc0ff">En savoir plus</a></p><button type="button" style="border:0;border-radius:10px;background:#2e6bf0;color:#fff;font:inherit;font-weight:700;padding:8px 14px;cursor:pointer">J\'ai compris</button>';
  d.querySelector("button").addEventListener("click", function () { try { localStorage.setItem("kiffevent:notice", "1"); } catch (_) { } d.remove(); });
  document.addEventListener("DOMContentLoaded", function () { document.body.appendChild(d); });
  if (document.readyState !== "loading") document.body.appendChild(d);
})();
