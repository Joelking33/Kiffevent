/**
 * KIFFEVENT ADMIN — admin-tickets.js (données réelles uniquement)
 */
const TK_PAGE = 8;
let tkPage = 1, tkRange = 30, addTkModal = null, qrModal = null;

/* Mode API : le serveur ne fournit à l'administration ni la liste des billets ni celle des paiements.
   Branchés : agrégats (GET /admin/finance) et demandes de remboursement (GET /admin/refunds, tous statuts). Le reste est indiqué « indisponible ». */
let apiTk = { fin: null, rows: [] };
const RF_LABEL = { PENDING: "En attente", APPROVED: "Remboursé", REJECTED: "Refusé" };
async function loadApiTickets() {
  try {
    const [f, r] = await Promise.all([KiffAPI.get("/admin/finance"), KiffAPI.get("/admin/refunds")]);
    apiTk = { fin: f, rows: r.refunds.map(x => ({ number: (x.ticket && x.ticket.number) || "—", participantName: (x.user && (x.user.name || x.user.email)) || "—", eventTitle: (x.ticket && x.ticket.event && x.ticket.event.title) || "—", ticketType: "—", price: (x.ticket && x.ticket.price) || 0, method: "—", status: x.status, apiLabel: RF_LABEL[x.status] || x.status, date: fmtDateIso(x.createdAt), time: fmtTimeIso(x.createdAt), iso: x.createdAt })) };
  } catch (e) { showToast(apiErrorText(e), "error"); }
}
const NA_TK = (ic, title) => emptyStateHTML(ic, title + " indisponible", "Le serveur ne fournit pas encore ce détail à l'administration.");
function allTickets() { return isApiMode() ? apiTk.rows : loadAdminState().tickets; }
function ticketStatusLabel(t) { if (t.apiLabel) return t.apiLabel; return t.status === "REFUNDED" ? "Remboursé" : (t.price > 0 ? "Payé" : "Gratuit"); }
function orderBadge(label) { const m = { "Payé": "green", "Gratuit": "blue", "Remboursé": "red", "En attente": "amber", "Refusé": "gray" }; return '<span class="badge badge-' + (m[label] || "gray") + '">' + label + "</span>"; }

function filteredTickets() {
  const q = document.getElementById("order-search").value.toLowerCase();
  const st = document.getElementById("order-status-filter").value;
  return allTickets().filter(t => {
    const lbl = ticketStatusLabel(t);
    return (!q || t.number.toLowerCase().includes(q) || t.participantName.toLowerCase().includes(q) || t.eventTitle.toLowerCase().includes(q)) && (st === "all" || lbl === st);
  });
}

function renderStats() {
  if (isApiMode()) {
    const f = apiTk.fin || { sales: 0, gross: 0, refunded: 0 };
    setText("tickets-sold", formatNumber(f.sales)); setText("tickets-orders", "—"); setText("tickets-amount", formatFCFA(f.gross)); setText("tickets-refunds", formatFCFA(f.refunded));
    return;
  }
  const s = loadAdminState(); const t = computeTotals(s);
  setText("tickets-sold", formatNumber(t.ticketsSold));
  setText("tickets-orders", formatNumber(s.tickets.length));
  setText("tickets-amount", formatFCFA(t.revenue));
  setText("tickets-refunds", formatFCFA(t.refunds));
}

