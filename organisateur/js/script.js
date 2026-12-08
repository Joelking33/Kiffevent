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
(function () {
  "use strict";
  var A = window.SpaceAuth, O = window.__org;
  if (!A || !O) return;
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

  /* ---------- Identité ---------- */
  $("#orgAvatar").textContent = initials(me.name);
  $("#orgName").textContent = me.name;
  $("#orgRole").textContent = me.company || "Organisateur";
  $("#logoutBtn").addEventListener("click", function () { A.logout(); location.href = "connexion.html"; });
  var chip = $(".user-chip"); if (chip) chip.title = me.email;

  /* ---------- Accès aux données ---------- */
  function myEvents() { return rd(EK, []).filter(function (e) { return e.organizerId === me.id; }); }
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
  function isEnded(ev) { return Date.now() > startMs(ev) + 8 * 3600e3; }
  function totalPlaces(ev) { return ev.tickets.reduce(function (n, t) { return n + (t.remaining || 0); }, 0); }

  // Ventes d'un ensemble d'événements
  function compute() {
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
    if (ev.status === "DRAFT") return { key: "brouillon", text: "Brouillon", pill: "pill-gray" };
    if (ev.reviewStatus === "REJECTED") return { key: "brouillon", text: "Refusé", pill: "pill-red" };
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

  $("#eventsTableBody").addEventListener("click", function (e) {
    var b = e.target.closest("[data-act]"); if (!b) return;
    var ev = myEvents().find(function (x) { return x.id === b.dataset.id; }); if (!ev) return;
    var act = b.dataset.act, p = compute().per[ev.id];
    if (act === "edit") return openEventForm(ev);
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
        $("#eventImagePreview").innerHTML = '<img src="' + imageData + '" alt="Aperçu">';
      };
      img.src = rdr.result;
    };
    rdr.readAsDataURL(f);
  });

  var submitMode = "DRAFT";
  $all("#createEventForm button[type=submit]").forEach(function (b) { b.addEventListener("click", function () { submitMode = b.dataset.mode; }); });
  form.addEventListener("submit", function (e) {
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
      if (names[name.toLowerCase()]) return fe("Deux catégories portent le même nom : « " + name + " ».", nm);
      names[name.toLowerCase()] = 1;
      if (pr.value === "" || !Number.isInteger(price) || price < 0) return fe("Prix invalide pour « " + name + " » (entier en FCFA, 0 = gratuit).", pr);
      if (!Number.isInteger(places) || places < 1) return fe("Nombre de places invalide pour « " + name + " ».", pl);
      var sold = per.byType[name] || 0;
      if (places < sold) return fe("« " + name + " » : " + sold + " billet(s) déjà vendu(s), vous ne pouvez pas descendre sous ce nombre.", pl);
      var id = r.dataset.tid || slug(name) || ("cat" + i);
      tickets.push({ id: id, name: name, price: price, desc: "", color: COLORS[i % COLORS.length], remaining: places });
    }
    if (editing) {
      var sold2 = per.byType, kept = {}; tickets.forEach(function (t) { kept[t.name] = 1; });
      for (var k in sold2) if (sold2[k] && !kept[k]) return fe("La catégorie « " + k + " » a des billets vendus : elle ne peut pas être supprimée.");
    }
    if (editing && submitMode === "DRAFT" && per.sold > 0) return fe("Des billets sont déjà vendus : l'événement ne peut pas repasser en brouillon.");
    var now = new Date().toISOString(), base = editing || {};
    var ev = Object.assign({}, base, {
      id: base.id || (slug(title) + "-" + Math.random().toString(36).slice(2, 6)), organizerId: me.id, organizerEmail: me.email,
      title: title, type: type, cat: CAT_MAP[type] || "Autres", description: $("#evDesc").value.split(/\n{2,}/).map(function (x) { return x.trim(); }).filter(Boolean),
      dateISO: date, time: timeLbl, place: place, city: $("#evCity").value.trim(), contactEmail: email, contactPhone: A.Validate.phoneClean(phone),
      image: imageData || PLACEHOLDER, tickets: tickets,
      organizer: { name: me.company || me.name, initials: initials(me.company || me.name), verified: false, eventsCount: 0, about: "" },
      createdAt: base.createdAt || now, updatedAt: now
    });
    if (submitMode === "PUBLISH") { ev.status = "PUBLISHED"; ev.reviewStatus = base.reviewStatus === "APPROVED" ? "APPROVED" : "PENDING"; ev.rejectReason = ""; }
    else { ev.status = "DRAFT"; ev.reviewStatus = "NONE"; }
    try { saveEvent(ev); } catch (err) { return fe(err.message); }
    O.closeModal($("#createEventForm button[data-close-modal]")); editing = null;
    toast(submitMode === "PUBLISH" ? (ev.reviewStatus === "APPROVED" ? "Modifications enregistrées." : "Événement soumis à l'administration pour validation.") : "Brouillon enregistré.");
    refreshAll();
  });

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
    $("#stEmail").readOnly = !!m; $("#stPass").placeholder = m ? "Laisser vide pour ne pas changer" : "8 caractères, lettre + chiffre";
    if (m) { $("#stName").value = m.name; $("#stPhone").value = m.phone; $("#stEmail").value = m.email; $("#stRole").value = m.staffRole || "Contrôle des billets"; }
    staffEventsBox(m ? m.assignedEventIds : []);
    O.openModal("#addStaffModal");
  }
  $("#openAddStaff").addEventListener("click", function () { openStaffForm(null); });

  staffForm.addEventListener("submit", async function (e) {
    e.preventDefault(); se("");
    var f = { name: $("#stName").value, phone: $("#stPhone").value, email: $("#stEmail").value, password: $("#stPass").value };
    var ids = $all("#stEvents input:checked").map(function (i) { return i.value; }), role = $("#stRole").value;
    if (!A.Validate.name(f.name)) return se(A.MSG.name, $("#stName"));
    if (!A.Validate.phone(f.phone)) return se(A.MSG.phone, $("#stPhone"));
    if (!A.Validate.email(f.email)) return se(A.MSG.email, $("#stEmail"));
    var btn = staffForm.querySelector("button[type=submit]"); btn.disabled = true;
    try {
      if (editingStaff) {
        A.updateStaff(editingStaff.id, { name: f.name.trim().replace(/\s+/g, " "), phone: A.Validate.phoneClean(f.phone), staffRole: role, assignedEventIds: ids });
        if (f.password) await A.resetStaffPassword(editingStaff.id, f.password);
        toast("Membre mis à jour.");
      } else {
        if (!A.Validate.password(f.password)) throw Object.assign(new Error(A.MSG.password), { field: "#stPass" });
        var acc = await A.createStaff({ name: f.name, phone: f.phone, email: f.email, password: f.password, assignedEventIds: ids });
        A.updateStaff(acc.id, { staffRole: role });
        toast("Membre ajouté. Transmettez-lui son e-mail et son mot de passe provisoire.");
      }
      O.closeModal(staffForm.querySelector("[data-close-modal]")); refreshAll();
    } catch (err) { se(err.message, err.field ? $(err.field) : null); }
    btn.disabled = false;
  });

  function rawStaff() { return rd("kiffevent:accounts", []).filter(function (a) { return a.role === "STAFF" && a.organizerId === me.id; }); }
  function renderStaff() {
    var list = rawStaff(), evs = {}; myEvents().forEach(function (e) { evs[e.id] = e.title; });
    var pg = $('.page[data-page="staff"]'), vals = $all(".stat-value", pg), labels = $all(".stat-label", pg);
    var act = list.filter(function (s) { return (s.status || "ACTIVE") === "ACTIVE"; }).length, noEv = list.filter(function (s) { return !(s.assignedEventIds || []).some(function (id) { return evs[id]; }); }).length;
    labels[2].textContent = "Sans événement affecté";
    vals[0].textContent = list.length; vals[1].textContent = act; vals[2].textContent = noEv; vals[3].textContent = list.length - act;
    $all(".stat-delta", pg).forEach(function (d) { d.style.display = "none"; });
    var body = $("tbody", pg), empty = $(".table-empty", pg);
    body.innerHTML = list.map(function (s) {
      var on = (s.status || "ACTIVE") === "ACTIVE", names = (s.assignedEventIds || []).map(function (id) { return evs[id]; }).filter(Boolean);
      return '<tr><td><strong>' + esc(s.name) + '</strong><div class="tbl-sub">' + esc(s.email) + ' · ' + esc(s.phone) + '</div></td><td>' + esc(s.staffRole || "Contrôle des billets") + '</td>' +
        '<td>' + (names.length ? names.map(esc).join(", ") : '<span class="tbl-sub">Aucun</span>') + '</td>' +
        '<td><span class="pill ' + (on ? "pill-green" : "pill-gray") + '">' + (on ? "Actif" : "Désactivé") + '</span></td>' +
        '<td><div class="row-actions"><button class="icon-btn" data-sact="edit" data-id="' + esc(s.id) + '">Modifier</button>' +
        '<button class="icon-btn' + (on ? " danger" : "") + '" data-sact="toggle" data-id="' + esc(s.id) + '">' + (on ? "Désactiver" : "Réactiver") + '</button></div></td></tr>';
    }).join("");
    empty.style.display = list.length ? "none" : "block";
  }
  $('.page[data-page="staff"] tbody').addEventListener("click", function (e) {
    var b = e.target.closest("[data-sact]"); if (!b) return;
    var s = rawStaff().find(function (x) { return x.id === b.dataset.id; }); if (!s) return;
    if (b.dataset.sact === "edit") return openStaffForm({ id: s.id, name: s.name, phone: s.phone, email: s.email, staffRole: s.staffRole, assignedEventIds: s.assignedEventIds || [] });
    var on = (s.status || "ACTIVE") === "ACTIVE";
    if (on && !confirm("Désactiver " + s.name + " ? Il ne pourra plus se connecter à l'espace Staff.")) return;
    A.updateStaff(s.id, { status: on ? "DISABLED" : "ACTIVE" }); toast(on ? "Membre désactivé." : "Membre réactivé."); renderStaff();
  });

  /* ---------- Paiements ---------- */
  var txRows = [];
  function renderPayments(c) {
    var pg = $('.page[data-page="payments"]'), vals = $all(".stat-value", pg);
    vals[0].textContent = fcfa(c.revenue); vals[1].textContent = fcfa(c.revenue * COMMISSION); vals[2].textContent = c.sold; vals[3].textContent = fcfa(c.refunds);
    $all(".stat-delta", pg).forEach(function (d, i) { if (i === 1) d.textContent = "(" + Math.round(COMMISSION * 100) + " %)"; else d.style.display = "none"; });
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
  $("#exportBtn").addEventListener("click", function () {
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
    var month = c.events.filter(function (e) { var d = new Date(e.createdAt || 0), n = new Date(); return d.getMonth() === n.getMonth() && d.getFullYear() === n.getFullYear(); }).length;
    vals[0].textContent = c.events.length; deltas[0].textContent = "+" + month + " ce mois";
    vals[1].textContent = Math.max(0, total - c.sold); deltas[1].textContent = "sur " + total;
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
    var list = rd(PK, []).filter(function (p) { return p.organizerId === me.id; });
    $("#promoList").innerHTML = list.length ? '<div class="table-scroll"><table><thead><tr><th>Code</th><th>Réduction</th><th>Événement</th><th>Utilisations</th><th>Expire</th><th></th></tr></thead><tbody>' + list.map(function (p) {
      return '<tr><td><strong>' + esc(p.code) + '</strong></td><td>' + p.pct + ' %</td><td>' + esc(ids[p.eventId] || "(supprimé)") + '</td><td>' + (p.uses || 0) + (p.maxUses ? " / " + p.maxUses : "") + '</td><td>' + (p.expiresAt ? fmtDate(p.expiresAt) : "—") + '</td><td><button class="icon-btn danger" data-promo="' + esc(p.code) + '" data-ev="' + esc(p.eventId) + '">Supprimer</button></td></tr>';
    }).join("") + '</tbody></table></div>' : '<div class="table-empty" style="text-align:center;padding:20px;color:var(--text-muted)">Aucun code promo pour le moment</div>';
  }
  function pe(msg, input) { var b = $("#promoError"); b.hidden = !msg; b.textContent = msg || ""; if (input) input.focus(); }
  $("#promoForm").addEventListener("submit", function (e) {
    e.preventDefault(); pe("");
    var code = $("#pmCode").value.trim().toUpperCase(), pct = Number($("#pmPct").value), ev = $("#pmEvent").value, max = $("#pmMax").value ? Number($("#pmMax").value) : null, exp = $("#pmExp").value || null;
    if (!/^[A-Z0-9_-]{3,20}$/.test(code)) return pe("Code : 3 à 20 caractères (lettres, chiffres, - ou _).", $("#pmCode"));
    if (!Number.isInteger(pct) || pct < 1 || pct > 90) return pe("La réduction doit être un entier entre 1 et 90 %.", $("#pmPct"));
    if (!ev) return pe("Choisissez un événement.", $("#pmEvent"));
    if (max !== null && (!Number.isInteger(max) || max < 1)) return pe("Utilisations max. invalides.", $("#pmMax"));
    var all = rd(PK, []);
    if (all.some(function (p) { return p.code === code && p.eventId === ev; })) return pe("Ce code existe déjà pour cet événement.", $("#pmCode"));
    all.push({ code: code, pct: pct, eventId: ev, maxUses: max, uses: 0, expiresAt: exp, organizerId: me.id, createdAt: new Date().toISOString() }); wr(PK, all);
    this.reset(); toast("Code promo créé."); renderPromos();
  });
  $("#promoList").addEventListener("click", function (e) {
    var b = e.target.closest("[data-promo]"); if (!b) return;
    wr(PK, rd(PK, []).filter(function (p) { return !(p.code === b.dataset.promo && p.eventId === b.dataset.ev && p.organizerId === me.id); })); toast("Code supprimé."); renderPromos();
  });

  function refreshAll() { var c = compute(); renderPromos(); renderEvents(); renderStaff(); renderPayments(c); renderDashboard(c); renderNotifs(c); if ($("#paymentsAnalyses").style.display !== "none") window.__orgAnalyses(); }
  refreshAll();
  window.addEventListener("storage", refreshAll);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) refreshAll(); });
})();
