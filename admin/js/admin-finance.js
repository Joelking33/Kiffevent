/**
 * KIFFEVENT ADMIN — admin-finance.js (données réelles uniquement)
 * Commission plateforme : COMMISSION_RATE (10 %) appliquée aux paiements réussis.
 */
let finPage = 1, finRange = 30;
const FIN_PAGE_SIZE = 8;

function txnStatusBadge(status) { const m = { "Réussi": "green", "Remboursé": "red", "En cours": "amber" }; return '<span class="badge badge-' + (m[status] || "gray") + '">' + escapeHTML(status) + "</span>"; }

function renderStats() {
  const t = computeTotals();
  setText("fin-revenue", formatFCFA(t.revenue)); setText("fin-commissions", formatFCFA(t.commissions));
  setText("fin-payments", formatNumber(t.paidCount)); setText("fin-refunds", formatFCFA(t.refunds));
}

function revenueSeries(n) {
  const s = loadAdminState(); const labels = [], values = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const key = pad2(d.getDate()) + "/" + pad2(d.getMonth() + 1) + "/" + d.getFullYear();
    labels.push(pad2(d.getDate()) + "/" + pad2(d.getMonth() + 1));
    values.push(s.transactions.filter(t => t.date === key && t.status === "Réussi").reduce((a, t) => a + t.amount, 0));
  }
  return { labels, values };
}
function renderRevenueChart() {
  const el = document.getElementById("revenue-chart");
  if (!loadAdminState().transactions.length) { el.innerHTML = emptyStateHTML("chartUp", "Aucun revenu", "La courbe apparaîtra après le premier paiement."); return; }
  const ser = revenueSeries(finRange); const step = Math.ceil(finRange / 12);
  renderLineChart(el, { labels: ser.labels.filter((_, i) => i % step === 0 || i === finRange - 1), values: ser.values, color: "#2E6BF0", formatValue: v => formatFCFA(v), tooltipLabel: formatFCFA(ser.values[ser.values.length - 1]) });
}
function renderFinDonut() {
  const ring = document.getElementById("fin-donut"), legend = document.getElementById("fin-legend"); const t = computeTotals();
  if (!t.revenue) { ring.style.background = "none"; ring.innerHTML = emptyStateHTML("wallet", "Aucun revenu", ""); legend.innerHTML = ""; return; }
  renderDonutChart(ring, legend, { segments: [{ label: "Reversé aux organisateurs", value: t.revenue - t.commissions, color: "#2E6BF0" }, { label: "Commissions KiffEvent", value: t.commissions, color: "#0D9488" }], centerLabel: "FCFA", centerValue: formatNumber(t.revenue) });
}

function renderTable() {
  const all = loadAdminState().transactions;
  const q = document.getElementById("txn-search").value.toLowerCase();
  const list = all.filter(t => !q || t.participantName.toLowerCase().includes(q) || t.ref.toLowerCase().includes(q) || t.eventTitle.toLowerCase().includes(q));
  const pages = Math.max(1, Math.ceil(list.length / FIN_PAGE_SIZE)); finPage = Math.min(finPage, pages);
  const items = list.slice((finPage - 1) * FIN_PAGE_SIZE, finPage * FIN_PAGE_SIZE);
  document.getElementById("finance-table-body").innerHTML = items.length ? items.map(t => '<tr><td></td><td class="badge-code">' + escapeHTML(t.ref) + "</td><td>" + escapeHTML(t.participantName) + "</td><td>" + escapeHTML(t.eventTitle) + '</td><td><span class="badge badge-' + (t.status === "Remboursé" ? "red" : "blue") + '">' + (t.status === "Remboursé" ? "Remboursement" : "Billet") + '</span></td><td style="font-weight:700;color:' + (t.status === "Remboursé" ? "var(--red)" : "var(--navy)") + ';">' + (t.status === "Remboursé" ? "- " : "") + formatFCFA(t.amount) + "</td><td>" + paymentIconByLabel(t.method) + " " + escapeHTML(t.method) + "</td><td>" + txnStatusBadge(t.status) + "</td><td>" + escapeHTML(t.date) + '<div class="cu-sub">' + escapeHTML(t.time) + "</div></td><td></td></tr>").join("")
    : '<tr><td colspan="10" class="empty-cell">' + (all.length ? emptyStateHTML("search", "Aucun résultat", "") : emptyStateHTML("wallet", "Aucune transaction", "Aucun paiement enregistré pour le moment.")) + "</td></tr>";
  document.getElementById("pagination-info").textContent = list.length ? "Affichage de " + ((finPage - 1) * FIN_PAGE_SIZE + 1) + " à " + Math.min(finPage * FIN_PAGE_SIZE, list.length) + " sur " + list.length : "0 transaction";
  let ph = '<button ' + (finPage === 1 ? "disabled" : "") + ' data-page="prev">‹</button>';
  for (let p = 1; p <= pages; p++) ph += '<button class="' + (p === finPage ? "active" : "") + '" data-page="' + p + '">' + p + "</button>";
  ph += '<button ' + (finPage === pages ? "disabled" : "") + ' data-page="next">›</button>';
  document.getElementById("pagination-pages").innerHTML = ph;
  document.querySelectorAll("[data-page]").forEach(b => b.addEventListener("click", () => { const p = b.getAttribute("data-page"); if (p === "prev") finPage--; else if (p === "next") finPage++; else finPage = Number(p); renderTable(); }));
  if (typeof initTableScrollHints === "function") initTableScrollHints();
}