function renderTable() {
  const all = allTickets();
  const list = filteredTickets();
  const pages = Math.max(1, Math.ceil(list.length / TK_PAGE));
  tkPage = Math.min(tkPage, pages);
  const items = list.slice((tkPage - 1) * TK_PAGE, tkPage * TK_PAGE);
  const body = document.getElementById("orders-table-body");
  body.innerHTML = items.length ? items.map(t => {
    const lbl = ticketStatusLabel(t);
    return "<tr><td></td><td><strong>" + escapeHTML(t.number) + "</strong></td><td>" + escapeHTML(t.participantName) + "</td><td>" + escapeHTML(t.eventTitle) + "</td><td>" + escapeHTML(t.ticketType) + "</td><td>1</td><td>" + formatFCFA(t.price) + "</td><td>" + (isApiMode() ? "" : paymentIconByLabel(t.method) + " ") + escapeHTML(t.method) + "</td><td>" + orderBadge(lbl) + (t.status === "USED" ? ' <span class="badge badge-gray">Utilisé</span>' : "") + "</td><td>" + escapeHTML(t.date) + '<div class="cu-sub">' + escapeHTML(t.time) + '</div></td><td class="row-actions">' + (isApiMode() ? "" : '<button class="icon-action" data-qr="' + escapeHTML(t.number) + '" title="Voir le QR">' + icon("qrcode") + "</button>") + (isApiMode() || t.status === "REFUNDED" ? "" : '<button class="icon-action" data-refund="' + escapeHTML(t.number) + '" title="Rembourser">' + icon("refund") + "</button>") + "</td></tr>";
  }).join("") : '<tr><td colspan="11" class="empty-cell">' + (all.length ? emptyStateHTML("search", "Aucun résultat", "Aucun billet ne correspond à ce filtre.") : (isApiMode() ? emptyStateHTML("ticket", "Aucune demande de remboursement", "Le serveur ne fournit pas encore la liste des billets et des commandes : seules les demandes de remboursement sont listées ici.") : emptyStateHTML("ticket", "Pas de billet ni de commande", "Aucune vente pour le moment. Utilisez « Ajouter un billet »."))) + "</td></tr>";
  document.getElementById("pagination-info").textContent = list.length ? "Affichage de " + ((tkPage - 1) * TK_PAGE + 1) + " à " + Math.min(tkPage * TK_PAGE, list.length) + " sur " + list.length : "0 billet";
  let ph = '<button ' + (tkPage === 1 ? "disabled" : "") + ' data-page="prev">‹</button>';
  for (let p = 1; p <= pages; p++) ph += '<button class="' + (p === tkPage ? "active" : "") + '" data-page="' + p + '">' + p + "</button>";
  ph += '<button ' + (tkPage === pages ? "disabled" : "") + ' data-page="next">›</button>';
  document.getElementById("pagination-pages").innerHTML = ph;
  document.querySelectorAll("[data-page]").forEach(b => b.addEventListener("click", () => { const p = b.getAttribute("data-page"); if (p === "prev") tkPage--; else if (p === "next") tkPage++; else tkPage = Number(p); renderTable(); }));
  document.querySelectorAll("[data-qr]").forEach(b => b.addEventListener("click", () => showQR(b.getAttribute("data-qr"))));
  document.querySelectorAll("[data-refund]").forEach(b => b.addEventListener("click", () => { refundTicket(b.getAttribute("data-refund")); showToast("Billet remboursé", "success"); refresh(); }));
  if (typeof initTableScrollHints === "function") initTableScrollHints();
}

function renderChart() {
  const el = document.getElementById("tickets-chart");
  if (isApiMode()) { el.innerHTML = NA_TK("chart", "Courbe"); return; }
  const s = loadAdminState();
  if (!s.tickets.length) { el.innerHTML = emptyStateHTML("chart", "Aucune vente", "La courbe apparaîtra après la première vente."); return; }
  const n = tkRange; const ser = lastNDaysSeries(s, n); const step = Math.ceil(n / 12);
  renderLineChart(el, { labels: ser.labels.filter((_, i) => i % step === 0 || i === n - 1), values: ser.values, color: "#2E6BF0", tooltipLabel: ser.values[ser.values.length - 1] + " billets" });
}
function lastNDaysSeries(state, n) {
  const labels = [], values = [];
  for (let i = n - 1; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); const key = pad2(d.getDate()) + "/" + pad2(d.getMonth() + 1) + "/" + d.getFullYear(); labels.push(pad2(d.getDate()) + "/" + pad2(d.getMonth() + 1)); values.push(state.tickets.filter(t => t.date === key && t.status !== "REFUNDED").length); }
  return { labels, values };
}

function renderPaymentDonut() {
  const ring = document.getElementById("payment-donut"), legend = document.getElementById("payment-legend");
  if (isApiMode()) { ring.style.background = "none"; ring.innerHTML = NA_TK("card", "Répartition"); legend.innerHTML = ""; return; }
  const tr = loadAdminState().transactions.filter(t => t.status === "Réussi");
  if (!tr.length) { ring.style.background = "none"; ring.innerHTML = emptyStateHTML("card", "Aucun paiement", ""); legend.innerHTML = ""; return; }
  const colors = ["#2E6BF0", "#7C3AED", "#0D9488", "#F59E0B", "#DC2626", "#0EA5E9"];
  const by = {}; tr.forEach(t => by[t.method] = (by[t.method] || 0) + t.amount);
  const segs = Object.keys(by).map((k, i) => ({ label: k, value: by[k], color: colors[i % 6] }));
  renderDonutChart(ring, legend, { segments: segs, centerLabel: "FCFA", centerValue: formatCompact(tr.reduce((a, t) => a + t.amount, 0)) });
}

