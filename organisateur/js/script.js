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
  // data URL (mode démo / image fraîchement choisie) ou image hébergée par l'API KiffEvent (KiffAPI.base + "/images/<id>")
  function ownImg(v) { var b = window.KiffAPI && KiffAPI.base; return !!b && typeof v === "string" && v.length < 200 && v.indexOf(b + "/images/") === 0 && /^[a-z0-9]{10,40}$/i.test(v.slice(b.length + 8)); }
  function okImg(v) { return typeof v === "string" && ((v.length < 450000 && IMG_RE.test(v)) || ownImg(v)) ? v : null; }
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
/* ============================================================
   KIFFEVENT — ESPACE ORGANISATEUR
   Interactivité (JavaScript Vanilla, sans framework)
   ============================================================ */

(function () {
  "use strict";

  /* ---------- Utilitaires ---------- */
  function $(sel, ctx) { return (ctx || document).querySelector(sel); }
  function $all(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }

  function showToast(message) {
    var toast = $("#toast");
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () {
      toast.classList.remove("show");
    }, 2600);
  }

  /* ---------- Navigation entre pages ---------- */
  var pageLinks = $all(".nav-link[data-page], .mobile-tab[data-page], [data-goto]");
  var pages = $all(".page");
  var pageTitleTargets = $all(".nav-link[data-page]");
  var mobileTabs = $all(".mobile-tab[data-page]");

  function goToPage(pageId) {
    pages.forEach(function (p) {
      p.classList.toggle("active", p.getAttribute("data-page") === pageId);
    });
    $all(".nav-link[data-page]").forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-page") === pageId);
    });
    mobileTabs.forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-page") === pageId);
    });
    closeSidebar();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  pageLinks.forEach(function (el) {
    el.addEventListener("click", function () {
      var target = el.getAttribute("data-page") || el.getAttribute("data-goto");
      if (target) goToPage(target);
    });
  });

  /* ---------- Sidebar mobile (drawer) ---------- */
  var sidebar = $("#sidebar");
  var backdrop = $("#backdrop");
  var menuToggle = $("#menuToggle");

  function openSidebar() {
    sidebar.classList.add("open");
    backdrop.classList.add("open");
  }
  function closeSidebar() {
    sidebar.classList.remove("open");
    backdrop.classList.remove("open");
  }
  menuToggle.addEventListener("click", function () {
    sidebar.classList.contains("open") ? closeSidebar() : openSidebar();
  });
  backdrop.addEventListener("click", closeSidebar);

  var mobilePlus = $("#mobilePlus");
  if (mobilePlus) mobilePlus.addEventListener("click", openSidebar);

  /* ---------- Notifications ---------- */
  var bellBtn = $("#bellBtn");
  var notifPanel = $("#notifPanel");
  var notifSidebarBtn = $("#notifSidebarBtn");

  function toggleNotif() { notifPanel.classList.toggle("open"); }
  bellBtn.addEventListener("click", function (e) { e.stopPropagation(); toggleNotif(); });
  notifSidebarBtn.addEventListener("click", function (e) { e.stopPropagation(); toggleNotif(); });
  document.addEventListener("click", function (e) {
    if (!notifPanel.contains(e.target) && e.target !== bellBtn) {
      notifPanel.classList.remove("open");
    }
  });

  /* ---------- Modales génériques ---------- */
  function openModal(id) { $(id).classList.add("open"); }
  function closeModal(el) { el.closest(".modal-overlay").classList.remove("open"); }

  $all("[data-close-modal]").forEach(function (btn) {
    btn.addEventListener("click", function () { closeModal(btn); });
  });
  $all(".modal-overlay").forEach(function (overlay) {
    overlay.addEventListener("click", function (e) {
      if (e.target === overlay) overlay.classList.remove("open");
    });
  });

  $("#openCreateEvent").addEventListener("click", function () { openModal("#createEventModal"); });
  $("#openAddStaff").addEventListener("click", function () { openModal("#addStaffModal"); });

  /* ---------- Aperçu d'image (upload) ---------- */
  function setupImagePreview(inputId, previewId, iconSvg, label) {
    var input = $(inputId);
    var preview = $(previewId);
    if (!input || !preview) return;
    input.addEventListener("change", function () {
      var file = input.files && input.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function (e) {
        preview.innerHTML = '<img src="' + e.target.result + '" alt="Aperçu">';
      };
      reader.readAsDataURL(file);
    });
    preview.resetPreview = function () {
      input.value = "";
      preview.innerHTML = iconSvg + '<span>' + label + '</span>';
    };
  }

  var eventImageIcon = '<svg class="ic-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="15" rx="2"/><circle cx="9" cy="10.5" r="1.7"/><path d="m5 18 5-5 3.5 3.5L18 12l2 2"/></svg>';
  var staffImageIcon = '<svg class="ic-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8.5" r="3.4"/><path d="M5 20c1.4-3.6 4-5.4 7-5.4s5.6 1.8 7 5.4"/></svg>';

  setupImagePreview("#eventImageInput", "#eventImagePreview", eventImageIcon, "Cliquez pour ajouter une image");
  setupImagePreview("#staffImageInput", "#staffImagePreview", staffImageIcon, "Ajouter");

  /* ---------- Catégories de billets (création d'évènement) ---------- */
  var categoryList = $("#categoryList");
  var categorySuggestions = $("#categorySuggestions");
  var addCustomCategoryBtn = $("#addCustomCategoryBtn");
  var categoryRowCount = 0;

  function addCategoryRow(name) {
    categoryRowCount++;
    var row = document.createElement("div");
    row.className = "category-row";
    row.innerHTML =
      '<input type="text" class="cat-name" placeholder="Nom de la catégorie" value="' + (name ? name.replace(/"/g, "&quot;") : "") + '" required>' +
      '<input type="number" class="cat-price" placeholder="Prix (FCFA)" min="0" required>' +
      '<input type="number" class="cat-places" placeholder="Nb places" min="1" required>' +
      '<button type="button" class="category-row-remove" title="Supprimer">&times;</button>';
    categoryList.appendChild(row);

    row.querySelector(".category-row-remove").addEventListener("click", function () {
      var catName = row.querySelector(".cat-name").value.trim();
      row.remove();
      if (catName) {
        var chip = categorySuggestions.querySelector('[data-cat="' + catName + '"]');
        if (chip) chip.classList.remove("chip-disabled");
      }
    });

    return row;
  }

  if (categorySuggestions) {
    $all(".chip", categorySuggestions).forEach(function (chip) {
      chip.addEventListener("click", function () {
        if (chip.classList.contains("chip-disabled")) return;
        addCategoryRow(chip.getAttribute("data-cat"));
        chip.classList.add("chip-disabled");
      });
    });
  }

  if (addCustomCategoryBtn) {
    addCustomCategoryBtn.addEventListener("click", function () {
      addCategoryRow("");
    });
  }

  function resetCategoryBuilder() {
    if (categoryList) categoryList.innerHTML = "";
    if (categorySuggestions) {
      $all(".chip", categorySuggestions).forEach(function (chip) { chip.classList.remove("chip-disabled"); });
    }
  }

  /* ---------- Onglets Paiements ---------- */
  var paymentsTabs = $("#paymentsTabs");
  var paymentsHistorique = $("#paymentsHistorique");
  var paymentsAnalyses = $("#paymentsAnalyses");

  if (paymentsTabs) {
    $all(".subtab", paymentsTabs).forEach(function (tab) {
      tab.addEventListener("click", function () {
        $all(".subtab", paymentsTabs).forEach(function (t) { t.classList.remove("active"); });
        tab.classList.add("active");
        var target = tab.getAttribute("data-tab");
        paymentsHistorique.style.display = target === "historique" ? "block" : "none";
        paymentsAnalyses.style.display = target === "analyses" ? "block" : "none";
        if (target === "analyses" && window.__orgAnalyses) window.__orgAnalyses();
      });
    });
  }

  /* ---------- Graphiques SVG légers (sans librairie) ---------- */
  function drawLineChart(selector, values) {
    var svg = $(selector);
    if (!svg) return;
    var w = 560, h = 170, pad = 12;
    var max = Math.max.apply(null, values) * 1.15 || 1;
    var min = 0;
    var stepX = (w - pad * 2) / (values.length - 1);

    function xy(i, v) {
      var x = pad + i * stepX;
      var y = h - pad - ((v - min) / (max - min)) * (h - pad * 2);
      return [x, y];
    }

    var points = values.map(function (v, i) { return xy(i, v).join(","); }).join(" ");
    var areaPoints = points + " " + (w - pad) + "," + (h - pad) + " " + pad + "," + (h - pad);

    svg.innerHTML =
      '<defs>' +
        '<linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0%" stop-color="#0a63f7" stop-opacity="0.28"/>' +
          '<stop offset="100%" stop-color="#0a63f7" stop-opacity="0"/>' +
        '</linearGradient>' +
      '</defs>' +
      '<polygon points="' + areaPoints + '" fill="url(#areaGrad)"></polygon>' +
      '<polyline points="' + points + '" fill="none" stroke="#0a63f7" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"></polyline>' +
      values.map(function (v, i) {
        var p = xy(i, v);
        return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="4" fill="#0a63f7" stroke="#fff" stroke-width="2"></circle>';
      }).join("");
  }

  function drawBarChart(selector, values) {
    var svg = $(selector);
    if (!svg) return;
    var w = 560, h = 170, pad = 10, gap = 14;
    var max = Math.max.apply(null, values) * 1.2 || 1;
    var barW = (w - pad * 2 - gap * (values.length - 1)) / values.length;

    var bars = values.map(function (v, i) {
      var barH = (v / max) * (h - pad * 2);
      var x = pad + i * (barW + gap);
      var y = h - pad - barH;
      return '<rect x="' + x + '" y="' + y + '" width="' + barW + '" height="' + barH + '" rx="6" fill="#0a63f7"></rect>';
    }).join("");

    svg.innerHTML = bars;
  }

  /* ---------- Date du jour (bandeau tableau de bord) ---------- */
  var jours = ["Dimanche","Lundi","Mardi","Mercredi","Jeudi","Vendredi","Samedi"];
  var mois = ["janvier","février","mars","avril","mai","juin","juillet","août","septembre","octobre","novembre","décembre"];
  var now = new Date();
  var dateLabel = $("#todayDate");
  if (dateLabel) {
    dateLabel.textContent = jours[now.getDay()] + " " + now.getDate() + " " + mois[now.getMonth()] + " " + now.getFullYear();
  }

  window.__org = { $: $, $all: $all, showToast: showToast, goToPage: goToPage, drawLineChart: drawLineChart, drawBarChart: drawBarChart,
    addCategoryRow: addCategoryRow, resetCategoryBuilder: resetCategoryBuilder, openModal: openModal, closeModal: closeModal };
})();

/* ==========================================================================
   Espace Organisateur — données réelles (session, événements, staff, ventes)
   Stockage partagé : kiffevent:createdEvents (lu par la page client),
   kiffevent_admin_state_v2 (billets/transactions écrits par le client, scannés par le staff).
   ========================================================================== */
