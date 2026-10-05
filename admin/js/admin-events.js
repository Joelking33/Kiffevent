/**
 * KIFFEVENT ADMIN — admin-events.js (données réelles uniquement)
 * Phase front : un seul événement de référence (celui que le Staff contrôle).
 */
function evStatusBadge(status) { const map = { "Publié": "green", "Brouillon": "amber", "Programmé": "purple", "Terminé": "gray", "Archivé": "gray" }; return '<span class="badge badge-' + (map[status] || "gray") + '">' + escapeHTML(status) + "</span>"; }
const EV_CATS = ["Musique", "Culture & Arts", "Sport", "Conférence", "Gastronomie", "Solidarité", "Tourisme", "Autres"];
let evModal = null;

function eventList() { const s = loadAdminState(); return s.currentEvent ? [s.currentEvent] : []; }

function renderStats() {
  const s = loadAdminState(); const t = computeTotals(s);
  setText("events-total", s.currentEvent ? 1 : 0);
  setText("events-active", s.currentEvent && s.currentEvent.status === "Publié" ? 1 : 0);
  setText("events-participants", formatNumber(t.ticketsSold));
  setText("events-revenue", formatFCFA(t.revenue));
}

function renderEventsTable() {
  const q = document.getElementById("event-search").value.toLowerCase();
  const cat = document.getElementById("category-filter").value;
  const st = document.getElementById("event-status-filter").value;
  const all = eventList();
  const list = all.filter(e => (!q || e.title.toLowerCase().includes(q)) && (cat === "all" || e.category === cat) && (st === "all" || e.status === st));
  const body = document.getElementById("events-table-body");
  body.innerHTML = list.length ? list.map(e => '<tr><td></td><td><div class="cell-user"><div class="ev-thumb-lg" style="background-image:linear-gradient(135deg,#1D4ED8,#60A5FA)"></div><div><div class="ev-name-cell">' + escapeHTML(e.title) + '</div></div></div></td><td><span class="badge badge-blue">' + escapeHTML(e.category || "—") + "</span></td><td>" + escapeHTML(e.organizer || "—") + "</td><td>" + escapeHTML(e.date || "—") + "</td><td>" + escapeHTML(e.location || "—") + "</td><td>" + evStatusBadge(e.status) + '</td><td class="row-actions"><button class="icon-action" id="edit-event" title="Modifier">' + icon("pencil") + "</button></td></tr>").join("")
    : '<tr><td colspan="8" class="empty-cell">' + (all.length ? emptyStateHTML("search", "Aucun résultat", "Aucun événement ne correspond à ce filtre.") : emptyStateHTML("calendar", "Pas d'événement", "Aucun événement défini. Utilisez « Définir l'événement actif ».")) + "</td></tr>";
  document.getElementById("pagination-info").textContent = list.length + " événement" + (list.length > 1 ? "s" : "");
  document.getElementById("pagination-pages").innerHTML = "";
  const eb = document.getElementById("edit-event"); if (eb) eb.addEventListener("click", openForm);
}

function renderCategories() {
  const sel = document.getElementById("category-filter");
  if (sel.options.length <= 1) EV_CATS.forEach(c => { const o = document.createElement("option"); o.value = c; o.textContent = c; sel.appendChild(o); });
  const el = document.getElementById("categories-list"); const e = eventList()[0];
  el.innerHTML = e ? '<div class="cat-row"><div class="cat-dot" style="background:#2E6BF0">' + icon("tag") + '</div><div class="cat-name">' + escapeHTML(e.category || "—") + '</div><div class="cat-count">1</div></div>' : emptyStateHTML("tag", "Aucune catégorie utilisée", "");
}

function renderSide() {
  const el = document.getElementById("recent-events-side"); const e = eventList()[0];
  el.innerHTML = e ? '<div class="side-event-row"><div class="thumb" style="background-image:linear-gradient(135deg,#1D4ED8,#60A5FA)"></div><div><div class="se-name">' + escapeHTML(e.title) + '</div><div class="se-sub">' + escapeHTML(e.date || "—") + " · " + escapeHTML(e.status) + "</div></div></div>" : emptyStateHTML("calendar", "Pas d'événement", "");
}

function openForm() {
  const e = loadAdminState().currentEvent || {};
  document.getElementById("e-title").value = e.title || "";
  document.getElementById("e-category").value = e.category || EV_CATS[0];
  document.getElementById("e-location").value = e.location || "";
  document.getElementById("e-date").value = e.date || "";
  document.getElementById("e-organizer").value = e.organizer || "";
  evModal.open();
}
function refresh() { renderStats(); renderEventsTable(); renderCategories(); renderSide(); }

document.addEventListener("DOMContentLoaded", () => {
  refresh();
  document.getElementById("e-category").innerHTML = EV_CATS.map(c => "<option>" + c + "</option>").join("");
  evModal = bindModal(document.getElementById("open-set-event"), "set-event-modal", "close-set-event");
  document.getElementById("open-set-event").addEventListener("click", openForm);
  ["event-search", "category-filter", "event-status-filter"].forEach(id => { const el = document.getElementById(id); el.addEventListener("input", renderEventsTable); el.addEventListener("change", renderEventsTable); });
  document.getElementById("set-event-form").addEventListener("submit", ev => {
    ev.preventDefault();
    const title = document.getElementById("e-title").value.trim(); if (!title) return;
    setCurrentEvent({ title, category: document.getElementById("e-category").value, location: document.getElementById("e-location").value.trim(), date: document.getElementById("e-date").value.trim(), organizer: document.getElementById("e-organizer").value.trim() });
    evModal.close(); showToast("Événement enregistré", "success"); refresh();
  });
});