function renderSummary() {
  const el = document.getElementById("finance-summary"); const t = computeTotals();
  if (!t.paidCount && !t.refundCount) { el.innerHTML = emptyStateHTML("chart", "Aucune donnée financière", ""); return; }
  const rows = [["Revenus billetterie", t.revenue], ["Commissions plateforme (" + Math.round(COMMISSION_RATE * 100) + " %)", t.commissions], ["Reversé aux organisateurs", t.revenue - t.commissions], ["Remboursements", t.refunds]];
  el.innerHTML = rows.map(r => '<div class="list-card-item"><div><div class="lci-title">' + escapeHTML(r[0]) + '</div></div><div class="lci-time" style="font-weight:700;">' + formatFCFA(r[1]) + "</div></div>").join("");
}

function renderPaymentMethods() {
  const el = document.getElementById("payment-methods-list");
  const tr = loadAdminState().transactions.filter(t => t.status === "Réussi");
  if (!tr.length) { el.innerHTML = emptyStateHTML("card", "Aucun paiement", ""); return; }
  const by = {}; tr.forEach(t => by[t.method] = (by[t.method] || 0) + t.amount);
  const total = tr.reduce((a, t) => a + t.amount, 0);
  el.innerHTML = Object.keys(by).sort((a, b) => by[b] - by[a]).map(k => '<div class="list-card-item"><div class="lci-icon" style="background:var(--blue-100);">' + paymentIconByLabel(k) + '</div><div><div class="lci-title">' + escapeHTML(k) + '</div><div class="lci-sub">' + Math.round(by[k] / total * 100) + ' %</div></div><div class="lci-time" style="font-weight:700;">' + formatFCFA(by[k]) + "</div></div>").join("");
}

