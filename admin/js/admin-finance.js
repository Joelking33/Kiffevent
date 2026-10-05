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

function refresh() { renderStats(); renderRevenueChart(); renderFinDonut(); renderTable(); renderSummary(); renderPaymentMethods(); }
document.addEventListener("DOMContentLoaded", () => {
  refresh();
  document.getElementById("txn-search").addEventListener("input", () => { finPage = 1; renderTable(); });
  document.querySelectorAll("#rev-range-tabs button").forEach(b => b.addEventListener("click", () => { document.querySelectorAll("#rev-range-tabs button").forEach(x => x.classList.remove("active")); b.classList.add("active"); finRange = Number(b.dataset.range); renderRevenueChart(); }));
});