function renderByEvent() {
  const el = document.getElementById("tickets-by-event"); const s = loadAdminState();
  if (isApiMode()) { el.innerHTML = NA_TK("calendar", "Détail par événement"); return; }
  if (!s.tickets.length) { el.innerHTML = emptyStateHTML("calendar", "Pas d'événement", "Aucun billet vendu."); return; }
  const by = {}; s.tickets.filter(t => t.status !== "REFUNDED").forEach(t => by[t.eventTitle] = (by[t.eventTitle] || 0) + 1);
  const max = Math.max(...Object.values(by), 1);
  el.innerHTML = Object.keys(by).map(k => '<div class="side-event-row"><div class="thumb" style="background-image:linear-gradient(135deg,#1D4ED8,#60A5FA)"></div><div style="flex:1;min-width:0;"><div class="se-name">' + escapeHTML(k) + '</div><div class="se-sub">' + by[k] + ' billet(s)</div><div class="progress-bg"><div class="progress-fill" style="width:' + Math.round(by[k] / max * 100) + '%"></div></div></div></div>').join("");
}

function renderLastTransactions() {
  const el = document.getElementById("last-transactions");
  if (isApiMode()) { el.innerHTML = NA_TK("wallet", "Liste des transactions"); return; }
  const tr = loadAdminState().transactions.slice(0, 5);
  if (!tr.length) { el.innerHTML = emptyStateHTML("wallet", "Aucune transaction", ""); return; }
  el.innerHTML = tr.map(t => '<div class="list-card-item"><div class="lci-icon" style="background:var(--blue-100);">' + paymentIconByLabel(t.method) + '</div><div><div class="lci-title">' + (t.status === "Remboursé" ? "Remboursement" : "Paiement reçu") + " (" + escapeHTML(t.method) + ')</div><div class="lci-sub">' + escapeHTML(t.ref) + '</div></div><div class="lci-time">' + (t.status === "Remboursé" ? "- " : "+ ") + formatFCFA(t.amount) + "<br>" + timeAgo(t.iso) + "</div></div>").join("");
}

function showQR(number) {
  const t = findTicket(number); if (!t) return;
  renderRealQR(document.getElementById("new-ticket-qr"), t.number, 220);
  document.getElementById("new-ticket-number").textContent = t.number;
  document.getElementById("new-ticket-info").textContent = t.participantName + " · " + t.eventTitle + " · " + t.ticketType;
  qrModal.open();
}

function exportCSV() {
  const rows = allTickets();
  if (!rows.length) { showToast("Aucun billet à exporter", "error"); return; }
  const q = v => { v = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };   // neutralise les formules Excel
  const csv = ["Numéro;Participant;Événement;Type;Prix;Paiement;Statut;Date;Heure"].concat(rows.map(t => [t.number, t.participantName, t.eventTitle, t.ticketType, t.price, t.method, ticketStatusLabel(t), t.date, t.time].map(q).join(";"))).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  a.download = "billets-kiffevent.csv"; document.body.appendChild(a); a.click(); a.remove();
}

function refresh() { renderStats(); renderTable(); renderChart(); renderPaymentDonut(); renderByEvent(); renderLastTransactions(); }

whenReady(async () => {
  if (isApiMode()) await loadApiTickets();
  refresh();
  addTkModal = bindModal(isApiMode() ? null : document.getElementById("open-add-ticket"), "add-ticket-modal", "close-add-ticket");
  qrModal = bindModal(null, "show-ticket-qr-modal", "close-ticket-qr");
  document.getElementById("open-add-ticket").addEventListener("click", () => {
    if (isApiMode()) { showToast("Indisponible : les billets se créent par achat sur le site, pas depuis l'administration.", "error"); return; }
    const ev = loadAdminState().currentEvent; const f = document.getElementById("t-event");
    if (ev && !f.value) f.value = ev.title;
  });
  document.getElementById("export-csv").addEventListener("click", exportCSV);
  document.getElementById("order-search").addEventListener("input", () => { tkPage = 1; renderTable(); });
  document.getElementById("order-status-filter").addEventListener("change", () => { tkPage = 1; renderTable(); });
  document.querySelectorAll("#ticket-range-tabs button").forEach(b => { b.classList.toggle("active", Number(b.dataset.range) === tkRange); b.addEventListener("click", () => { document.querySelectorAll("#ticket-range-tabs button").forEach(x => x.classList.remove("active")); b.classList.add("active"); tkRange = Number(b.dataset.range); renderChart(); }); });
  document.getElementById("add-ticket-form").addEventListener("submit", e => {
    e.preventDefault();
    const t = addTicket({ eventTitle: document.getElementById("t-event").value.trim(), participantName: document.getElementById("t-participant").value, ticketType: document.getElementById("t-type").value, price: document.getElementById("t-price").value, method: document.getElementById("t-method").value });
    e.target.reset(); addTkModal.close(); refresh(); showQR(t.number); showToast("Billet " + t.number + " créé", "success");
  });
});