(async function () {
  "use strict";
  var A = window.SpaceAuth, O = window.__org;
  if (!A || !O) return;
  var API = !!A.api;
  if (API) { try { await A.init(); } catch (e) { O.showToast(e.message); return; } }
  var me = A.guard("connexion.html");
  if (!me) return;

  var EK = "kiffevent:createdEvents", SK = "kiffevent_admin_state_v2", COMMISSION = (function () { try { var v = Number((JSON.parse(localStorage.getItem("kiffevent:settings") || "{}")).commissionRate); return v >= 0 && v <= 0.3 ? v : 0.10; } catch (_) { return 0.10; } })();
  var $ = O.$, $all = O.$all, esc = A.esc, toast = O.showToast;

  function rd(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } }
  function wr(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (_) { return false; } }
  function fcfa(n) { return n === 0 ? "0 FCFA" : String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " FCFA"; }
  function slug(s) { return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""); }
  function initials(n) { return String(n || "?").split(/\s+/).slice(0, 2).map(function (x) { return x[0]; }).join("").toUpperCase(); }
  function pad(n) { return String(n).padStart(2, "0"); }
  function fmtDate(iso) { var p = iso.split("-"); return p[2] + "/" + p[1] + "/" + p[0]; }

  /* ---------- Mode API : cache des données serveur (rien n'est stocké dans le navigateur) ---------- */
  var D = { events: [], staff: [], payments: [], finance: null, promos: {}, designs: {} }, linkCache = {}, pending = 0, loaderEl = null;
  function loading(d) {
    pending += d;
    if (!loaderEl) { loaderEl = document.createElement("div"); loaderEl.setAttribute("role", "status"); loaderEl.style.cssText = "position:fixed;left:16px;bottom:16px;z-index:60;background:#14296b;color:#fff;padding:6px 12px;border-radius:999px;font-size:12px;opacity:.92;display:none"; loaderEl.textContent = "Chargement…"; document.body.appendChild(loaderEl); }
    loaderEl.style.display = pending > 0 ? "block" : "none";
  }
  async function api(m, path, body) {
    loading(1);
    try { return await KiffAPI[m](path, body); }
    catch (e) { if (e.status === 401 && e.code === "AUTH") location.href = "connexion.html"; throw e; }
    finally { loading(-1); }
  }
  function errMsg(e) {
    if (e && e.fields && e.fields.length) { var seen = {}, out = []; e.fields.forEach(function (f) { if (f.message && !seen[f.message]) { seen[f.message] = 1; out.push(f.message); } }); if (out.length) return out.join(" "); }
    return (e && e.message) || "Une erreur est survenue.";
  }
  function adaptEvent(a) {
    var d = new Date(a.startsAt);
    return {
      id: a.id, title: a.title, type: a.type, cat: a.category, description: String(a.description || "").split(/\n{2,}/).filter(Boolean),
      dateISO: d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()), time: pad(d.getHours()) + "h" + pad(d.getMinutes()), startsAt: a.startsAt,
      place: a.place, city: a.city || "", contactEmail: a.contactEmail, contactPhone: a.contactPhone, image: a.imageUrl || "",
      status: a.status, reviewStatus: a.reviewStatus, rejectReason: a.rejectReason || "", lastModifiedAt: a.lastModifiedAt, editLockedUntil: a.editLockedUntil || null, ended: !!a.ended,
      tickets: (a.ticketTypes || []).map(function (t) { return { id: t.id, name: t.name, price: t.price, desc: t.description || "", color: t.color || "", remaining: t.places, left: t.remaining }; }),
      sold: a.sold || 0, used: a.used || 0, revenue: a.revenue || 0, organizer: { name: (a.organizer && a.organizer.name) || me.company || me.name }
    };
  }
  function adaptStaff(x) { return { id: x.id, name: x.name, staffRole: x.staffRole, status: x.status === "SUSPENDED" ? "DISABLED" : "ACTIVE", assignedEventIds: x.eventIds || [], phone: "" }; }
  async function load() {
    var r = await Promise.all([api("get", "/organizer/events"), api("get", "/organizer/staff"), api("get", "/organizer/payments"), api("get", "/organizer/finance")]);
    D.events = r[0].events.map(adaptEvent); D.staff = r[1].staff.map(adaptStaff); D.payments = r[2].payments; D.finance = r[3];
    var p = {}, g = {};
    await Promise.all(D.events.map(function (e) {
      return Promise.all([
        api("get", "/organizer/events/" + encodeURIComponent(e.id) + "/promo-codes").then(function (x) { p[e.id] = x.promoCodes; }, function () { p[e.id] = []; }),
        (dz.dirty && dz.evId === e.id && D.designs[e.id]) ? 0 : api("get", "/organizer/events/" + encodeURIComponent(e.id) + "/design").then(function (x) { g[e.id] = x; }, function () { })
      ]);
    }));
    D.promos = p; Object.keys(g).forEach(function (k) { D.designs[k] = g[k]; });
  }
  async function reload() { try { await load(); } catch (e) { toast(errMsg(e)); return; } refreshAll(); }

  /* ---------- Identité ---------- */
  $("#orgAvatar").textContent = initials(me.name);
  $("#orgName").textContent = me.name;
  $("#orgRole").textContent = me.company || "Organisateur";
  $("#logoutBtn").addEventListener("click", function () { Promise.resolve(A.logout()).then(function () { location.href = "connexion.html"; }); });
  var chip = $(".user-chip"); if (chip) chip.title = me.email;

  /* ---------- Accès aux données ---------- */
  function myEvents() { return API ? D.events : rd(EK, []).filter(function (e) { return e.organizerId === me.id; }); }
  function saveEvent(ev) {
    var all = rd(EK, []), i = all.findIndex(function (e) { return e.id === ev.id; });
    if (i >= 0) all[i] = ev; else all.push(ev);
    if (!wr(EK, all)) throw new Error("Enregistrement impossible : stockage du navigateur plein (image trop lourde ?).");
  }
  function removeEvent(id) { wr(EK, rd(EK, []).filter(function (e) { return e.id !== id; })); }
  function shared() { var s = rd(SK, {}); s.tickets = s.tickets || []; s.transactions = s.transactions || []; return s; }
  function startMs(ev) {
    var p = ev.dateISO.split("-"), t = /(\d{1,2})h(\d{2})?/.exec(ev.time || "") || [];
    return new Date(+p[0], +p[1] - 1, +p[2], +t[1] || 0, +t[2] || 0).getTime();
  }
  function isEnded(ev) { return API ? !!ev.ended : Date.now() > startMs(ev) + 8 * 3600e3; }
  function totalPlaces(ev) { return ev.tickets.reduce(function (n, t) { return n + (t.remaining || 0); }, 0); }

  // Ventes d'un ensemble d'événements
  function computeApi() {
    var evs = D.events, per = {}, tx = [], tickets = [], revenue = 0, refunds = 0, commission = 0;
    evs.forEach(function (e) { var by = {}; e.tickets.forEach(function (t) { by[t.name] = Math.max(0, t.remaining - t.left); }); per[e.id] = { sold: e.sold, used: e.used, revenue: e.revenue, byType: by }; });
    D.payments.forEach(function (p) {
      var d = p.confirmedAt ? new Date(p.confirmedAt) : null, ok = p.status === "SUCCESS";
      tx.push({ date: d ? pad(d.getDate()) + "/" + pad(d.getMonth() + 1) + "/" + d.getFullYear() : "", time: d ? pad(d.getHours()) + ":" + pad(d.getMinutes()) : "", iso: p.confirmedAt || "", ref: p.ref, ticketNumber: p.ticket, participantName: p.buyer, eventTitle: p.event, ticketType: p.type, amount: p.amount, method: p.method, status: ok ? "Réussi" : "Remboursé" });
      tickets.push({ number: p.ticket, iso: p.confirmedAt || "", status: ok ? "VALID" : "REFUNDED" });
      if (ok) { revenue += p.amount; commission += p.commission; } else refunds += p.amount;
    });
    var sold = 0; evs.forEach(function (e) { sold += e.sold; });
    return { events: evs, tickets: tickets, tx: tx, per: per, revenue: revenue, refunds: refunds, commission: commission, sold: sold };
  }
  function compute() {
    if (API) return computeApi();
    var evs = myEvents(), ids = {}, sh = shared();
    evs.forEach(function (e) { ids[e.id] = true; });
    var tickets = sh.tickets.filter(function (t) { return ids[t.eventId]; });
    var nums = {}; tickets.forEach(function (t) { nums[t.number] = t; });
    var tx = sh.transactions.filter(function (x) { return nums[x.ticketNumber]; });
    var per = {};
    evs.forEach(function (e) { per[e.id] = { sold: 0, used: 0, revenue: 0, byType: {} }; });
    tickets.forEach(function (t) {
      var p = per[t.eventId]; if (t.status === "REFUNDED") return;
      p.sold++; if (t.status === "USED") p.used++;
      var k = t.ticketType; p.byType[k] = (p.byType[k] || 0) + 1;
    });
    var revenue = 0, refunds = 0;
    tx.forEach(function (x) {
      var t = nums[x.ticketNumber];
      if (x.status === "Réussi") { revenue += x.amount; per[t.eventId].revenue += x.amount; }
      else if (x.status === "Remboursé") refunds += x.amount;
    });
    return { events: evs, tickets: tickets, tx: tx, per: per, revenue: revenue, refunds: refunds, sold: tickets.filter(function (t) { return t.status !== "REFUNDED"; }).length };
  }

  /* ---------- Statut affiché ---------- */
  function status(ev) {
    if (ev.status === "CANCELLED") return { key: "archive", text: "Annulé", pill: "pill-red" };
    if (ev.status === "SUSPENDED") return { key: "archive", text: "Suspendu", pill: "pill-red" };
    if (ev.reviewStatus === "REJECTED") return { key: "brouillon", text: "Refusé", pill: "pill-red" };
    if (ev.status === "DRAFT") return { key: "brouillon", text: "Brouillon", pill: "pill-gray" };
    if (ev.reviewStatus !== "APPROVED") return { key: "brouillon", text: "En attente de validation", pill: "pill-orange" };
    if (isEnded(ev)) return { key: "archive", text: "Terminé", pill: "pill-gray" };
    return { key: "publie", text: "Publié", pill: "pill-green" };
  }

  /* ---------- Rendu : Événements ---------- */
  var filterKey = "tous", query = "";
  var PLACEHOLDER = "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1948d6"/><stop offset="1" stop-color="#7c3fe0"/></linearGradient></defs><rect width="900" height="600" fill="url(#g)"/></svg>');

  function renderEvents() {
    var c = compute(), body = $("#eventsTableBody"), empty = $("#eventsEmpty");
    var rows = c.events.slice().sort(function (a, b) { return startMs(b) - startMs(a); }).filter(function (ev) {
      var st = status(ev);
      return (filterKey === "tous" || st.key === filterKey) && (!query || (ev.title + " " + ev.place + " " + ev.city).toLowerCase().indexOf(query) >= 0);
    });
    body.innerHTML = rows.map(function (ev) {
      var st = status(ev), p = c.per[ev.id], tot = totalPlaces(ev), act = [];
      if (ev.status !== "CANCELLED") act.push('<button class="icon-btn" data-act="edit" data-id="' + esc(ev.id) + '">Modifier</button>');
      if (ev.status === "DRAFT" || ev.reviewStatus === "REJECTED") act.push('<button class="icon-btn" data-act="submit" data-id="' + esc(ev.id) + '">Soumettre</button>');
      if (ev.status === "PUBLISHED" && ev.reviewStatus === "APPROVED") act.push('<a class="icon-btn" href="../client/evenement.html?id=' + encodeURIComponent(ev.id) + '" target="_blank" rel="noopener">Voir</a>');
      if (ev.status === "PUBLISHED" && p.sold === 0) act.push('<button class="icon-btn" data-act="unpublish" data-id="' + esc(ev.id) + '">Dépublier</button>');
      if (ev.status !== "CANCELLED" && !isEnded(ev) && p.sold > 0) act.push('<button class="icon-btn danger" data-act="cancel" data-id="' + esc(ev.id) + '">Annuler</button>');
      if (p.sold === 0 && ev.status !== "PUBLISHED" && ev.status !== "CANCELLED") act.push('<button class="icon-btn danger" data-act="delete" data-id="' + esc(ev.id) + '">Supprimer</button>');
      return '<tr><td><div class="ev-cell"><img src="' + esc(ev.image || PLACEHOLDER) + '" alt=""></div></td>' +
        '<td><strong>' + esc(ev.title) + '</strong><div class="tbl-sub">' + esc(ev.place) + (ev.city ? ", " + esc(ev.city) : "") + '</div>' +
        (ev.reviewStatus === "REJECTED" && ev.rejectReason ? '<div class="tbl-sub" style="color:var(--red-text)">Motif : ' + esc(ev.rejectReason) + '</div>' : "") + '</td>' +
        '<td>' + fmtDate(ev.dateISO) + '<div class="tbl-sub">' + esc(ev.time) + '</div></td>' +
        '<td><span class="pill ' + st.pill + '">' + st.text + '</span></td>' +
        '<td><strong>' + p.sold + '</strong> / ' + tot + '<div class="tbl-sub">' + fcfa(p.revenue) + '</div></td>' +
        '<td><div class="row-actions">' + act.join("") + '</div></td></tr>';
    }).join("");
    empty.style.display = rows.length ? "none" : "block";
    empty.innerHTML = c.events.length ? "Aucun événement ne correspond à votre recherche." : 'Aucun événement pour le moment. <span class="org-empty-link" id="emptyCreate">Créer mon premier événement</span>';
    var ec = $("#emptyCreate"); if (ec) ec.onclick = function () { $("#openCreateEvent").click(); };

    // Types de billets (tous événements à venir)
    var grid = $("#ticketTypesGrid"), noTypes = grid.nextElementSibling, cards = [];
    c.events.forEach(function (ev) {
      if (ev.status === "CANCELLED" || isEnded(ev)) return;
      ev.tickets.forEach(function (t) {
        var sold = c.per[ev.id].byType[t.name] || 0;
        cards.push('<div class="ticket-card"><div class="ticket-ic" style="background:' + esc(t.color || "#e6f0ff") + '22;color:' + esc(t.color || "#0a63f7") + '"><svg class="ic-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v1.5a1.5 1.5 0 0 0 0 3V15a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1.5a1.5 1.5 0 0 0 0-3V9Z"/></svg></div>' +
          '<div><strong>' + esc(t.name) + '</strong><div class="tbl-sub">' + esc(ev.title) + '</div><div class="tbl-sub">' + (t.price ? fcfa(t.price) : "Gratuit") + ' · ' + sold + '/' + t.remaining + ' vendus</div></div></div>');
      });
    });
    grid.innerHTML = cards.join(""); if (noTypes) noTypes.style.display = cards.length ? "none" : "block";
  }

  $all("#eventFilters .filter-tab").forEach(function (tab) {
    tab.addEventListener("click", function () {
      $all("#eventFilters .filter-tab").forEach(function (t) { t.classList.remove("active"); });
      tab.classList.add("active"); filterKey = tab.getAttribute("data-status"); renderEvents();
    });
  });
  $("#eventSearch").addEventListener("input", function () { query = this.value.trim().toLowerCase(); renderEvents(); });
  $("#topSearch").addEventListener("input", function () {
    var pg = $(".page.active"); if (pg && pg.getAttribute("data-page") === "events") { $("#eventSearch").value = this.value; query = this.value.trim().toLowerCase(); renderEvents(); }
  });

  function lockMsg(ev) { return ev.editLockedUntil ? "Cet événement a été modifié récemment. Une nouvelle modification sera possible le " + new Date(ev.editLockedUntil).toLocaleDateString("fr-FR") + "." : ""; }
  async function eventActionApi(act, ev, p) {
    var path = "/organizer/events/" + encodeURIComponent(ev.id);
    try {
      if (act === "edit") { var lk = lockMsg(ev); if (lk) return toast(lk); return openEventForm(ev); }
      if (act === "submit") { await api("post", path + "/submit"); toast("Événement soumis à l'administration pour validation."); }
      if (act === "unpublish") { await api("post", path + "/unpublish"); toast("Événement retiré de la vente."); }
      if (act === "delete") { if (!confirm("Supprimer définitivement « " + ev.title + " » ?")) return; await api("del", path); toast("Événement supprimé."); }
      if (act === "cancel") {
        if (!confirm("Annuler « " + ev.title + " » ?\n\nLes " + p.sold + " billet(s) vendu(s) seront marqués remboursés et ne seront plus valables à l'entrée.")) return;
        await api("post", path + "/cancel"); toast("Événement annulé, billets remboursés.");
      }
    } catch (err) { toast(errMsg(err)); }
    await reload();
  }
  $("#eventsTableBody").addEventListener("click", function (e) {
    var b = e.target.closest("[data-act]"); if (!b) return;
    var ev = myEvents().find(function (x) { return x.id === b.dataset.id; }); if (!ev) return;
    var act = b.dataset.act, p = compute().per[ev.id];
    if (API) return eventActionApi(act, ev, p);
    if (act === "edit") { var lk = KF && KF.editLockMessage(ev); if (lk) return toast(lk); return openEventForm(ev); }
    if (act === "submit") { ev.status = "PUBLISHED"; ev.reviewStatus = ev.reviewStatus === "APPROVED" ? "APPROVED" : "PENDING"; ev.rejectReason = ""; ev.updatedAt = new Date().toISOString(); saveEvent(ev); toast("Événement soumis à l'administration pour validation."); }
    if (act === "unpublish") { ev.status = "DRAFT"; ev.reviewStatus = "NONE"; ev.updatedAt = new Date().toISOString(); saveEvent(ev); toast("Événement retiré de la vente."); }
    if (act === "delete") { if (!confirm("Supprimer définitivement « " + ev.title + " » ?")) return; removeEvent(ev.id); toast("Événement supprimé."); }
    if (act === "cancel") {
      if (!confirm("Annuler « " + ev.title + " » ?\n\nLes " + p.sold + " billet(s) vendu(s) seront marqués remboursés et ne seront plus valables à l'entrée.")) return;
      var sh = shared(), nums = {};
      sh.tickets.forEach(function (t) { if (t.eventId === ev.id && t.status !== "REFUNDED") { t.status = "REFUNDED"; nums[t.number] = 1; } });
      sh.transactions.forEach(function (x) { if (nums[x.ticketNumber] && x.status === "Réussi") x.status = "Remboursé"; });
      sh.scans = sh.scans || {}; sh.scans.total = sh.tickets.filter(function (t) { return t.status !== "REFUNDED"; }).length; sh.scans.remaining = sh.tickets.filter(function (t) { return t.status === "VALID"; }).length;
      (sh.activityLog = sh.activityLog || []).unshift({ user: me.name, action: "Événement annulé", details: ev.title + " : " + Object.keys(nums).length + " billet(s) remboursé(s)", device: "Espace organisateur", status: "Succès", date: pad(new Date().getDate()) + "/" + pad(new Date().getMonth() + 1) + "/" + new Date().getFullYear(), time: pad(new Date().getHours()) + ":" + pad(new Date().getMinutes()), iso: new Date().toISOString() });
      wr(SK, sh); ev.status = "CANCELLED"; ev.updatedAt = new Date().toISOString(); saveEvent(ev); toast("Événement annulé, billets remboursés.");
    }
    refreshAll();
  });

  /* ---------- Formulaire événement (création / modification) ---------- */
  var form = $("#createEventForm"), editing = null, imageData = "";
  var CAT_MAP = { "Concert": "Concerts", "Festival": "Festivals", "Théâtre": "Théâtre", "Conférence": "Conférences", "Formation": "Formation", "Séminaire": "Conférences", "Networking / Corporate": "Conférences", "Sportif": "Sport" };
  var COLORS = ["#179be8", "#f59e0b", "#ec4899", "#10b981", "#8b5cf6", "#ef4444"];

  function fe(msg, input) { var b = $("#eventFormError"); b.hidden = !msg; b.textContent = msg || ""; if (input) { input.setAttribute("aria-invalid", "true"); input.focus(); } }
  function clearInvalid() { $all("[aria-invalid]", form).forEach(function (i) { i.removeAttribute("aria-invalid"); }); fe(""); }
  function updateTotal() { var n = 0; $all(".category-row .cat-places", form).forEach(function (i) { n += parseInt(i.value, 10) || 0; }); $("#placesTotal").textContent = "Total : " + n + " place" + (n > 1 ? "s" : ""); }
  form.addEventListener("input", function (e) { if (e.target.classList.contains("cat-places")) updateTotal(); e.target.removeAttribute && e.target.removeAttribute("aria-invalid"); });
  form.addEventListener("click", function (e) { if (e.target.closest(".chip,.category-row-remove,#addCustomCategoryBtn")) setTimeout(updateTotal, 0); });

  function openEventForm(ev) {
    editing = ev || null; clearInvalid(); form.reset(); O.resetCategoryBuilder(); imageData = "";
    var prev = $("#eventImagePreview"); if (prev.resetPreview) prev.resetPreview();
    $("#eventModalTitle").textContent = ev ? "Modifier l'événement" : "Créer un événement";
    var today = new Date(); $("#evDate").min = today.getFullYear() + "-" + pad(today.getMonth() + 1) + "-" + pad(today.getDate());
    if (ev) {
      $("#evTitle").value = ev.title; $("#evType").value = ev.type || ""; $("#evDesc").value = (ev.description || []).join("\n\n");
      $("#evDate").value = ev.dateISO; var t = /(\d{1,2})h(\d{2})?/.exec(ev.time || "") || []; $("#evTime").value = pad(+t[1] || 0) + ":" + pad(+t[2] || 0);
      $("#evPlace").value = ev.place; $("#evCity").value = ev.city || ""; $("#evEmail").value = ev.contactEmail || ""; $("#evPhone").value = ev.contactPhone || "";
      if (ev.image && ev.image.indexOf("data:image/svg") !== 0) { imageData = ev.image; prev.innerHTML = '<img src="' + esc(ev.image) + '" alt="Aperçu">'; }
      ev.tickets.forEach(function (t) { var r = O.addCategoryRow(t.name); r.dataset.tid = t.id; r.querySelector(".cat-price").value = t.price; r.querySelector(".cat-places").value = t.remaining; });
      if (API) $all(".chip", $("#categorySuggestions")).forEach(function (c) { if (ev.tickets.some(function (t) { return t.name === c.getAttribute("data-cat"); })) c.classList.add("chip-disabled"); });
    } else { $("#evEmail").value = me.email; }
    updateTotal(); O.openModal("#createEventModal");
  }
  $("#openCreateEvent").addEventListener("click", function () { openEventForm(null); });

  // Image : redimensionnée (900 px) et compressée pour tenir dans le stockage du navigateur
  $("#eventImageInput").addEventListener("change", function () {
    var f = this.files && this.files[0]; if (!f) return;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { fe("Image : formats acceptés JPEG, PNG ou WebP."); this.value = ""; return; }
    var rdr = new FileReader();
    rdr.onload = function () {
      var img = new Image();
      img.onload = function () {
        var k = Math.min(1, 900 / img.width), c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); imageData = c.toDataURL("image/jpeg", 0.8);
        if (API) for (var q = 0.7; imageData.length > 650000 && q > 0.3; q -= 0.1) imageData = c.toDataURL("image/jpeg", q);   // l'API accepte au plus ~700 000 caractères
        $("#eventImagePreview").innerHTML = '<img src="' + imageData + '" alt="Aperçu">';
      };
      img.src = rdr.result;
    };
    rdr.readAsDataURL(f);
  });

  var submitMode = "DRAFT";
  $all("#createEventForm button[type=submit]").forEach(function (b) { b.addEventListener("click", function () { submitMode = b.dataset.mode; }); });
  form.addEventListener("submit", async function (e) {
    e.preventDefault(); clearInvalid();
    var title = $("#evTitle").value.trim(), type = $("#evType").value, date = $("#evDate").value, time = $("#evTime").value, place = $("#evPlace").value.trim();
    var email = $("#evEmail").value.trim(), phone = $("#evPhone").value.trim();
    if (title.length < 3) return fe("Donnez un nom à l'événement (3 caractères minimum).", $("#evTitle"));
    if (!type) return fe("Choisissez un type d'événement.", $("#evType"));
    if (!date) return fe("Indiquez la date.", $("#evDate"));
    if (!time) return fe("Indiquez l'heure de début.", $("#evTime"));
    var tm = /^(\d{2}):(\d{2})$/.exec(time), timeLbl = pad(+tm[1]) + "h" + tm[2];
    var cand = { dateISO: date, time: timeLbl };
    if (startMs(cand) < Date.now() && (!editing || editing.dateISO !== date || editing.time !== timeLbl)) return fe("La date et l'heure doivent être dans le futur.", $("#evDate"));
    if (!place) return fe("Indiquez le lieu.", $("#evPlace"));
    if (!A.Validate.email(email)) return fe(A.MSG.email, $("#evEmail"));
    if (!A.Validate.phone(phone)) return fe(A.MSG.phone, $("#evPhone"));
    var rows = $all(".category-row", form); if (!rows.length) return fe("Ajoutez au moins une catégorie de billet.");
    var tickets = [], names = {}, per = editing ? compute().per[editing.id] : { byType: {} };
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i], nm = r.querySelector(".cat-name"), pr = r.querySelector(".cat-price"), pl = r.querySelector(".cat-places");
      var name = nm.value.trim(), price = Number(pr.value), places = Number(pl.value);
      if (!name) return fe("Chaque catégorie doit avoir un nom.", nm);
      if (API && name.length < 2) return fe("Le nom d'une catégorie comporte au moins 2 caractères.", nm);
      if (names[name.toLowerCase()]) return fe("Deux catégories portent le même nom : « " + name + " ».", nm);
      names[name.toLowerCase()] = 1;
      if (pr.value === "" || !Number.isInteger(price) || price < 0) return fe("Prix invalide pour « " + name + " » (entier en FCFA, 0 = gratuit).", pr);
      if (!Number.isInteger(places) || places < 1) return fe("Nombre de places invalide pour « " + name + " ».", pl);
      var sold = per.byType[name] || 0;
      if (places < sold) return fe("« " + name + " » : " + sold + " billet(s) déjà vendu(s), vous ne pouvez pas descendre sous ce nombre.", pl);
      var id = r.dataset.tid || slug(name) || ("cat" + i), old = editing && r.dataset.tid ? editing.tickets.filter(function (t) { return t.id === r.dataset.tid; })[0] : null;
      tickets.push({ id: id, name: name, price: price, desc: old ? old.desc : "", color: old && old.color ? old.color : COLORS[i % COLORS.length], remaining: places, isNew: !r.dataset.tid });
    }
    if (editing) {
      var sold2 = per.byType, kept = {}; tickets.forEach(function (t) { kept[t.name] = 1; });
      for (var k in sold2) if (sold2[k] && !kept[k]) return fe("La catégorie « " + k + " » a des billets vendus : elle ne peut pas être supprimée.");
    }
    if (editing && submitMode === "DRAFT" && per.sold > 0) return fe("Des billets sont déjà vendus : l'événement ne peut pas repasser en brouillon.");
    if (API) return saveEventApi({ title: title, type: type, date: date, time: time, place: place, email: email, phone: phone, tickets: tickets });
    if (editing && KF && KF.editLockMessage(editing)) return fe(KF.editLockMessage(editing));
    var now = new Date().toISOString(), base = editing || {};
    var ev = Object.assign({}, base, {
      id: base.id || (slug(title) + "-" + Math.random().toString(36).slice(2, 6)), organizerId: me.id, organizerEmail: me.email,
      title: title, type: type, cat: CAT_MAP[type] || "Autres", description: $("#evDesc").value.split(/\n{2,}/).map(function (x) { return x.trim(); }).filter(Boolean),
      dateISO: date, time: timeLbl, place: place, city: $("#evCity").value.trim(), contactEmail: email, contactPhone: A.Validate.phoneClean(phone),
      image: imageData || PLACEHOLDER, tickets: tickets,
      organizer: { name: me.company || me.name, initials: initials(me.company || me.name), verified: false, eventsCount: 0, about: "" },
      createdAt: base.createdAt || now, updatedAt: now
    });
    // verrou 7 jours : on ne l'enclenche que si un événement validé a réellement changé
    if (editing && base.reviewStatus === "APPROVED") {
      var sig = function (x) { return JSON.stringify([x.title, x.type, x.description, x.dateISO, x.time, x.place, x.city, x.contactEmail, x.contactPhone, x.image, x.tickets]); };
      ev.lastModifiedAt = sig(base) !== sig(ev) ? now : base.lastModifiedAt;
    }
    if (submitMode === "PUBLISH") { ev.status = "PUBLISHED"; ev.reviewStatus = base.reviewStatus === "APPROVED" ? "APPROVED" : "PENDING"; ev.rejectReason = ""; }
    else { ev.status = "DRAFT"; ev.reviewStatus = "NONE"; }
    try { saveEvent(ev); } catch (err) { return fe(err.message); }
    O.closeModal($("#createEventForm button[data-close-modal]")); editing = null;
    toast(submitMode === "PUBLISH" ? (ev.reviewStatus === "APPROVED" ? "Modifications enregistrées." : "Événement soumis à l'administration pour validation.") : "Brouillon enregistré.");
    refreshAll();
  });

  // Enregistrement via l'API : les règles (verrou 7 jours, places minimales, catégories vendues…) sont appliquées PAR LE SERVEUR.
  async function saveEventApi(v) {
    var desc = $("#evDesc").value.split(/\n{2,}/).map(function (x) { return x.trim(); }).filter(Boolean).join("\n\n");
    if (desc.length < 10) return fe("Décrivez l'événement (10 caractères minimum).", $("#evDesc"));
    var tm = /^(\d{2}):(\d{2})$/.exec(v.time), dp = v.date.split("-");
    var startsAt = new Date(+dp[0], +dp[1] - 1, +dp[2], +tm[1], +tm[2]).toISOString();
    var body = { title: v.title, type: v.type, category: CAT_MAP[v.type] || "Autres", description: desc, startsAt: startsAt, place: v.place, contactEmail: v.email, contactPhone: v.phone,
      ticketTypes: v.tickets.map(function (t) { var o = { name: t.name, price: t.price, places: t.remaining }; if (t.desc) o.description = t.desc; if (/^#[0-9a-f]{6}$/i.test(t.color)) o.color = t.color; if (!t.isNew) o.id = t.id; return o; }) };
    var city = $("#evCity").value.trim(); if (city || (editing && editing.city)) body.city = city;
    if (imageData) body.imageUrl = imageData; else if (editing && editing.image) body.imageUrl = null;
    var btns = $all("#createEventForm button[type=submit]"); btns.forEach(function (b) { b.disabled = true; });
    try {
      var saved;
      if (editing) {
        var cur = editing;
        if (body.title === cur.title) delete body.title; if (body.type === cur.type) delete body.type; if (body.category === cur.cat) delete body.category;
        if (body.description === cur.description.join("\n\n")) delete body.description; if (body.startsAt && new Date(body.startsAt).getTime() === new Date(cur.startsAt).getTime()) delete body.startsAt;
        if (body.place === cur.place) delete body.place; if (body.city === cur.city) delete body.city; if (body.contactEmail === cur.contactEmail) delete body.contactEmail; if (A.Validate.phoneClean(body.contactPhone) === A.Validate.phoneClean(cur.contactPhone)) delete body.contactPhone;
        if (body.imageUrl === cur.image || (body.imageUrl === null && !cur.image)) delete body.imageUrl;
        saved = (await api("patch", "/organizer/events/" + encodeURIComponent(cur.id), body)).event;
        if (submitMode === "PUBLISH" && saved.status === "DRAFT") await api("post", "/organizer/events/" + encodeURIComponent(cur.id) + "/submit");
        else if (submitMode === "DRAFT" && saved.status === "PUBLISHED") await api("post", "/organizer/events/" + encodeURIComponent(cur.id) + "/unpublish");
      } else {
        if (submitMode === "PUBLISH") body.submit = true;
        saved = (await api("post", "/organizer/events", body)).event;
      }
    } catch (err) { btns.forEach(function (b) { b.disabled = false; }); return fe(errMsg(err)); }
    btns.forEach(function (b) { b.disabled = false; });
    O.closeModal($("#createEventForm button[data-close-modal]")); var wasApproved = editing && editing.reviewStatus === "APPROVED"; editing = null;
    toast(submitMode === "PUBLISH" ? (wasApproved ? "Modifications enregistrées." : "Événement soumis à l'administration pour validation.") : "Brouillon enregistré.");
    await reload();
  }

  /* ---------- Staff ---------- */
  var staffForm = $("#addStaffForm"), editingStaff = null;
  function se(msg, input) { var b = $("#staffFormError"); b.hidden = !msg; b.textContent = msg || ""; if (input) { input.setAttribute("aria-invalid", "true"); input.focus(); } }
  function staffEventsBox(sel) {
    var evs = myEvents().filter(function (e) { return e.status !== "CANCELLED" && !isEnded(e); });
    $("#stEvents").innerHTML = evs.length ? evs.map(function (e) { return '<label><input type="checkbox" value="' + esc(e.id) + '"' + (sel.indexOf(e.id) >= 0 ? " checked" : "") + '> ' + esc(e.title) + '</label>'; }).join("") : '<span class="none">Créez d\'abord un événement pour pouvoir y affecter du staff.</span>';
  }
  function openStaffForm(m) {
    editingStaff = m || null; staffForm.reset(); se(""); $all("[aria-invalid]", staffForm).forEach(function (i) { i.removeAttribute("aria-invalid"); });
    $("#addStaffModal h3").textContent = m ? "Modifier le membre" : "Ajouter un membre";
    staffForm.querySelector("button[type=submit]").textContent = m ? "Enregistrer" : "Ajouter et générer l'identifiant";
    if (API) { $("#stPhone").closest(".form-field").style.display = "none"; $("#stName").disabled = !!m; }
    if (m) { $("#stName").value = m.name; $("#stPhone").value = m.phone || ""; $("#stRole").value = m.staffRole || "Contrôle des billets"; }
    staffEventsBox(m ? m.assignedEventIds : []);
    O.openModal("#addStaffModal");
  }
  $("#openAddStaff").addEventListener("click", function () { openStaffForm(null); });

  var lastMsg = "";
  var COPY_ICO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>';
  function linkBox(url) { return '<div class="linkbox"><input type="text" readonly value="' + esc(url) + '" aria-label="Lien"><button type="button" class="copy-btn" data-url="' + esc(url) + '">' + COPY_ICO + 'Copier</button></div>'; }
  document.addEventListener("click", function (e) { if (e.target.matches && e.target.matches(".linkbox input")) e.target.select(); });   // (pas de onclick en ligne : la CSP l'interdit)
  document.addEventListener("click", function (e) { var b = e.target.closest(".copy-btn"); if (!b || !b.dataset.url) return; copyText(b.dataset.url, "Lien copié."); b.classList.add("done"); b.lastChild.textContent = "Copié"; setTimeout(function () { b.classList.remove("done"); b.lastChild.textContent = "Copier"; }, 1600); });
  function copyText(t, ok) { (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast(ok); }, function () { toast("Copie impossible : sélectionnez le texte manuellement."); }); }
  function showAccess(m, code) {
    var evs = myEvents().filter(function (e) { return (m.assignedEventIds || []).indexOf(e.id) >= 0; });
    $("#inviteTitle").textContent = "Accès de " + m.name;
    $("#inviteSub").textContent = evs.length ? "Remettez-lui son identifiant et le lien de l'événement." : "Ce membre n'est affecté à aucun événement : modifiez-le pour lui en affecter un.";
    $("#inviteCode").textContent = code;
    var links = evs.map(function (e) { return { t: e.title, l: API ? (linkCache[e.id] || "") : A.eventLink(e.id) }; }).filter(function (x) { return x.l || !API; });
    $("#inviteLinks").innerHTML = links.length ? links.map(function (x) { return '<div class="invite-ev">' + esc(x.t) + '</div>' + linkBox(x.l); }).join("") : '<span class="tbl-sub">' + (API && evs.length ? "Le lien de scan se génère dans « Lien de scan par événement » (en générer un nouveau invalide l'ancien)." : "Aucun événement affecté") + '</span>';
    $("#inviteCopyCode").onclick = function () { copyText(code, "Identifiant copié."); };
    lastMsg = "Bonjour " + m.name + ", voici votre accès pour contrôler les billets (KiffEvent).\n" + links.map(function (x) { return "Événement « " + x.t + " » : " + x.l; }).join("\n") + "\nVotre identifiant personnel : " + code + "\nOuvrez le lien, saisissez l'identifiant, puis scannez. Ne le partagez pas.";
    var ph = m.phone && !API ? "225" + String(m.phone).replace(/\D/g, "").replace(/^225/, "") : "";
    $("#inviteWa").href = "https://wa.me/" + ph + "?text=" + encodeURIComponent(lastMsg);
    O.openModal("#inviteModal");
  }
  $("#inviteCopy").addEventListener("click", function () { copyText(lastMsg, "Message copié."); });
  // Mode API : le code personnel n'est montré qu'une fois ; on l'efface de la page dès que la fenêtre se ferme.
  if (API) new MutationObserver(function () {
    if (!$("#inviteModal").classList.contains("open")) { $("#inviteCode").textContent = ""; lastMsg = ""; $("#inviteWa").removeAttribute("href"); $("#inviteCopyCode").onclick = null; $("#inviteLinks").textContent = ""; }
  }).observe($("#inviteModal"), { attributes: true, attributeFilter: ["class"] });

  function renderEvLinks() {
    var evs = myEvents().filter(function (e) { return e.status !== "CANCELLED" && !isEnded(e); }), box = $("#evLinksList");
    box.innerHTML = evs.length ? evs.map(function (e) {
      var l = API ? (linkCache[e.id] || "") : A.eventLink(e.id), n = rawStaff().filter(function (s) { return (s.assignedEventIds || []).indexOf(e.id) >= 0 && (s.status || "ACTIVE") === "ACTIVE"; }).length;
      return '<div class="evlink"><div class="evlink-info"><strong>' + esc(e.title) + '</strong><div class="tbl-sub">' + n + ' membre' + (n > 1 ? "s" : "") + ' affecté' + (n > 1 ? "s" : "") + '</div></div>' + (l ? linkBox(l) : '<span class="tbl-sub">Lien non affiché : générez-en un pour le partager.</span>') +
        '<button type="button" class="renew-btn" data-lact="renew" data-id="' + esc(e.id) + '">' + (API && !l ? "Générer le lien" : "Nouveau lien") + '</button></div>';
    }).join("") : '<span class="tbl-sub">Créez un événement pour obtenir son lien de scan.</span>';
  }
  $("#evLinksList").addEventListener("click", async function (e) {
    var b = e.target.closest("[data-lact]"); if (!b) return;
    if (!confirm("Générer un nouveau lien ?\n\nL'ancien lien ne fonctionnera plus pour les nouvelles connexions. Les appareils déjà connectés restent actifs.")) return;
    if (API) {
      try { var r = await api("post", "/organizer/events/" + encodeURIComponent(b.dataset.id) + "/staff-link"); linkCache[b.dataset.id] = new URL("../staff/acces.html?e=" + encodeURIComponent(r.token), location.href).href; }
      catch (err) { return toast(errMsg(err)); }
      toast("Nouveau lien généré."); return renderEvLinks();
    }
    A.eventLink(b.dataset.id, true); toast("Nouveau lien généré."); renderEvLinks();
  });

  staffForm.addEventListener("submit", async function (e) {
    e.preventDefault(); se("");
    var f = { name: $("#stName").value, phone: $("#stPhone").value };
    var ids = $all("#stEvents input:checked").map(function (i) { return i.value; }), role = $("#stRole").value;
    if (String(f.name).trim().length < 2) return se("Indiquez le nom du membre (2 caractères minimum).", $("#stName"));
    if (!API && f.phone.trim() && !A.Validate.phone(f.phone)) return se(A.MSG.phone, $("#stPhone"));
    if (API && !ids.length) return se("Affectez au moins un événement à ce membre.");
    var btn = staffForm.querySelector("button[type=submit]"); btn.disabled = true;
    try {
      if (API) {
        if (editingStaff) {
          await api("patch", "/organizer/staff/" + encodeURIComponent(editingStaff.id), { eventIds: ids, staffRole: role });
          toast("Membre mis à jour."); O.closeModal(staffForm.querySelector("[data-close-modal]"));
        } else {
          var cr = await api("post", "/organizer/staff", { name: f.name.trim().replace(/\s+/g, " "), staffRole: role, eventIds: ids });
          O.closeModal(staffForm.querySelector("[data-close-modal]"));
          showAccess({ name: cr.staff.name, phone: "", assignedEventIds: cr.staff.eventIds }, cr.code);
        }
        await reload(); btn.disabled = false; return;
      }
      if (editingStaff) {
        A.updateStaff(editingStaff.id, { name: f.name.trim().replace(/\s+/g, " "), phone: f.phone.trim() ? A.Validate.phoneClean(f.phone) : "", staffRole: role, assignedEventIds: ids });
        toast("Membre mis à jour.");
        O.closeModal(staffForm.querySelector("[data-close-modal]"));
      } else {
        var acc = await A.createStaff({ name: f.name, phone: f.phone, assignedEventIds: ids });
        A.updateStaff(acc.id, { staffRole: role });
        var code = await A.newStaffCode(acc.id);
        O.closeModal(staffForm.querySelector("[data-close-modal]"));
        showAccess({ name: acc.name, phone: acc.phone, assignedEventIds: ids }, code);
      }
      refreshAll();
    } catch (err) { se(err.message, err.field ? $(err.field) : null); }
    btn.disabled = false;
  });

  function rawStaff() { if (API) return D.staff; return rd("kiffevent:accounts", []).filter(function (a) { return a.role === "STAFF" && a.organizerId === me.id; }); }
  function renderStaff() {
    var list = rawStaff(), evs = {}; myEvents().forEach(function (e) { evs[e.id] = e.title; });
    var pg = $('.page[data-page="staff"]'), vals = $all(".stat-value", pg), labels = $all(".stat-label", pg);
    var act = list.filter(function (s) { return (s.status || "ACTIVE") === "ACTIVE"; }).length, noEv = list.filter(function (s) { return !(s.assignedEventIds || []).some(function (id) { return evs[id]; }); }).length;
    labels[2].textContent = "Sans événement affecté";
    vals[0].textContent = list.length; vals[1].textContent = act; vals[2].textContent = noEv; vals[3].textContent = list.length - act;
    $all(".stat-delta", pg).forEach(function (d) { d.style.display = "none"; });
    var body = $("tbody", pg), empty = $(".table-empty", pg);
    body.innerHTML = list.map(function (s) {
      var on = (s.status || "ACTIVE") === "ACTIVE", names = (s.assignedEventIds || []).map(function (id) { return evs[id]; }).filter(Boolean), st;
      if (!on) st = ["pill-gray", "Désactivé"];
      else if (API) st = ["pill-green", "Actif"];
      else if (s.lastLoginAt) st = ["pill-green", "Connecté le " + new Date(s.lastLoginAt).toLocaleDateString("fr-FR") + " " + new Date(s.lastLoginAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })];
      else st = ["pill-orange", "Pas encore connecté"];
      return '<tr><td><strong>' + esc(s.name) + '</strong><div class="tbl-sub">' + esc(s.phone || "Pas de téléphone") + '</div></td><td>' + esc(s.staffRole || "Contrôle des billets") + '</td>' +
        '<td>' + (names.length ? names.map(esc).join(", ") : '<span class="tbl-sub">Aucun</span>') + '</td>' +
        '<td><span class="pill ' + st[0] + '">' + st[1] + '</span></td>' +
        '<td><div class="row-actions"><button class="icon-btn" data-sact="edit" data-id="' + esc(s.id) + '">Modifier</button>' +
        (on ? '<button class="icon-btn" data-sact="link" data-id="' + esc(s.id) + '">' + "Nouveau code" + '</button>' : "") + (API ? '<button class="icon-btn danger" data-sact="delete" data-id="' + esc(s.id) + '">Supprimer</button>' : "") +
        '<button class="icon-btn' + (on ? " danger" : "") + '" data-sact="toggle" data-id="' + esc(s.id) + '">' + (on ? "Désactiver" : "Réactiver") + '</button></div></td></tr>';
    }).join("");
    empty.style.display = list.length ? "none" : "block";
  }
  async function staffActionApi(act, s) {
    var path = "/organizer/staff/" + encodeURIComponent(s.id);
    try {
      if (act === "link") {
        if (!confirm("Générer un nouveau code pour " + s.name + " ?\n\nL'ancien code ne fonctionnera plus et ses appareils seront déconnectés.")) return;
        var r = await api("post", path + "/reset-code"); showAccess(s, r.code); return;
      }
      if (act === "delete") { if (!confirm("Supprimer " + s.name + " ? Son accès est coupé définitivement.")) return; await api("del", path); toast("Membre supprimé."); }
      if (act === "toggle") {
        var on = s.status === "ACTIVE";
        if (on && !confirm("Désactiver " + s.name + " ? Son accès est coupé immédiatement.")) return;
        await api("patch", path, { status: on ? "SUSPENDED" : "ACTIVE" }); toast(on ? "Membre désactivé." : "Membre réactivé.");
      }
    } catch (err) { toast(errMsg(err)); }
    await reload();
  }
  $('.page[data-page="staff"] tbody').addEventListener("click", function (e) {
    var b = e.target.closest("[data-sact]"); if (!b) return;
    var s = rawStaff().find(function (x) { return x.id === b.dataset.id; }); if (!s) return;
    if (API && b.dataset.sact !== "edit") return staffActionApi(b.dataset.sact, s);
    if (b.dataset.sact === "edit") return openStaffForm({ id: s.id, name: s.name, phone: s.phone, staffRole: s.staffRole, assignedEventIds: s.assignedEventIds || [] });
    if (b.dataset.sact === "link") {
      if (!confirm("Générer un nouveau code pour " + s.name + " ?\n\nL'ancien code ne fonctionnera plus et ses appareils seront déconnectés.")) return;
      A.newStaffCode(s.id).then(function (code) { showAccess(s, code); renderStaff(); }); return;
    }
    var on = (s.status || "ACTIVE") === "ACTIVE";
    if (on && !confirm("Désactiver " + s.name + " ? Son accès est coupé immédiatement.")) return;
    A.updateStaff(s.id, { status: on ? "DISABLED" : "ACTIVE" }); toast(on ? "Membre désactivé." : "Membre réactivé."); renderStaff();
  });

  /* ---------- Paiements ---------- */
  var txRows = [];
  var KF = window.KiffFinance, STATE_TXT = { bloque: ["Bloqué jusqu'à la fin", "pill-orange"], disponible: ["Disponible", "pill-green"], annule: ["Annulé", "pill-red"] };
  var WD_TXT = { PENDING: ["En attente", "pill-orange"], PAID: ["Versé", "pill-green"], REJECTED: ["Refusé", "pill-red"] };
  // Mode API : tous les montants viennent du serveur (GET /organizer/finance) ; ici on ne fait que les mettre en forme.
  function ledgerApi() {
    var f = D.finance || { events: [], withdrawals: [] };
    return { rate: f.gross > 0 ? f.commission / f.gross : null, available: f.available, blocked: f.blocked, pending: f.pending, paid: f.paidOut, min: f.minWithdrawal,
      rows: f.events.map(function (x) { var d = new Date(x.startsAt); return { title: x.title, dateISO: d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()), gross: x.gross, commission: x.commission, net: x.net, state: (x.status === "CANCELLED" || x.status === "SUSPENDED") ? "annule" : (x.released ? "disponible" : "bloque"), availableAt: new Date(x.releaseAt) }; }),
      withdrawals: f.withdrawals };
  }
  function renderWallet() {
    if (!KF) return; var L = API ? ledgerApi() : KF.ledger(me.id);
    $("#wAvailable").textContent = fcfa(L.available); $("#wBlocked").textContent = fcfa(L.blocked); $("#wPending").textContent = fcfa(L.pending); $("#wPaid").textContent = fcfa(L.paid);
    $("#wRate").textContent = $("#wRate2").textContent = L.rate === null ? "—" : Math.round(L.rate * 100);
    $("#walletRows").innerHTML = L.rows.length ? L.rows.map(function (x) {
      var s = STATE_TXT[x.state];
      return "<tr><td>" + esc(x.title) + '<div class="tbl-sub">' + fmtDate(x.dateISO) + "</div></td><td>" + fcfa(x.gross) + "</td><td>" + fcfa(x.commission) + "</td><td><strong>" + fcfa(x.net) + '</strong></td><td><span class="pill ' + s[1] + '">' + s[0] + "</span>" + (x.state === "bloque" ? '<div class="tbl-sub">Libéré le ' + x.availableAt.toLocaleDateString("fr-FR") + "</div>" : "") + "</td></tr>";
    }).join("") : '<tr><td colspan="5" class="tbl-sub">Aucun événement pour le moment.</td></tr>';
    $("#withdrawRows").innerHTML = L.withdrawals.length ? L.withdrawals.map(function (w) {
      var s = WD_TXT[w.status] || WD_TXT.PENDING;
      return "<tr><td>" + esc(new Date(w.requestedAt).toLocaleDateString("fr-FR")) + "</td><td><strong>" + fcfa(w.amount) + "</strong></td><td>" + esc(w.method) + '</td><td><span class="pill ' + s[1] + '">' + s[0] + "</span></td></tr>";
    }).join("") : '<tr><td colspan="4" class="tbl-sub">Aucun retrait pour le moment.</td></tr>';
    return L;
  }
  var wdBtn = $("#openWithdraw");
  if (wdBtn && KF) {
    wdBtn.addEventListener("click", function () {
      var L = renderWallet(), err = $("#withdrawError"); err.hidden = true; $("#withdrawForm").reset();
      var minW = API && L.min ? L.min : KF.MIN_WITHDRAW;
      $("#wmAvail").textContent = fcfa(L.available); $("#wmMin").textContent = String(minW).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
      $("#wdAmount").max = L.available; $("#wdPhone").value = me.phone || "";
      if (!API && L.available < KF.MIN_WITHDRAW) { toast(L.blocked > 0 ? "Aucun solde disponible : l'argent de vos événements à venir est bloqué jusqu'à leur fin." : "Aucun solde disponible pour le moment."); return; }
      O.openModal("#withdrawModal");
    });
    $("#withdrawForm").addEventListener("submit", async function (e) {
      e.preventDefault(); var err = $("#withdrawError");
      if (API) {
        var amt = Number($("#wdAmount").value);
        if (!Number.isInteger(amt) || amt <= 0) { err.textContent = "Montant invalide (nombre entier en FCFA)."; err.hidden = false; return; }
        var sb = $("#withdrawForm button[type=submit]"); sb.disabled = true;
        try { var w = (await api("post", "/organizer/withdrawals", { amount: amt, method: $("#wdMethod").value, phone: $("#wdPhone").value })).withdrawal; O.closeModal($("#withdrawForm button[data-close-modal]")); toast("Demande de retrait envoyée : " + fcfa(w.amount) + "."); err.hidden = true; await reload(); }
        catch (x) { err.textContent = errMsg(x); err.hidden = false; }
        sb.disabled = false; return;
      }
      var r = KF.requestWithdrawal(me, $("#wdAmount").value, $("#wdMethod").value, $("#wdPhone").value);
      if (!r.ok) { err.textContent = r.error; err.hidden = false; return; }
      O.closeModal($("#withdrawForm button[data-close-modal]")); toast("Demande de retrait envoyée : " + fcfa(r.withdrawal.amount) + "."); renderWallet();
    });
  }
  function renderPayments(c) {
    renderWallet();
    var pg = $('.page[data-page="payments"]'), vals = $all(".stat-value", pg);
    vals[0].textContent = fcfa(c.revenue); vals[1].textContent = fcfa(API ? c.commission : c.revenue * COMMISSION); vals[2].textContent = c.sold; vals[3].textContent = fcfa(c.refunds);
    $all(".stat-delta", pg).forEach(function (d, i) { if (i === 1 && !API) d.textContent = "(" + Math.round(COMMISSION * 100) + " %)"; else d.style.display = "none"; });
    var nums = {}; c.tickets.forEach(function (t) { nums[t.number] = t; });
    txRows = c.tx.slice().sort(function (a, b) { return (b.iso || "").localeCompare(a.iso || ""); });
    var body = $("#paymentsHistorique tbody"), empty = $("#paymentsHistorique .table-empty");
    body.innerHTML = txRows.slice(0, 100).map(function (x) {
      var ok = x.status === "Réussi";
      return '<tr><td>' + esc(x.date) + '<div class="tbl-sub">' + esc(x.time) + '</div></td><td>' + esc(x.participantName) + '</td><td>' + esc(x.eventTitle) + '</td><td>' + esc((nums[x.ticketNumber] || {}).ticketType || "") + '</td><td><strong>' + fcfa(x.amount) + '</strong></td><td>' + esc(x.method) + '</td><td><span class="pill ' + (ok ? "pill-green" : "pill-orange") + '">' + (ok ? "Payé" : "Remboursé") + '</span></td></tr>';
    }).join("");
    empty.style.display = txRows.length ? "none" : "block";
  }
  function csvCell(v) { v = String(v == null ? "" : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }
  $("#exportBtn").addEventListener("click", async function () {
    if (API) {
      try { var blob = await KiffAPI.download("/organizer/payments.csv"), a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "kiffevent-paiements.csv"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 500); toast("Export CSV téléchargé."); }
      catch (err) { toast(errMsg(err)); }
      return;
    }
    if (!txRows.length) return toast("Aucune transaction à exporter.");
    var lines = [["Date", "Heure", "Référence", "Billet", "Client", "Événement", "Montant (FCFA)", "Moyen de paiement", "Statut"].map(csvCell).join(";")];
    txRows.forEach(function (x) { lines.push([x.date, x.time, x.ref, x.ticketNumber, x.participantName, x.eventTitle, x.amount, x.method, x.status].map(csvCell).join(";")); });
    var blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }), a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "kiffevent-paiements.csv"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 500);
    toast("Export CSV téléchargé.");
  });
  window.__orgAnalyses = function () {
    var c = compute(), vals = c.events.map(function (e) { return c.per[e.id].revenue; }).slice(0, 8);
    O.drawBarChart("#analysesChart", vals.length ? vals : [0]);
    var panel = $("#paymentsAnalyses .panel"), note = $("#anNote"); if (!note) { note = document.createElement("div"); note.id = "anNote"; note.className = "tbl-sub"; note.style.padding = "8px 4px"; panel.appendChild(note); }
    note.innerHTML = c.events.length ? c.events.slice(0, 8).map(function (e, i) { return (i + 1) + ". " + esc(e.title) + " : " + fcfa(c.per[e.id].revenue); }).join("<br>") : "Aucune donnée pour le moment.";
  };

  /* ---------- Tableau de bord ---------- */
  function renderDashboard(c) {
    var pg = $('.page[data-page="dashboard"]'), vals = $all(".stats-grid .stat-value", pg), deltas = $all(".stats-grid .stat-delta", pg);
    var total = 0; c.events.forEach(function (e) { if (e.status !== "CANCELLED") total += totalPlaces(e); });
    if (API) { var rem = 0; c.events.forEach(function (e) { if (e.status !== "CANCELLED") e.tickets.forEach(function (t) { rem += t.left; }); }); vals[1].textContent = rem; deltas[1].textContent = "sur " + total; }
    var month = c.events.filter(function (e) { var d = new Date(e.createdAt || 0), n = new Date(); return d.getMonth() === n.getMonth() && d.getFullYear() === n.getFullYear(); }).length;
    vals[0].textContent = c.events.length; if (API) deltas[0].style.display = "none"; else deltas[0].textContent = "+" + month + " ce mois";
    if (!API) { vals[1].textContent = Math.max(0, total - c.sold); deltas[1].textContent = "sur " + total; }
    vals[2].textContent = c.sold; deltas[2].style.display = "none";
    vals[3].textContent = fcfa(c.revenue); deltas[3].style.display = "none";

    var panels = $all(".panels-row", pg)[1].querySelectorAll(".panel");
    function fill(panel, html) { var e = panel.querySelector(".table-empty"), l = panel.querySelector(".dash-list"); if (!l) { l = document.createElement("div"); l.className = "dash-list"; panel.insertBefore(l, e); } l.innerHTML = html; e.style.display = html ? "none" : "block"; }
    var upcoming = c.events.filter(function (e) { return status(e).key === "publie"; }).sort(function (a, b) { return startMs(a) - startMs(b); }).slice(0, 5);
    fill(panels[0], upcoming.map(function (e) { var p = c.per[e.id], tot = totalPlaces(e); return '<div class="list-row"><div class="who"><div class="name">' + esc(e.title) + '</div><div class="time">' + fmtDate(e.dateISO) + " · " + esc(e.time) + '</div></div><div class="qty">' + p.sold + " / " + tot + '</div></div>'; }).join(""));
    var nums = {}; c.tickets.forEach(function (t) { nums[t.number] = t; });
    var recent = c.tx.slice().sort(function (a, b) { return (b.iso || "").localeCompare(a.iso || ""); }).slice(0, 6);
    fill(panels[1], recent.map(function (x) { return '<div class="list-row"><div class="mini-avatar">' + esc(initials(x.participantName)) + '</div><div class="who"><div class="name">' + esc(x.participantName) + '</div><div class="time">' + esc(x.eventTitle) + " · " + esc(x.date) + " " + esc(x.time) + '</div></div><div class="qty">' + fcfa(x.amount) + '</div></div>'; }).join(""));

    drawSales(c);
    var title = $(".promo-widget .title"); if (title) title.textContent = upcoming[0] ? upcoming[0].title : "Aucun événement actif";
  }
  function drawSales(c) {
    var sel = $("#salesRange"), days = sel ? parseInt(sel.value, 10) || 7 : 7, n = Math.min(days, 12), buckets = new Array(n).fill(0), span = days / n;
    var now = Date.now(), day = 86400e3;
    c.tickets.forEach(function (t) { if (t.status === "REFUNDED") return; var age = (now - new Date(t.iso).getTime()) / day; if (age >= 0 && age < days) buckets[n - 1 - Math.floor(age / span)]++; });
    O.drawLineChart("#salesChart", buckets.length > 1 ? buckets : [0, 0]);
  }
  if ($("#salesRange")) $("#salesRange").addEventListener("change", function () { drawSales(compute()); });

  /* ---------- Notifications ---------- */
  function renderNotifs(c) {
    var items = [];
    c.events.forEach(function (e) {
      if (e.reviewStatus === "APPROVED" && e.reviewedAt) items.push({ iso: e.reviewedAt, t: "« " + e.title + " » a été validé et est en vente." });
      if (e.reviewStatus === "REJECTED") items.push({ iso: e.reviewedAt || e.updatedAt || "", t: "« " + e.title + " » a été refusé" + (e.rejectReason ? " : " + e.rejectReason : ".") });
    });
    c.tx.forEach(function (x) { if (x.status === "Réussi") items.push({ iso: x.iso, t: x.participantName + " a acheté un billet pour « " + x.eventTitle + " » (" + fcfa(x.amount) + ")." }); });
    items.sort(function (a, b) { return (b.iso || "").localeCompare(a.iso || ""); });
    var panel = $("#notifPanel"); panel.innerHTML = "<h4>Notifications</h4>" + (items.length ? items.slice(0, 8).map(function (i) { return '<div class="notif-item">' + esc(i.t) + '</div>'; }).join("") : '<div class="notif-item" style="text-align:center;color:var(--text-muted)">Aucune notification pour le moment</div>');
    var dot = $(".bell-dot"); if (dot) dot.style.display = items.length ? "" : "none";
  }


  /* ---------- Codes promo (kiffevent:promoCodes, validés côté client par ClientAPI) ---------- */
  var PK = "kiffevent:promoCodes";
  function renderPromos() {
    var evs = myEvents().filter(function (e) { return e.status !== "CANCELLED" && !isEnded(e); }), ids = {};
    myEvents().forEach(function (e) { ids[e.id] = e.title; });
    var sel = $("#pmEvent"), keep = sel.value;
    sel.innerHTML = evs.length ? evs.map(function (e) { return '<option value="' + esc(e.id) + '">' + esc(e.title) + '</option>'; }).join("") : '<option value="">Créez d\'abord un événement</option>';
    if (keep) sel.value = keep;
    var list = API ? [].concat.apply([], Object.keys(D.promos).map(function (id) { return (D.promos[id] || []).map(function (p) { return { code: p.code, pct: p.pct, eventId: id, maxUses: p.maxUses, uses: p.uses, expiresAt: p.expiresAt ? String(p.expiresAt).slice(0, 10) : null }; }); })) : rd(PK, []).filter(function (p) { return p.organizerId === me.id; });
    $("#promoList").innerHTML = list.length ? '<div class="table-scroll"><table><thead><tr><th>Code</th><th>Réduction</th><th>Événement</th><th>Utilisations</th><th>Expire</th><th></th></tr></thead><tbody>' + list.map(function (p) {
      return '<tr><td><strong>' + esc(p.code) + '</strong></td><td>' + p.pct + ' %</td><td>' + esc(ids[p.eventId] || "(supprimé)") + '</td><td>' + (p.uses || 0) + (p.maxUses ? " / " + p.maxUses : "") + '</td><td>' + (p.expiresAt ? fmtDate(p.expiresAt) : "—") + '</td><td><button class="icon-btn danger" data-promo="' + esc(p.code) + '" data-ev="' + esc(p.eventId) + '">Supprimer</button></td></tr>';
    }).join("") + '</tbody></table></div>' : '<div class="table-empty" style="text-align:center;padding:20px;color:var(--text-muted)">Aucun code promo pour le moment</div>';
  }
  function pe(msg, input) { var b = $("#promoError"); b.hidden = !msg; b.textContent = msg || ""; if (input) input.focus(); }
  $("#promoForm").addEventListener("submit", async function (e) {
    e.preventDefault(); pe("");
    var code = $("#pmCode").value.trim().toUpperCase(), pct = Number($("#pmPct").value), ev = $("#pmEvent").value, max = $("#pmMax").value ? Number($("#pmMax").value) : null, exp = $("#pmExp").value || null;
    if (API && !/^[A-Z0-9]{3,20}$/.test(code)) return pe("Code : 3 à 20 lettres ou chiffres.", $("#pmCode"));
    if (!API && !/^[A-Z0-9_-]{3,20}$/.test(code)) return pe("Code : 3 à 20 caractères (lettres, chiffres, - ou _).", $("#pmCode"));
    if (!Number.isInteger(pct) || pct < 1 || pct > 90) return pe("La réduction doit être un entier entre 1 et 90 %.", $("#pmPct"));
    if (!ev) return pe("Choisissez un événement.", $("#pmEvent"));
    if (max !== null && (!Number.isInteger(max) || max < 1)) return pe("Utilisations max. invalides.", $("#pmMax"));
    if (API) {
      var body = { code: code, pct: pct }; if (max !== null) body.maxUses = max; if (exp) body.expiresAt = new Date(exp + "T23:59:59").toISOString();
      try { await api("post", "/organizer/events/" + encodeURIComponent(ev) + "/promo-codes", body); } catch (err) { return pe(errMsg(err), $("#pmCode")); }
      this.reset(); toast("Code promo créé."); return reload();
    }
    var all = rd(PK, []);
    if (all.some(function (p) { return p.code === code && p.eventId === ev; })) return pe("Ce code existe déjà pour cet événement.", $("#pmCode"));
    all.push({ code: code, pct: pct, eventId: ev, maxUses: max, uses: 0, expiresAt: exp, organizerId: me.id, createdAt: new Date().toISOString() }); wr(PK, all);
    this.reset(); toast("Code promo créé."); renderPromos();
  });
  $("#promoList").addEventListener("click", async function (e) {
    var b = e.target.closest("[data-promo]"); if (!b) return;
    if (API) { try { await api("del", "/organizer/events/" + encodeURIComponent(b.dataset.ev) + "/promo-codes/" + encodeURIComponent(b.dataset.promo)); toast("Code supprimé."); } catch (err) { toast(errMsg(err)); } return reload(); }
    wr(PK, rd(PK, []).filter(function (p) { return !(p.code === b.dataset.promo && p.eventId === b.dataset.ev && p.organizerId === me.id); })); toast("Code supprimé."); renderPromos();
  });

  /* ---------- Personnalisation des billets ---------- */
  var TD = window.TicketDesign, dz = { evId: null, mode: "ALL", cur: "all", d: {}, dirty: false };
  function dzEvent() { return myEvents().filter(function (e) { return e.id === dz.evId; })[0] || null; }
  function dzDefaults(ev) { return TD.clean(TD.DEFAULT, ev.type || ""); }
  function dzLoad(id) {
    var ev = myEvents().filter(function (e) { return e.id === id; })[0]; dz.evId = ev ? ev.id : null; if (!ev) return;
    var cfg = API ? D.designs[ev.id] : ev.ticketDesign, base = cfg && cfg.all ? TD.clean(cfg.all, ev.type) : dzDefaults(ev);
    dz.mode = cfg && cfg.mode === "PER_TYPE" ? "PER_TYPE" : "ALL"; dz.d = { all: base };
    ev.tickets.forEach(function (t) { dz.d[t.id] = cfg && cfg.byType && cfg.byType[t.id] ? TD.clean(cfg.byType[t.id], ev.type) : JSON.parse(JSON.stringify(base)); });
    dz.cur = dz.mode === "PER_TYPE" && ev.tickets.length ? ev.tickets[0].id : "all"; dz.dirty = false;
  }
  function dzCur() { return dz.d[dz.cur] || dz.d.all; }
  function dzSet(patch) { var d = dz.d[dz.cur]; Object.keys(patch).forEach(function (k) { d[k] = patch[k]; }); dz.d[dz.cur] = TD.clean(d, (dzEvent() || {}).type); dz.dirty = true; dzRender(); }
  function dzRender() {
    var ev = dzEvent(), sel = $("#dzEvent"), evs = myEvents();
    sel.innerHTML = evs.length ? evs.map(function (e) { return '<option value="' + esc(e.id) + '"' + (e.id === dz.evId ? " selected" : "") + ">" + esc(e.title) + "</option>"; }).join("") : '<option value="">Créez d\'abord un événement</option>';
    $all("#dzSwatches,#dzPatterns,#dzTabs").forEach(function (n) { n.innerHTML = ""; });
    var disabled = !ev; $all(".dz-controls input,.dz-controls button,#dzSave,#dzReset,#dzApplySold,#dzModeAll,#dzModePer").forEach(function (n) { n.disabled = disabled; });
    if (!ev) { $("#dzPreview").innerHTML = '<p class="tbl-sub" style="text-align:center">Créez un événement pour personnaliser ses billets.</p>'; $("#dzSoldTxt").textContent = ""; return; }
    var d = dzCur(), per = dz.mode === "PER_TYPE";
    $("#dzModeAll").setAttribute("aria-pressed", String(!per)); $("#dzModePer").setAttribute("aria-pressed", String(per));
    var tabs = $("#dzTabs"); tabs.hidden = !per;
    if (per) tabs.innerHTML = ev.tickets.map(function (t) { return '<button type="button" data-t="' + esc(t.id) + '" aria-pressed="' + (t.id === dz.cur) + '"><i style="background:' + esc((dz.d[t.id] || d).color) + '"></i>' + esc(t.name) + "<span>" + esc(TD.money(t.price)) + "</span></button>"; }).join("");
    $("#dzSwatches").innerHTML = TD.PALETTE.map(function (p) { return '<button type="button" data-c="' + p[1] + '" aria-label="' + esc(p[0]) + '" aria-pressed="' + (p[1] === d.color) + '" style="background:' + p[1] + '"></button>'; }).join("");
    $("#dzColor").value = d.color;
    var ICON = { vagues: '<path d="M2 8c6-6 10 6 18 0s12-6 18 0M2 18c6-6 10 6 18 0s12-6 18 0"/>', cercles: '<circle cx="14" cy="12" r="9"/><circle cx="26" cy="12" r="5"/>', rayures: '<path d="M8 22L18 2M18 22L28 2M28 22L38 2"/>', aucun: '<circle cx="20" cy="12" r="8"/><path d="M14 18l12-12"/>' };
    var NAMES = { vagues: "Vagues", cercles: "Cercles", rayures: "Rayures", aucun: "Aucun" };
    $("#dzPatterns").innerHTML = TD.PATTERNS.map(function (k) { return '<button type="button" data-p="' + k + '" aria-pressed="' + (k === d.pattern) + '"><svg viewBox="0 0 40 24" width="40" height="24" fill="none" stroke="#2457d6" stroke-width="2" stroke-linecap="round" aria-hidden="true">' + ICON[k] + "</svg>" + NAMES[k] + "</button>"; }).join("");
    if (document.activeElement !== $("#dzLabel")) $("#dzLabel").value = d.label;
    $("#dzPrice").checked = d.showPrice; $("#dzImgClear").hidden = !d.image; $("#dzImgName").textContent = d.image ? "Image ajoutée" : "";
    $("#dzPhoto").hidden = !d.image;
    $all("#dzTint button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === d.imageTint)); });
    var sm = dz.pendingStub ? "image2" : d.stubMode;
    $all("#dzStub button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === sm)); });
    $("#dzStubImgRow").hidden = sm !== "image2"; $("#dzStubImgClear").hidden = !d.stubImage;
    var tt = per ? ev.tickets.filter(function (t) { return t.id === dz.cur; })[0] : ev.tickets[0];
    $("#dzPrevTitle").textContent = per && tt ? "Aperçu · billet " + tt.name : "Aperçu";
    $("#dzPreview").innerHTML = TD.html({ design: d, event: { title: ev.title, dateISO: ev.dateISO, time: ev.time, place: ev.place, organizer: (ev.organizer && ev.organizer.name) || "", type: ev.type },
      ticket: { typeName: tt ? tt.name : "Billet", participant: "Nom du participant", number: "KEV-AAAAMMJJ-0001", price: tt ? tt.price : 0 } });
    var sold = API ? ev.sold : shared().tickets.filter(function (t) { return t.eventId === ev.id && t.status !== "REFUNDED"; }).length;
    $("#dzSoldTxt").textContent = sold ? sold + " billet" + (sold > 1 ? "s" : "") + " déjà vendu" + (sold > 1 ? "s" : "") + "." : "Aucun billet vendu pour le moment.";
    $("#dzApplySold").disabled = !sold; if (API) $("#dzApplySold").style.display = "none";   // pas de route « appliquer aux billets vendus » dans l'API
  }
  function dzConfig(ev) {
    var cfg = { mode: dz.mode, all: dz.d.all, byType: {} }, arch = Object.assign({}, ev.designArchive || {});
    ev.tickets.forEach(function (t) { var d = dz.mode === "PER_TYPE" ? dz.d[t.id] : dz.d.all; cfg.byType[t.id] = d; arch[TD.idOf(TD.clean(d, ev.type))] = TD.clean(d, ev.type); });
    arch[TD.idOf(TD.clean(dz.d.all, ev.type))] = TD.clean(dz.d.all, ev.type);
    return { cfg: cfg, arch: arch };
  }
  async function dzSaveApi(quiet) {
    var ev = dzEvent(); if (!ev) return false;
    var cfg = { mode: dz.mode, all: dz.d.all };
    if (dz.mode === "PER_TYPE") { cfg.byType = {}; ev.tickets.forEach(function (t) { cfg.byType[t.id] = dz.d[t.id]; }); }
    try {
      await api("put", "/organizer/events/" + encodeURIComponent(ev.id) + "/design", cfg);
      D.designs[ev.id] = await api("get", "/organizer/events/" + encodeURIComponent(ev.id) + "/design");
    } catch (err) { toast(errMsg(err)); return false; }
    dzLoad(ev.id); dz.dirty = false; dzRender(); if (!quiet) toast("Design des billets enregistré."); return true;
  }
  function dzSave(quiet) {
    if (API) return dzSaveApi(quiet);
    var ev = dzEvent(); if (!ev) return false;
    var r = dzConfig(ev), all = rd(EK, []), i = all.findIndex(function (e) { return e.id === ev.id; }); if (i < 0) return false;
    all[i].ticketDesign = r.cfg; all[i].designArchive = r.arch; all[i].updatedAt = new Date().toISOString();
    if (!wr(EK, all)) { toast("Enregistrement impossible : stockage du navigateur plein (image trop lourde ?)."); return false; }
    dz.dirty = false; if (!quiet) toast("Design des billets enregistré."); return true;
  }
  $("#dzEvent").addEventListener("change", function () { if (dz.dirty && !confirm("Abandonner les modifications non enregistrées ?")) { this.value = dz.evId; return; } dzLoad(this.value); dzRender(); });
  $("#dzModeAll").addEventListener("click", function () { dz.mode = "ALL"; dz.cur = "all"; dz.dirty = true; dzRender(); });
  $("#dzModePer").addEventListener("click", function () { var ev = dzEvent(); if (!ev) return; dz.mode = "PER_TYPE"; dz.cur = ev.tickets[0].id; dz.dirty = true; dzRender(); });
  $("#dzTabs").addEventListener("click", function (e) { var b = e.target.closest("[data-t]"); if (b) { dz.cur = b.dataset.t; dzRender(); } });
  $("#dzSwatches").addEventListener("click", function (e) { var b = e.target.closest("[data-c]"); if (b) { $("#dzColorHint").hidden = true; dzSet({ color: b.dataset.c }); } });
  $("#dzPatterns").addEventListener("click", function (e) { var b = e.target.closest("[data-p]"); if (b) dzSet({ pattern: b.dataset.p }); });
  $("#dzColor").addEventListener("input", function () { var v = this.value, fixed = TD.readable(v); $("#dzColorHint").hidden = fixed === v; dzSet({ color: v }); });
  $("#dzLabel").addEventListener("input", function () { dzSet({ label: this.value }); });
  $("#dzPrice").addEventListener("change", function () { dzSet({ showPrice: this.checked }); });
    function dzPickImage(inp, maxW, q, cb) {
    var f = inp.files && inp.files[0]; if (!f) return;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { toast("Image : formats acceptés JPEG, PNG ou WebP."); inp.value = ""; return; }
    var rdr = new FileReader();
    rdr.onload = function () {
      var img = new Image();
      img.onload = function () {
        var k = Math.min(1, maxW / img.width), c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); cb(c.toDataURL("image/jpeg", q)); inp.value = "";
      };
      img.onerror = function () { toast("Image illisible."); }; img.src = rdr.result;
    };
    rdr.readAsDataURL(f);
  }
  // Nouvelle photo : par défaut la photo seule, sans couleur ni motif, et le talon QR reprend la photo
  $("#dzImg").addEventListener("change", function () { dz.pendingStub = false; dzPickImage(this, 800, 0.62, function (u) { dzSet({ image: u, imageTint: "none", stubMode: "photo", pattern: "aucun" }); }); });
  $("#dzImgClear").addEventListener("click", function () { dz.pendingStub = false; dzSet({ image: null, imageTint: "none", stubMode: "color" }); });
  $("#dzTint").addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (b) dzSet({ imageTint: b.dataset.v }); });
  $("#dzStub").addEventListener("click", function (e) {
    var b = e.target.closest("[data-v]"); if (!b) return;
    if (b.dataset.v === "image2" && !dzCur().stubImage) { dz.pendingStub = true; dzRender(); return; }
    dz.pendingStub = false; dzSet({ stubMode: b.dataset.v });
  });
  $("#dzStubImg").addEventListener("change", function () { dzPickImage(this, 500, 0.6, function (u) { dz.pendingStub = false; dzSet({ stubImage: u, stubMode: "image2" }); }); });
  $("#dzStubImgClear").addEventListener("click", function () { dz.pendingStub = false; dzSet({ stubImage: null, stubMode: dzCur().image ? "photo" : "color" }); });
  $("#dzSave").addEventListener("click", function () { dzSave(false); });
  $("#dzReset").addEventListener("click", function () {
    var ev = dzEvent(); if (!ev || !confirm("Rétablir le design KiffEvent par défaut pour cet événement ?\nLes billets déjà vendus ne changent pas.")) return;
    dz.mode = "ALL"; dz.d = { all: dzDefaults(ev) }; ev.tickets.forEach(function (t) { dz.d[t.id] = JSON.parse(JSON.stringify(dz.d.all)); }); dz.cur = "all"; dz.dirty = true; Promise.resolve(dzSave(true)).then(function () { toast("Design par défaut rétabli."); dzRender(); });
  });
  $("#dzApplySold").addEventListener("click", function () {
    var ev = dzEvent(); if (!ev) return;
    var n = shared().tickets.filter(function (t) { return t.eventId === ev.id && t.status !== "REFUNDED"; }).length;
    if (!confirm("Appliquer ce design aux " + n + " billet(s) déjà vendu(s) ?\nLes participants verront le nouveau design dans « Mes billets ».")) return;
    if (!dzSave(true)) return;
    var fresh = myEvents().filter(function (e) { return e.id === ev.id; })[0], sh = shared(), cnt = 0;
    sh.tickets.forEach(function (t) { if (t.eventId === ev.id && t.status !== "REFUNDED") { t.designId = TD.idOf(TD.pick(fresh, TD.typeIdByName(fresh, t.ticketType))); cnt++; } });
    wr(SK, sh); toast("Design appliqué à " + cnt + " billet(s).");
  });
  document.addEventListener("click", function (e) {      // « Personnaliser les billets » depuis la page Événements : pré-sélectionne l'événement
    if (e.target.closest("#goDesign")) { if (!dz.evId || !dzEvent()) { var f = myEvents()[0]; if (f) dzLoad(f.id); } dzRender(); }
  });
  function renderDesign() { if (!dz.evId || !dzEvent()) { var f = myEvents()[0]; if (f) dzLoad(f.id); else dz.evId = null; } if (!dz.dirty) dzRender(); }

  /* ---------- Profil, mot de passe, double authentification (mode API uniquement) ---------- */
  function setupProfile() {
    var chipEl = $(".user-chip"); if (!chipEl) return;
    chipEl.style.cursor = "pointer"; chipEl.setAttribute("role", "button"); chipEl.tabIndex = 0; chipEl.title = me.email + " — Mon profil";
    function err(id, msg) { var b = $(id); b.hidden = !msg; b.textContent = msg || ""; }
    function drawQr(canvas, text) {
      var q = qrcode(0, "M"); q.addData(String(text)); q.make();
      var n = q.getModuleCount(), m = 2, tot = n + m * 2, cell = Math.max(2, Math.floor(200 / tot)), ctx = canvas.getContext("2d");
      canvas.width = canvas.height = cell * tot; ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.fillStyle = "#0F172A";
      for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (q.isDark(r, c)) ctx.fillRect((c + m) * cell, (r + m) * cell, cell, cell);
    }
    function mfaView(v) {
      $("#mfaStartForm").hidden = v !== "off"; $("#mfaSetup").hidden = v !== "setup"; $("#mfaCodes").hidden = v !== "codes"; $("#mfaOffForm").hidden = v !== "on";
      $("#mfaStatus").textContent = v === "on" ? "La double authentification est active : un code de votre application sera demandé à chaque connexion." : v === "off" ? "Protégez votre compte : un code de votre application sera demandé en plus du mot de passe." : "";
    }
    function open() {
      ["#pfError", "#pwError", "#mfaError", "#delError"].forEach(function (i) { err(i, ""); });
      $("#pfEmail").textContent = me.email; $("#pfName").value = me.name; $("#pfPhone").value = me.phone || "";
      ["#pwCur", "#pwNew", "#mfaPw", "#mfaCode", "#mfaOffPw", "#mfaOffCode", "#delPw"].forEach(function (i) { $(i).value = ""; });
      mfaView(me.mfaEnabled ? "on" : "off"); O.openModal("#profileModal");
    }
    chipEl.addEventListener("click", open); chipEl.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
    $("#pfForm").addEventListener("submit", async function (e) {
      e.preventDefault(); err("#pfError", "");
      var name = $("#pfName").value.trim(), ph = $("#pfPhone").value.trim();
      if (!A.Validate.name(name)) return err("#pfError", A.MSG.name);
      if (ph && !A.Validate.phone(ph)) return err("#pfError", A.MSG.phone);
      try { await A.updateProfile({ name: name, phone: ph }); me = A.session(); $("#orgName").textContent = me.name; $("#orgAvatar").textContent = initials(me.name); toast("Profil enregistré."); }
      catch (x) { err("#pfError", errMsg(x)); }
    });
    $("#pwForm").addEventListener("submit", async function (e) {
      e.preventDefault(); err("#pwError", "");
      var cur = $("#pwCur").value, nw = $("#pwNew").value;
      if (!cur) return err("#pwError", "Saisissez votre mot de passe actuel.");
      if (!A.Validate.password(nw)) return err("#pwError", A.MSG.password);
      try { await api("post", "/me/password", { current: cur, next: nw }); $("#pwCur").value = $("#pwNew").value = ""; toast("Mot de passe modifié. Vos autres appareils sont déconnectés."); }
      catch (x) { err("#pwError", errMsg(x)); }
    });
    $("#mfaStartForm").addEventListener("submit", async function (e) {
      e.preventDefault(); err("#mfaError", "");
      try {
        var pw = $("#mfaPw").value, r = await api("post", "/me/mfa/setup", pw ? { password: pw } : {});
        $("#mfaPw").value = ""; $("#mfaSecret").textContent = r.secret; drawQr($("#mfaQr"), r.otpauthUrl); mfaView("setup"); $("#mfaCode").focus();
      } catch (x) { err("#mfaError", errMsg(x)); }
    });
    $("#mfaEnableForm").addEventListener("submit", async function (e) {
      e.preventDefault(); err("#mfaError", "");
      var c = $("#mfaCode").value.replace(/\s/g, ""); if (!/^\d{6}$/.test(c)) return err("#mfaError", "Le code comporte 6 chiffres.");
      try {
        var r = await api("post", "/me/mfa/enable", { code: c }); $("#mfaCode").value = ""; $("#mfaSecret").textContent = ""; $("#mfaQr").getContext("2d").clearRect(0, 0, 400, 400);
        $("#mfaCodeList").textContent = r.recoveryCodes.join("   "); me.mfaEnabled = true; mfaView("codes");
      } catch (x) { err("#mfaError", errMsg(x)); }
    });
    $("#mfaCopyCodes").addEventListener("click", function () { copyText($("#mfaCodeList").textContent.split(/\s+/).join("\n"), "Codes copiés."); });
    $("#mfaCodesDone").addEventListener("click", function () { $("#mfaCodeList").textContent = ""; mfaView("on"); });   // les codes disparaissent de l'écran
    $("#mfaOffForm").addEventListener("submit", async function (e) {
      e.preventDefault(); err("#mfaError", "");
      var c = $("#mfaOffCode").value.replace(/\s/g, ""), pw = $("#mfaOffPw").value; if (!/^\d{6}$/.test(c)) return err("#mfaError", "Le code comporte 6 chiffres.");
      try { await api("post", "/me/mfa/disable", pw ? { password: pw, code: c } : { code: c }); me.mfaEnabled = false; $("#mfaOffPw").value = $("#mfaOffCode").value = ""; mfaView("off"); toast("Double authentification désactivée."); }
      catch (x) { err("#mfaError", errMsg(x)); }
    });
    $("#delForm").addEventListener("submit", async function (e) {
      e.preventDefault(); err("#delError", "");
      if (!confirm("Supprimer définitivement votre compte ? Cette action est irréversible.")) return;
      try { await api("del", "/me", { password: $("#delPw").value }); await A.logout(); location.href = "connexion.html"; }
      catch (x) { err("#delError", errMsg(x)); }
    });
  }
  if (API) setupProfile();

  function refreshAll() { var c = compute(); renderDesign(); renderPromos(); renderEvents(); renderStaff(); renderEvLinks(); renderPayments(c); renderDashboard(c); renderNotifs(c); if ($("#paymentsAnalyses").style.display !== "none") window.__orgAnalyses(); }
  if (API) {
    await reload();
    document.addEventListener("visibilitychange", function () { if (!document.hidden) reload(); });
  } else {
    refreshAll();
    window.addEventListener("storage", refreshAll);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) refreshAll(); });
  }
})();