/* ---- Versements aux organisateurs : brut - commission - déjà versé = solde dû ---- */
function payoutData() {
  const s = loadAdminState(); let evs = []; try { evs = JSON.parse(localStorage.getItem("kiffevent:createdEvents") || "[]"); } catch (_) {}
  const evOrg = {}, orgs = {}; evs.forEach(e => { evOrg[e.id] = e.organizerId; if (e.organizerId && !orgs[e.organizerId]) orgs[e.organizerId] = { id: e.organizerId, name: (e.organizer && e.organizer.name) || e.organizerEmail || e.organizerId, gross: 0, paid: 0 }; });
  const tk = {}; s.tickets.forEach(t => { tk[t.number] = evOrg[t.eventId]; });
  s.transactions.forEach(x => { const o = orgs[tk[x.ticketNumber]]; if (o && x.status === "Réussi") o.gross += x.amount; });
  (s.payouts || []).forEach(p => { if (orgs[p.organizerId]) orgs[p.organizerId].paid += p.amount; });
  return Object.values(orgs).map(o => Object.assign(o, { commission: Math.round(o.gross * COMMISSION_RATE), due: Math.max(0, Math.round(o.gross * (1 - COMMISSION_RATE)) - o.paid) }));
}
function renderPayouts() {
  const el = document.getElementById("payouts-list"), list = payoutData();
  if (!list.length) { el.innerHTML = emptyStateHTML("card", "Aucun organisateur", "Les soldes apparaissent avec les ventes."); return; }
  el.innerHTML = list.map(o => '<div class="list-card-item"><div><div class="lci-title">' + escapeHTML(o.name) + '</div><div class="lci-sub">Ventes ' + formatFCFA(o.gross) + " · commission " + formatFCFA(o.commission) + " · versé " + formatFCFA(o.paid) + '</div></div><div class="lci-time" style="text-align:right"><strong>' + formatFCFA(o.due) + '</strong><br>' + (o.due > 0 ? '<button class="btn btn-sm btn-primary" data-payout="' + escapeHTML(o.id) + '" type="button">Enregistrer le versement</button>' : '<span class="lci-sub">À jour</span>') + "</div></div>").join("");
}
function exportTransactions() {
  const rows = loadAdminState().transactions; if (!rows.length) { showToast("Aucune transaction à exporter", "error"); return; }
  const q = v => { v = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
  const csv = ["Référence;Billet;Client;Événement;Montant;Moyen;Statut;Date;Heure"].concat(rows.map(t => [t.ref, t.ticketNumber, t.participantName, t.eventTitle, t.amount, t.method, t.status, t.date, t.time].map(q).join(";"))).join("\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" })); a.download = "transactions-kiffevent.csv"; document.body.appendChild(a); a.click(); a.remove();
}
/* ---- Demandes de remboursement (créées côté client : kiffevent:refundRequests) ---- */
const REFUND_KEY = "kiffevent:refundRequests";
let refundModal = null, refundRej = null;
function loadRefunds() { try { return JSON.parse(localStorage.getItem(REFUND_KEY) || "[]"); } catch (_) { return []; } }
function saveRefunds(l) { try { localStorage.setItem(REFUND_KEY, JSON.stringify(l)); return true; } catch (_) { return false; } }
function renderRefunds() {
  const el = document.getElementById("refunds-list"), pend = loadRefunds().filter(r => r.status === "PENDING");
  el.innerHTML = pend.length ? pend.map(r => '<div class="list-card-item" style="flex-wrap:wrap"><div><div class="lci-title">' + escapeHTML(r.ownerName) + " · " + escapeHTML(r.ticketNumber) + '</div><div class="lci-sub">' + escapeHTML(r.eventTitle) + " · " + formatFCFA(r.amount) + '</div><div class="lci-sub">« ' + escapeHTML(r.reason) + ' »</div></div><div class="lci-time" style="display:flex;gap:6px"><button class="btn btn-sm btn-primary" data-rf-ok="' + escapeHTML(r.id) + '" type="button">Accepter</button><button class="btn btn-sm" data-rf-no="' + escapeHTML(r.id) + '" type="button">Refuser</button></div></div>').join("") : emptyStateHTML("card", "Aucune demande en attente", "");
}
function decideRefund(id, ok, note) {
  const all = loadRefunds(), r = all.find(x => x.id === id); if (!r || r.status !== "PENDING") return;
  const me = (window.SpaceAuth && SpaceAuth.session() || {}).name || "Admin";
  updateAdminState(s => {
    const p = nowParts();
    if (ok) {
      const t = s.tickets.find(x => x.number === r.ticketNumber);
      if (t && t.status === "VALID") { t.status = "REFUNDED"; s.transactions.forEach(x => { if (x.ticketNumber === t.number && x.status === "Réussi") x.status = "Remboursé"; }); }
    }
    s.activityLog.unshift({ user: me, action: ok ? "Remboursement accepté" : "Remboursement refusé", details: r.ticketNumber + " (" + r.ownerName + ")", device: "Espace admin", status: "Succès", date: p.date, time: p.time, iso: p.iso });
  });
  r.status = ok ? "APPROVED" : "REJECTED"; r.decisionNote = note || ""; r.decidedAt = new Date().toISOString(); r.decidedBy = me; saveRefunds(all);
  showToast(ok ? "Remboursement accepté : billet invalidé." : "Demande refusée.", "success"); refresh();
}
function refresh() { renderStats(); renderRevenueChart(); renderFinDonut(); renderTable(); renderSummary(); renderPaymentMethods(); renderRefunds(); renderPayouts(); }
document.addEventListener("DOMContentLoaded", () => {
  refresh();
  document.getElementById("fin-export").addEventListener("click", exportTransactions);
  refundModal = bindModal(null, "refund-modal", "close-refund");
  document.getElementById("refunds-list").addEventListener("click", e => {
    const ok = e.target.closest("[data-rf-ok]"), no = e.target.closest("[data-rf-no]");
    if (ok && confirm("Accepter le remboursement ? Le billet sera invalidé.")) decideRefund(ok.dataset.rfOk, true);
    if (no) { refundRej = no.dataset.rfNo; const r = loadRefunds().find(x => x.id === refundRej); document.getElementById("refund-info").textContent = r ? r.ticketNumber + " — " + r.ownerName : ""; document.getElementById("refund-note").value = ""; refundModal.open(); }
  });
  document.getElementById("refund-form").addEventListener("submit", e => { e.preventDefault(); const n = document.getElementById("refund-note").value.trim(); if (n.length < 5) return showToast("Indiquez un motif.", "error"); decideRefund(refundRej, false, n); refundModal.close(); });
  document.getElementById("payouts-list").addEventListener("click", e => {
    const b = e.target.closest("[data-payout]"); if (!b) return; const o = payoutData().find(x => x.id === b.dataset.payout); if (!o || !o.due) return;
    if (!confirm("Enregistrer un versement de " + formatFCFA(o.due) + " à " + o.name + " ?\n\nCela enregistre le virement effectué : aucun argent n'est déplacé depuis cette page.")) return;
    updateAdminState(s => { const p = nowParts(); (s.payouts = s.payouts || []).unshift({ id: "PAY" + Date.now().toString(36), organizerId: o.id, organizerName: o.name, amount: o.due, date: p.date, time: p.time, iso: p.iso });
      s.activityLog.unshift({ user: (window.SpaceAuth && SpaceAuth.session() || {}).name || "Admin", action: "Versement", details: o.name + " : " + formatFCFA(o.due), device: "Espace admin", status: "Succès", date: p.date, time: p.time, iso: p.iso }); });
    showToast("Versement enregistré.", "success"); refresh();
  });
  document.getElementById("txn-search").addEventListener("input", () => { finPage = 1; renderTable(); });
  document.querySelectorAll("#rev-range-tabs button").forEach(b => b.addEventListener("click", () => { document.querySelectorAll("#rev-range-tabs button").forEach(x => x.classList.remove("active")); b.classList.add("active"); finRange = Number(b.dataset.range); renderRevenueChart(); }));
});
