/* TICKETDESIGN:BEGIN — Module commun du billet (copie identique dans client/js/client-ui.js et organisateur/js/script.js, généré par gen3/build_ticket.py)
   Un design = { color, pattern, label, showPrice, image }. Résolution : événement.ticketDesign { mode: "ALL" | "PER_TYPE", all, byType } ;
   sans réglage -> design KiffEvent par défaut. Chaque billet vendu mémorise son designId (archive de l'événement : designArchive). */
(function () {
  "use strict";
  if (window.TicketDesign) return;
  var PALETTE = [["Bleu", "#2457d6"], ["Bleu nuit", "#14296b"], ["Vert", "#0b7a52"], ["Violet", "#6d3fd1"], ["Rose", "#c2255c"], ["Orange", "#c2570c"], ["Noir", "#1b1b24"]];
  var PATTERNS = ["vagues", "cercles", "rayures", "aucun"];
  var DEFAULT = { color: "#2457d6", pattern: "vagues", label: "", showPrice: true, image: null, imageTint: "none", stubMode: "color", stubImage: null };
  var IMG_RE = /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+\/=]+$/;

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function rgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
  function toHex(a) { return "#" + a.map(function (v) { return Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"); }).join(""); }
  function lum(h) { var c = rgb(h).map(function (v) { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; }
  function contrastWhite(h) { return 1.05 / (lum(h) + .05); }
  function darken(h, f) { return toHex(rgb(h).map(function (v) { return v * (1 - f); })); }
  function okColor(h) { return typeof h === "string" && /^#[0-9a-f]{6}$/i.test(h); }
  function readable(h) { var n = 0; while (contrastWhite(h) < 4.5 && n++ < 20) h = darken(h, .08); return h; }

  var TINTS = ["none", "dark", "color"], STUBS = ["photo", "color", "image2"];
  function apiImgRe() { var b = window.KiffAPI && KiffAPI.base; return b ? new RegExp("^" + b.replace(/[.*+?^${}()|[\]\\\/]/g, "\\$&") + "\\/images\\/[a-z0-9]{20,40}$") : null; }
  function okImg(v) { if (typeof v !== "string") return null; if (v.length < 450000 && IMG_RE.test(v)) return v; var r = apiImgRe(); return r && v.length < 300 && r.test(v) ? v : null; }
  function clean(d, fallbackLabel) {
    d = d || {};
    var c = okColor(d.color) ? d.color.toLowerCase() : DEFAULT.color, img = okImg(d.image), img2 = okImg(d.stubImage);
    var legacy = img && d.imageTint === undefined;                 // anciens billets : photo teintée + talon couleur
    var tint = TINTS.indexOf(d.imageTint) >= 0 ? d.imageTint : (legacy ? "color" : "none");
    var sm = STUBS.indexOf(d.stubMode) >= 0 ? d.stubMode : (legacy ? "color" : "photo");
    if (sm === "image2" && !img2) sm = img ? "photo" : "color";
    if (sm === "photo" && !img) sm = "color";
    return {
      color: readable(c), pattern: PATTERNS.indexOf(d.pattern) >= 0 ? d.pattern : DEFAULT.pattern,
      label: String(d.label == null ? (fallbackLabel || "") : d.label).replace(/\s+/g, " ").trim().slice(0, 28),
      showPrice: d.showPrice !== false, image: img, imageTint: tint, stubMode: sm, stubImage: img2
    };
  }
  function theme(d) { var a = d.color; return { a: a, a2: darken(a, .14), stub: darken(a, .3), shade: darken(a, .5), badge: lum(a) < .04 ? "#f5b82e" : "#ffc933" }; }
  function idOf(d) {
    var s = [d.color, d.pattern, d.label, d.showPrice ? 1 : 0, d.image ? d.image.length + d.image.slice(-24) : "", d.imageTint, d.stubMode, d.stubImage ? d.stubImage.length + d.stubImage.slice(-24) : ""].join("|"), h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return "d" + (h >>> 0).toString(36);
  }
  // Design appliqué à un type de billet d'un événement (réglage courant)
  function pick(ev, typeId) {
    var cfg = ev && ev.ticketDesign, d = DEFAULT;
    if (cfg) { d = cfg.mode === "PER_TYPE" && cfg.byType && cfg.byType[typeId] ? cfg.byType[typeId] : (cfg.all || DEFAULT); }
    return clean(d, ev && (ev.type || ev.cat) || "");
  }
  // Design mémorisé à la vente (par designId), sinon réglage courant
  function forTicket(ev, designId, typeId) {
    var a = ev && ev.designArchive && designId && ev.designArchive[designId];
    return a ? clean(a, ev.type || "") : pick(ev, typeId);
  }
  function typeIdByName(ev, name) { var t = ((ev && ev.tickets) || []).filter(function (x) { return x.name === name; })[0]; return t ? t.id : null; }
  function money(n) { n = Math.round(+n || 0); return n === 0 ? "Gratuit" : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " F"; }
  function dateLabel(iso) {
    var p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ""); if (!p) return "";
    var d = new Date(+p[1], +p[2] - 1, +p[3]);
    return d.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short", year: "numeric" }).replace(/\./g, "");
  }
  var QR_SAMPLE = "M0 0h7v1h-7zM8 0h5v1h-5zM14 0h2v1h-2zM19 0h1v1h-1zM22 0h7v1h-7zM0 1h1v1h-1zM6 1h1v1h-1zM8 1h2v1h-2zM11 1h2v1h-2zM15 1h1v1h-1zM20 1h1v1h-1zM22 1h1v1h-1zM28 1h1v1h-1zM0 2h1v1h-1zM2 2h3v1h-3zM6 2h1v1h-1zM10 2h1v1h-1zM12 2h1v1h-1zM17 2h2v1h-2zM20 2h1v1h-1zM22 2h1v1h-1zM24 2h3v1h-3zM28 2h1v1h-1zM0 3h1v1h-1zM2 3h3v1h-3zM6 3h1v1h-1zM8 3h2v1h-2zM12 3h4v1h-4zM18 3h3v1h-3zM22 3h1v1h-1zM24 3h3v1h-3zM28 3h1v1h-1zM0 4h1v1h-1zM2 4h3v1h-3zM6 4h1v1h-1zM8 4h11v1h-11zM22 4h1v1h-1zM24 4h3v1h-3zM28 4h1v1h-1zM0 5h1v1h-1zM6 5h1v1h-1zM10 5h1v1h-1zM12 5h1v1h-1zM17 5h3v1h-3zM22 5h1v1h-1zM28 5h1v1h-1zM0 6h7v1h-7zM8 6h1v1h-1zM10 6h1v1h-1zM12 6h1v1h-1zM14 6h1v1h-1zM16 6h1v1h-1zM18 6h1v1h-1zM20 6h1v1h-1zM22 6h7v1h-7zM8 7h2v1h-2zM12 7h3v1h-3zM17 7h1v1h-1zM0 8h1v1h-1zM3 8h4v1h-4zM8 8h3v1h-3zM12 8h2v1h-2zM16 8h1v1h-1zM21 8h4v1h-4zM26 8h2v1h-2zM1 9h1v1h-1zM5 9h1v1h-1zM7 9h2v1h-2zM14 9h1v1h-1zM19 9h1v1h-1zM21 9h1v1h-1zM26 9h1v1h-1zM1 10h6v1h-6zM10 10h1v1h-1zM13 10h1v1h-1zM16 10h1v1h-1zM18 10h1v1h-1zM22 10h2v1h-2zM25 10h3v1h-3zM0 11h1v1h-1zM2 11h3v1h-3zM7 11h1v1h-1zM11 11h3v1h-3zM15 11h3v1h-3zM20 11h2v1h-2zM25 11h2v1h-2zM28 11h1v1h-1zM0 12h1v1h-1zM4 12h1v1h-1zM6 12h1v1h-1zM8 12h2v1h-2zM12 12h2v1h-2zM15 12h7v1h-7zM23 12h1v1h-1zM25 12h4v1h-4zM0 13h1v1h-1zM3 13h2v1h-2zM8 13h1v1h-1zM11 13h1v1h-1zM15 13h1v1h-1zM19 13h5v1h-5zM25 13h3v1h-3zM2 14h7v1h-7zM12 14h1v1h-1zM14 14h5v1h-5zM20 14h1v1h-1zM22 14h7v1h-7zM0 15h1v1h-1zM7 15h2v1h-2zM10 15h1v1h-1zM13 15h1v1h-1zM19 15h1v1h-1zM0 16h5v1h-5zM6 16h1v1h-1zM11 16h1v1h-1zM17 16h1v1h-1zM19 16h3v1h-3zM23 16h1v1h-1zM27 16h2v1h-2zM4 17h2v1h-2zM8 17h1v1h-1zM10 17h3v1h-3zM16 17h1v1h-1zM18 17h3v1h-3zM22 17h1v1h-1zM25 17h2v1h-2zM0 18h3v1h-3zM4 18h1v1h-1zM6 18h1v1h-1zM9 18h1v1h-1zM14 18h1v1h-1zM17 18h2v1h-2zM20 18h5v1h-5zM26 18h1v1h-1zM0 19h1v1h-1zM4 19h2v1h-2zM9 19h5v1h-5zM15 19h1v1h-1zM17 19h2v1h-2zM20 19h2v1h-2zM1 20h1v1h-1zM3 20h1v1h-1zM6 20h2v1h-2zM9 20h4v1h-4zM15 20h1v1h-1zM17 20h1v1h-1zM19 20h7v1h-7zM28 20h1v1h-1zM10 21h2v1h-2zM13 21h4v1h-4zM18 21h1v1h-1zM20 21h1v1h-1zM24 21h3v1h-3zM0 22h7v1h-7zM8 22h1v1h-1zM13 22h3v1h-3zM20 22h1v1h-1zM22 22h1v1h-1zM24 22h1v1h-1zM26 22h1v1h-1zM0 23h1v1h-1zM6 23h1v1h-1zM9 23h2v1h-2zM12 23h3v1h-3zM18 23h3v1h-3zM24 23h1v1h-1zM27 23h2v1h-2zM0 24h1v1h-1zM2 24h3v1h-3zM6 24h1v1h-1zM11 24h1v1h-1zM13 24h1v1h-1zM15 24h2v1h-2zM18 24h1v1h-1zM20 24h5v1h-5zM26 24h3v1h-3zM0 25h1v1h-1zM2 25h3v1h-3zM6 25h1v1h-1zM10 25h2v1h-2zM14 25h1v1h-1zM16 25h7v1h-7zM24 25h1v1h-1zM26 25h2v1h-2zM0 26h1v1h-1zM2 26h3v1h-3zM6 26h1v1h-1zM9 26h2v1h-2zM13 26h3v1h-3zM17 26h1v1h-1zM20 26h2v1h-2zM24 26h1v1h-1zM26 26h3v1h-3zM0 27h1v1h-1zM6 27h1v1h-1zM9 27h3v1h-3zM14 27h1v1h-1zM20 27h3v1h-3zM24 27h2v1h-2zM27 27h2v1h-2zM0 28h7v1h-7zM8 28h1v1h-1zM11 28h3v1h-3zM19 28h1v1h-1zM21 28h1v1h-1zM23 28h1v1h-1zM25 28h4v1h-4z";
  function sampleQr() { return '<svg viewBox="-1 -1 31 31" shape-rendering="crispEdges" role="img" aria-label="Exemple de QR code"><path fill="#0b1230" d="' + QR_SAMPLE + '"/></svg>'; }

  var PAT = {
    vagues: '<svg class="tk-pat" viewBox="0 0 650 310" preserveAspectRatio="xMidYMid slice" fill="none" stroke="#fff" stroke-width="2" aria-hidden="true"><path d="M-20 70C100 10 200 130 330 70S560 10 680 80"/><path d="M-20 120C100 60 200 180 330 120S560 60 680 130"/><path d="M-20 170C100 110 200 230 330 170S560 110 680 180"/><path d="M-20 220C100 160 200 280 330 220S560 160 680 230"/><path d="M-20 270C100 210 200 330 330 270S560 210 680 280"/></svg>',
    cercles: '<span class="tk-pat tk-c1" aria-hidden="true"></span><span class="tk-pat tk-c2" aria-hidden="true"></span><span class="tk-pat tk-c3" aria-hidden="true"></span>',
    rayures: '<span class="tk-pat tk-stripes" aria-hidden="true"></span>', aucun: ""
  };
  var ICO = {
    note: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V6l10-2v12"/><circle cx="6" cy="18" r="3"/><circle cx="16" cy="16" r="3"/></svg>'
  };

  /* o = { design, event:{title,dateISO,time,place,organizer,type}, ticket:{typeName,participant,number,price}, qr (svg), status } */
  function html(o) {
    var d = clean(o.design, o.event && o.event.type), t = theme(d), ev = o.event || {}, tk = o.ticket || {};
    var vars = "--tk-a:" + t.a + ";--tk-a2:" + t.a2 + ";--tk-stub:" + t.stub + ";--tk-shade:" + t.shade + ";--tk-badge:" + t.badge;
    var label = d.label || ev.type || "Billet", dl = ev.dateLabel || dateLabel(ev.dateISO);
    var stubImg = d.stubMode === "photo" ? d.image : d.stubMode === "image2" ? d.stubImage : null, tcls = " tint-" + d.imageTint;
    function layers(img) { return img ? '<span class="tk-img" style="background-image:url(' + img + ')" aria-hidden="true"></span>' + (d.imageTint === "dark" ? '<span class="tk-veil" aria-hidden="true"></span>' : "") : ""; }
    return '<div class="tk-box"><div class="tk' + (o.status && o.status !== "VALID" ? " tk-off" : "") + (d.image && d.imageTint !== "color" ? " tk-photo" : "") + '" style="' + vars + '">' +
      '<div class="tk-main' + (d.image ? tcls : "") + '">' + layers(d.image) + (PAT[d.pattern] || "") +
      '<div class="tk-left"><span class="tk-label">' + esc(label) + '</span><div><h3 class="tk-title">' + esc(ev.title || "Événement") + '</h3>' + (ev.organizer ? '<p class="tk-org">' + esc(ev.organizer) + '</p>' : "") + '</div></div>' +
      '<div class="tk-right"><div class="tk-info"><strong>' + esc(dl) + '</strong>' + (ev.place ? '<span>' + esc(ev.place) + '</span>' : "") + (ev.time ? '<span>Début : ' + esc(ev.time) + '</span>' : "") + '</div>' +
      '<div class="tk-cells"><div><small>Billet</small><b>' + esc(tk.typeName || "") + '</b></div><div><small>Participant</small><b>' + esc(tk.participant || "") + '</b></div></div></div>' +
      (d.showPrice ? '<div class="tk-price"><small>PRIX</small><b>' + esc(money(tk.price)) + '</b></div>' : "") + '</div>' +
      '<div class="tk-stub' + (stubImg ? tcls : "") + '">' + layers(stubImg) + '<div class="tk-qrcard"><div class="tk-qr">' + (o.qr || sampleQr()) + '</div><span>Entrée · 1 personne</span></div><code>' + esc(tk.number || "KEV-AAAAMMJJ-0000") + '</code></div>' +
      '</div></div>';
  }

  window.TicketDesign = { PALETTE: PALETTE, PATTERNS: PATTERNS, DEFAULT: DEFAULT, clean: clean, theme: theme, idOf: idOf, pick: pick, forTicket: forTicket, typeIdByName: typeIdByName, html: html, money: money, dateLabel: dateLabel, sampleQr: sampleQr, readable: readable };
})();
/* TICKETDESIGN:END */
/* ==========================================================
   client-ui.js — éléments d'interface communs à l'espace Client
   (menu utilisateur dans l'en-tête, protection des pages, états
   chargement / erreur / vide, erreurs de formulaire, vrai QR code)
   À charger après client-api.js
   ========================================================== */
(function () {
  "use strict";

  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const initials = name => String(name || "?").trim().split(/\s+/).map(w => w[0]).slice(0, 2).join("").toUpperCase();

  /* Icônes (même jeu que les pages, en ligne pour pouvoir les injecter partout) */
  const PATHS = {
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    ticket: '<path d="M3 9.5V6.8A1.8 1.8 0 0 1 4.8 5h14.4A1.8 1.8 0 0 1 21 6.8v2.7a2.5 2.5 0 0 0 0 5v2.7a1.8 1.8 0 0 1-1.8 1.8H4.8A1.8 1.8 0 0 1 3 17.2v-2.7a2.5 2.5 0 0 0 0-5z"/><path d="M14 5v14" stroke-dasharray="2 2.4"/>',
    heart: '<path d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 3.6 4.5 6.9 4.5c2 0 3.5 1 5.1 3 1.6-2 3.1-3 5.1-3 3.3 0 5.3 3.1 4.1 6.6-1.7 4.8-9.2 9.4-9.2 9.4z"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2.4"/><path d="M4 6.5l7.3 5.8a1.2 1.2 0 0 0 1.4 0L20 6.5"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2.2"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    alert: '<path d="M12 3.5l9.5 16.5h-19z"/><path d="M12 10v4.5M12 17.5v.01"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2.6"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    pin: '<path d="M12 21.5s7-6.1 7-11.6a7 7 0 0 0-14 0c0 5.5 7 11.6 7 11.6z"/><circle cx="12" cy="10" r="2.5"/>',
    download: '<path d="M12 3v13M7 12l5 5 5-5"/><path d="M4 20h16"/>',
    qr: '<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"/><rect x="8" y="8" width="3" height="3"/><rect x="13" y="8" width="3" height="3"/><rect x="8" y="13" width="3" height="3"/><path d="M13 13h3v3"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 8v.01"/>',
    arrow: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeoff: '<path d="M3 3l18 18"/><path d="M10.6 6.1A9.9 9.9 0 0 1 12 6c6.4 0 10 6 10 6a17 17 0 0 1-3.2 3.9"/><path d="M6.6 6.6A17 17 0 0 0 2 12s3.6 6 10 6a9.7 9.7 0 0 0 4.2-.9"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>'
  };
  const icon = (n, cls) => '<svg class="u-i ' + (cls || "") + '" viewBox="0 0 24 24" aria-hidden="true">' + (PATHS[n] || "") + "</svg>";

  const inClientDir = /\/client\/[^/]*$/.test(location.pathname) || /\/client\/?$/.test(location.pathname);
  const toClient = file => (inClientDir ? "" : "client/") + file;   // chemin d'une page client depuis la page courante

  /* ---------- Toast (si la page n'a pas son propre #toast) ---------- */
  function toast(message) {
    if (typeof window.showToast === "function" && document.getElementById("toast")) { window.showToast(message); return; }
    let t = document.getElementById("u-toast");
    if (!t) { t = document.createElement("div"); t.id = "u-toast"; t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
    t.textContent = message; t.classList.add("show");
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 2600);
  }

  /* ---------- Page protégée ---------- */
  function currentPageRef() { return location.pathname.split("/").pop() + location.search; }
  function safeNext(v) {                                  // seulement une page client relative (pas d'URL externe)
    return /^[a-z0-9\-]+\.html(\?[a-zA-Z0-9\-_=&%.]*)?$/.test(v || "") ? v : "";
  }
  function requireAuth() {
    const me = ClientAPI.currentUser();
    if (!me) { location.replace("connexion.html?next=" + encodeURIComponent(currentPageRef())); return null; }
    return me;
  }
  function goAfterLogin(fallback) {
    const next = safeNext(new URLSearchParams(location.search).get("next"));
    location.href = next || fallback || "mes-billets.html";
  }

  /* ---------- Menu utilisateur dans l'en-tête ---------- */
  function mountAuthNav() {
    const me = ClientAPI.currentUser();
    const guests = document.querySelectorAll('[data-auth="guest"]');
    if (!me) { guests.forEach(g => g.hidden = false); return; }
    guests.forEach(g => g.hidden = true);
    if (document.querySelector(".user-menu")) return;
    const host = (guests[0] && guests[0].parentNode) || document.querySelector(".top-actions, .nav-actions");
    if (!host) return;
    const wrap = document.createElement("div");
    wrap.className = "user-menu";
    wrap.innerHTML =
      '<button class="user-chip" type="button" aria-haspopup="menu" aria-expanded="false"><span class="user-av" aria-hidden="true">' + esc(initials(me.name)) + '</span><span class="user-nm">' + esc(me.name.split(" ")[0]) + "</span></button>" +
      '<div class="user-dd" role="menu" hidden>' +
      '<div class="user-dd-head"><strong>' + esc(me.name) + "</strong><span>" + esc(me.email) + "</span></div>" +
      '<a role="menuitem" href="' + toClient("mes-billets.html") + '">' + icon("ticket") + "Mes billets</a>" +
      '<a role="menuitem" href="' + toClient("favoris.html") + '">' + icon("heart") + "Mes favoris</a>" +
      '<a role="menuitem" href="' + toClient("profil.html") + '">' + icon("user") + "Mon profil</a>" +
      '<button role="menuitem" type="button" data-logout>' + icon("logout") + "Se déconnecter</button></div>";
    host.insertBefore(wrap, guests[0] || host.firstChild);
    const btn = wrap.querySelector(".user-chip"), dd = wrap.querySelector(".user-dd");
    const close = () => { dd.hidden = true; btn.setAttribute("aria-expanded", "false"); };
    btn.addEventListener("click", e => { e.stopPropagation(); const open = dd.hidden; dd.hidden = !open; btn.setAttribute("aria-expanded", String(open)); });
    document.addEventListener("click", e => { if (!e.target.closest(".user-menu")) close(); });
    document.addEventListener("keydown", e => { if (e.key === "Escape") close(); });
    wrap.querySelector("[data-logout]").addEventListener("click", async () => { await ClientAPI.logout(); location.href = toClient("connexion.html"); });
  }

  /* ---------- États d'une zone de contenu ---------- */
  const stateBox = (cls, ic, title, sub, extra) =>
    '<div class="u-state ' + cls + '"><div class="u-state-ic">' + icon(ic) + "</div><h2>" + esc(title) + "</h2>" + (sub ? "<p>" + esc(sub) + "</p>" : "") + (extra || "") + "</div>";
  const state = {
    loading: (el, msg) => { el.innerHTML = '<div class="u-state is-loading" role="status"><span class="u-spin" aria-hidden="true"></span><p>' + esc(msg || "Chargement…") + "</p></div>"; },
    empty: (el, ic, title, sub, actionHtml) => { el.innerHTML = stateBox("is-empty", ic, title, sub, actionHtml); },
    error: (el, message, retry) => {
      el.innerHTML = stateBox("is-error", "alert", "Une erreur est survenue", message || "Impossible de charger les données.", retry ? '<button class="u-btn" type="button" data-retry>Réessayer</button>' : "");
      const b = el.querySelector("[data-retry]"); if (b) b.addEventListener("click", retry);
    }
  };

  /* ---------- Erreurs de formulaire ---------- */
  function setError(input, message) {
    const f = input.closest(".u-field") || input.parentNode;
    let p = f.querySelector(".u-err");
    if (!p) { p = document.createElement("p"); p.className = "u-err"; p.id = (input.id || "f") + "-err"; p.setAttribute("role", "alert"); f.appendChild(p); }
    p.textContent = message || "";
    input.setAttribute("aria-invalid", message ? "true" : "false");
    if (message) input.setAttribute("aria-describedby", p.id); else input.removeAttribute("aria-describedby");
    return !message;
  }
  function formBanner(form, message, kind) {
    let b = form.querySelector(".u-banner");
    if (!b) { b = document.createElement("div"); b.className = "u-banner"; b.setAttribute("role", "alert"); form.insertBefore(b, form.firstChild); }
    b.className = "u-banner " + (kind || "bad"); b.textContent = message || ""; b.hidden = !message;
  }
  function busy(btn, on, label) {
    if (on) { btn._t = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="u-spin sm" aria-hidden="true"></span>' + esc(label || "Veuillez patienter…"); }
    else { btn.disabled = false; if (btn._t) btn.innerHTML = btn._t; }
  }

  /* ---------- Vrai QR code (qrcode-generator) ---------- */
  function qrMatrix(text) { const q = qrcode(0, "M"); q.addData(String(text)); q.make(); return q; }
  function qrSvg(text, size) {                            // SVG scannable (utilisé dans la page et l'impression)
    const q = qrMatrix(text), n = q.getModuleCount(), m = 2, t = n + m * 2;
    let d = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += "M" + (c + m) + " " + (r + m) + "h1v1h-1z";
    return '<svg viewBox="0 0 ' + t + " " + t + '" width="' + size + '" height="' + size + '" role="img" aria-label="QR code du billet ' + esc(text) + '" shape-rendering="crispEdges"><rect width="' + t + '" height="' + t + '" fill="#fff"/><path fill="#0F172A" d="' + d + '"/></svg>';
  }
  function qrCanvas(canvas, text, px) {
    const q = qrMatrix(text), n = q.getModuleCount(), m = 2, t = n + m * 2, cell = Math.max(2, Math.floor((px || 260) / t));
    canvas.width = canvas.height = cell * t;
    const ctx = canvas.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.fillStyle = "#0F172A";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) ctx.fillRect((c + m) * cell, (r + m) * cell, cell, cell);
  }

  /* ---------- Fenêtre modale simple (focus + Échap) ---------- */
  function openDialog(html, onClose) {
    const prev = document.activeElement;
    const ov = document.createElement("div"); ov.className = "u-overlay";
    ov.innerHTML = '<div class="u-dialog" role="dialog" aria-modal="true"><button class="u-x" type="button" aria-label="Fermer">&times;</button>' + html + "</div>";
    document.body.appendChild(ov); document.body.classList.add("no-scroll");
    const close = () => { ov.remove(); document.body.classList.remove("no-scroll"); document.removeEventListener("keydown", key); if (prev && prev.focus) prev.focus(); if (onClose) onClose(); };
    const key = e => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", key);
    ov.addEventListener("click", e => { if (e.target === ov) close(); });
    ov.querySelector(".u-x").addEventListener("click", close);
    ov.querySelector(".u-x").focus();
    return { el: ov.firstChild, close };
  }

  document.addEventListener("DOMContentLoaded", () => { if (window.KiffAPI && KiffAPI.isApi()) ClientAPI.ready().then(mountAuthNav); else mountAuthNav(); });

  /* Fichier agenda (.ics) : heure locale flottante, durée par défaut 4 h */
  function downloadIcs(ev, ticket) {
    const p = ev.dateISO.split("-"), t = /(\d{1,2})h(\d{2})?/.exec(ev.time || "") || [];
    const z = n => String(n).padStart(2, "0"), start = new Date(+p[0], +p[1] - 1, +p[2], +t[1] || 0, +t[2] || 0), end = new Date(start.getTime() + 4 * 3600e3);
    const f = d => d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + "T" + z(d.getHours()) + z(d.getMinutes()) + "00";
    const e = v => String(v || "").replace(/[\\;,]/g, m => "\\" + m).replace(/\r?\n/g, "\\n");
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//KiffEvent//FR", "CALSCALE:GREGORIAN", "BEGIN:VEVENT", "UID:" + (ticket ? ticket.number : ev.id) + "@kiffevent", "DTSTAMP:" + f(new Date()), "DTSTART:" + f(start), "DTEND:" + f(end),
      "SUMMARY:" + e(ev.title), "LOCATION:" + e([ev.place, ev.city].filter(Boolean).join(", ")), "DESCRIPTION:" + e(ticket ? "Billet " + ticket.ticketType + " — " + ticket.number : ev.title), "END:VEVENT", "END:VCALENDAR"];
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" }));
    a.download = (ev.id || "evenement") + ".ics"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 500);
  }

  /* Information stockage local (aucun traceur) + état de connexion */
  function mountNotice() {
    try { if (localStorage.getItem("kiffevent:notice") === "1") return; } catch (_) { return; }
    const d = document.createElement("div"); d.className = "u-notice"; d.setAttribute("role", "region"); d.setAttribute("aria-label", "Information sur le stockage local");
    d.innerHTML = '<p>KiffEvent utilise uniquement le stockage de votre navigateur pour votre session et votre panier. Aucun traceur publicitaire. <a href="' + toClient("confidentialite.html") + '">En savoir plus</a></p><button type="button" class="u-btn">J\'ai compris</button>';
    d.querySelector("button").addEventListener("click", () => { try { localStorage.setItem("kiffevent:notice", "1"); } catch (_) {} d.remove(); });
    document.body.appendChild(d);
  }
  window.addEventListener("offline", () => toast("Vous êtes hors connexion."));
  window.addEventListener("online", () => toast("Connexion rétablie."));
  document.addEventListener("DOMContentLoaded", mountNotice);

  /* Bouton « Continuer avec Google » (GIS). Sans identifiant client configuré : bouton explicatif. */
  function mountGoogle(box, onDone) {
    const cid = window.KIFF_CONFIG && KIFF_CONFIG.googleClientId, G = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z"/><path fill="#FBBC05" d="M10.5 28.7A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.8-4.7l-7.9-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.8 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>';
    const done = async cred => { try { await ClientAPI.loginWithGoogle(cred); onDone(); } catch (e) { toast(e.message); } };
    if (!cid) {
      box.innerHTML = '<button type="button" class="u-btn ghost block u-social">' + G + "Continuer avec Google</button>";
      box.firstChild.addEventListener("click", () => toast("Connexion Google non configurée : ajoutez votre identifiant client dans client/js/client-config.js."));
      return;
    }
    const init = () => { google.accounts.id.initialize({ client_id: cid, callback: r => done(r.credential), ux_mode: "popup" }); google.accounts.id.renderButton(box, { theme: "outline", size: "large", width: Math.min(360, box.clientWidth || 320), text: "continue_with", locale: "fr" }); };
    if (window.google && google.accounts) return init();
    const sc = document.createElement("script"); sc.src = "https://accounts.google.com/gsi/client"; sc.async = true; sc.onload = init;
    sc.onerror = () => { box.innerHTML = '<p class="u-err">Google est inaccessible pour le moment.</p>'; }; document.head.appendChild(sc);
  }

  /* Bouton « afficher / masquer » sur les champs mot de passe */
  function eyeToggles() {
    document.querySelectorAll('input[type="password"]').forEach(inp => {
      if (inp.dataset.eye) return; inp.dataset.eye = "1";
      const w = document.createElement("div"); w.className = "u-pw"; inp.parentNode.insertBefore(w, inp); w.appendChild(inp);
      const b = document.createElement("button"); b.type = "button"; b.className = "u-pw-btn"; b.setAttribute("aria-label", "Afficher le mot de passe"); b.innerHTML = icon("eyeoff"); w.appendChild(b);
      b.addEventListener("click", () => { const show = inp.type === "password"; inp.type = show ? "text" : "password"; b.setAttribute("aria-label", show ? "Masquer le mot de passe" : "Afficher le mot de passe"); b.classList.toggle("on", show); b.innerHTML = icon(show ? "eye" : "eyeoff"); });
    });
  }
  document.addEventListener("DOMContentLoaded", eyeToggles);

  window.ClientUI = { mountGoogle, downloadIcs, esc, icon, initials, toast, requireAuth, goAfterLogin, safeNext, mountAuthNav, state, setError, formBanner, busy, qrSvg, qrCanvas, openDialog, toClient };
})();
