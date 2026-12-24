/**
 * KIFFEVENT ADMIN — admin-finance.js (données réelles uniquement)
 * Commission plateforme : COMMISSION_RATE (10 %) appliquée aux paiements réussis.
 */
let finPage = 1, finRange = 30;
const FIN_PAGE_SIZE = 8;

function txnStatusBadge(status) { const m = { "Réussi": "green", "Remboursé": "red", "En cours": "amber" }; return '<span class="badge badge-' + (m[status] || "gray") + '">' + escapeHTML(status) + "</span>"; }

/* ---- Mode API : agrégats serveur (GET /admin/finance, /admin/settings), retraits et remboursements via l'API ---- */
let apiFin = null, apiRate = null, apiWd = [], apiPaid = [], apiRf = [];
async function loadApiFinance() {
  try {
    const [f, st, wp, wpaid, rf] = await Promise.all([KiffAPI.get("/admin/finance"), KiffAPI.get("/admin/settings"), KiffAPI.get("/admin/withdrawals?status=PENDING"), KiffAPI.get("/admin/withdrawals?status=PAID"), KiffAPI.get("/admin/refunds?status=PENDING")]);
    apiFin = f; apiRate = st.commissionRate; apiWd = wp.withdrawals; apiPaid = wpaid.withdrawals; apiRf = rf.refunds;
  } catch (e) { showToast(apiErrorText(e), "error"); }
}
function orgName(o) { return (o && (o.company || o.name || o.email)) || "Organisateur"; }
function apiTotalsView() { const f = apiFin || { gross: 0, commission: 0, sales: 0, refunded: 0 }; return { revenue: f.gross, commissions: f.commission, paidCount: f.sales, refunds: f.refunded, refundCount: 0 }; }
const NA = (icon_, title, sub) => emptyStateHTML(icon_, title, sub);

function renderStats() {
  const t = isApiMode() ? apiTotalsView() : computeTotals();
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
  if (isApiMode()) { el.innerHTML = NA("chartUp", "Courbe indisponible", "Le serveur ne fournit pas encore le détail des revenus par jour."); return; }
  if (!loadAdminState().transactions.length) { el.innerHTML = emptyStateHTML("chartUp", "Aucun revenu", "La courbe apparaîtra après le premier paiement."); return; }
  const ser = revenueSeries(finRange); const step = Math.ceil(finRange / 12);
  renderLineChart(el, { labels: ser.labels.filter((_, i) => i % step === 0 || i === finRange - 1), values: ser.values, color: "#2E6BF0", formatValue: v => formatFCFA(v), tooltipLabel: formatFCFA(ser.values[ser.values.length - 1]) });
}
function renderFinDonut() {
  const ring = document.getElementById("fin-donut"), legend = document.getElementById("fin-legend"); const t = isApiMode() ? apiTotalsView() : computeTotals();
  if (!t.revenue) { ring.style.background = "none"; ring.innerHTML = emptyStateHTML("wallet", "Aucun revenu", ""); legend.innerHTML = ""; return; }
  renderDonutChart(ring, legend, { segments: [{ label: "Reversé aux organisateurs", value: t.revenue - t.commissions, color: "#2E6BF0" }, { label: "Commissions KiffEvent", value: t.commissions, color: "#0D9488" }], centerLabel: "FCFA", centerValue: formatNumber(t.revenue) });
}

function renderTable() {
  if (isApiMode()) {
    document.getElementById("finance-table-body").innerHTML = '<tr><td colspan="10" class="empty-cell">' + NA("wallet", "Liste des transactions indisponible", "Le serveur ne fournit pas encore la liste détaillée des paiements à l'administration.") + "</td></tr>";
    document.getElementById("pagination-info").textContent = ""; document.getElementById("pagination-pages").innerHTML = ""; return;
  }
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
  const el = document.getElementById("finance-summary"); const t = isApiMode() ? apiTotalsView() : computeTotals();
  if (!t.paidCount && !t.refundCount) { el.innerHTML = emptyStateHTML("chart", "Aucune donnée financière", ""); return; }
  const rows = [["Revenus billetterie", t.revenue], ["Commissions plateforme" + (isApiMode() ? "" : " (" + Math.round(COMMISSION_RATE * 100) + " %)"), t.commissions], ["Reversé aux organisateurs", t.revenue - t.commissions], ["Remboursements", t.refunds]];
  el.innerHTML = rows.map(r => '<div class="list-card-item"><div><div class="lci-title">' + escapeHTML(r[0]) + '</div></div><div class="lci-time" style="font-weight:700;">' + formatFCFA(r[1]) + "</div></div>").join("");
}

function renderPaymentMethods() {
  const el = document.getElementById("payment-methods-list");
  if (isApiMode()) { el.innerHTML = NA("card", "Répartition indisponible", "Le serveur ne fournit pas encore le détail par moyen de paiement."); return; }
  const tr = loadAdminState().transactions.filter(t => t.status === "Réussi");
  if (!tr.length) { el.innerHTML = emptyStateHTML("card", "Aucun paiement", ""); return; }
  const by = {}; tr.forEach(t => by[t.method] = (by[t.method] || 0) + t.amount);
  const total = tr.reduce((a, t) => a + t.amount, 0);
  el.innerHTML = Object.keys(by).sort((a, b) => by[b] - by[a]).map(k => '<div class="list-card-item"><div class="lci-icon" style="background:var(--blue-100);">' + paymentIconByLabel(k) + '</div><div><div class="lci-title">' + escapeHTML(k) + '</div><div class="lci-sub">' + Math.round(by[k] / total * 100) + ' %</div></div><div class="lci-time" style="font-weight:700;">' + formatFCFA(by[k]) + "</div></div>").join("");
}

/* ---- Versements aux organisateurs : règles dans shared/finance-rules.js (commission, solde bloqué jusqu'à la fin de l'événement) ---- */
function payoutData() {
  let evs = []; try { evs = JSON.parse(localStorage.getItem("kiffevent:createdEvents") || "[]"); } catch (_) { }
  const orgs = {}; evs.forEach(e => { if (e.organizerId && !orgs[e.organizerId]) orgs[e.organizerId] = { id: e.organizerId, name: (e.organizer && e.organizer.name) || e.organizerEmail || e.organizerId }; });
  return Object.values(orgs).map(o => { const L = KiffFinance.ledger(o.id); return Object.assign(o, { gross: L.gross, commission: L.commission, paid: L.paid, blocked: L.blocked, pending: L.pending, due: L.available }); });
}
function renderPayouts() {
  const el = document.getElementById("payouts-list");
  if (isApiMode()) {
    el.innerHTML = apiPaid.length ? apiPaid.map(w => { const d = document.createElement("div"); d.className = "list-card-item"; const l = document.createElement("div"), a = document.createElement("div"), b = document.createElement("div"), r = document.createElement("div"); a.className = "lci-title"; a.textContent = orgName(w.organizer); b.className = "lci-sub"; b.textContent = w.method + " · " + w.phone + " · versé le " + fmtDateIso(w.decidedAt); r.className = "lci-time"; r.style.textAlign = "right"; const st = document.createElement("strong"); st.textContent = formatFCFA(w.amount); r.appendChild(st); l.appendChild(a); l.appendChild(b); d.appendChild(l); d.appendChild(r); return d.outerHTML; }).join("") : NA("card", "Aucun versement", "Les versements effectués apparaîtront ici.");
    return;
  }
  const list = payoutData();
  if (!list.length) { el.innerHTML = emptyStateHTML("card", "Aucun organisateur", "Les soldes apparaissent avec les ventes."); return; }
  el.innerHTML = list.map(o => '<div class="list-card-item"><div><div class="lci-title">' + escapeHTML(o.name) + '</div><div class="lci-sub">Ventes ' + formatFCFA(o.gross) + " · commission " + formatFCFA(o.commission) + " · versé " + formatFCFA(o.paid) + '</div><div class="lci-sub">Bloqué (événements à venir) : ' + formatFCFA(o.blocked) + " · demande en cours : " + formatFCFA(o.pending) + '</div></div><div class="lci-time" style="text-align:right"><strong>' + formatFCFA(o.due) + '</strong><br><span class="lci-sub">retirable</span></div></div>').join("");
}
/* Demandes de retrait des organisateurs : l'admin vérifie, envoie l'argent hors plateforme, puis marque « versé » */
function renderWithdrawals() {
  const el = document.getElementById("withdrawals-list"); if (!el) return;
  const pend = isApiMode() ? apiWd.map(w => ({ id: w.id, organizerName: orgName(w.organizer), amount: w.amount, method: w.method, phone: w.phone, requestedAt: w.requestedAt })) : KiffFinance.withdrawals().filter(w => w.status === "PENDING");
  el.innerHTML = pend.length ? pend.map(w => '<div class="list-card-item" style="flex-wrap:wrap"><div><div class="lci-title">' + escapeHTML(w.organizerName) + " · " + formatFCFA(w.amount) + '</div><div class="lci-sub">' + escapeHTML(w.method) + " · " + escapeHTML(w.phone) + " · demandé le " + escapeHTML(new Date(w.requestedAt).toLocaleDateString("fr-FR")) + '</div></div><div style="display:flex;gap:8px"><button class="btn btn-sm btn-primary" data-wd-ok="' + escapeHTML(w.id) + '" type="button">Marquer versé</button><button class="btn btn-sm" data-wd-no="' + escapeHTML(w.id) + '" type="button">Refuser</button></div></div>').join("") : emptyStateHTML("card", "Aucune demande de retrait", "");
}
let otpModal = null, otpId = null;
async function payApi(id, otp) {
  try { await KiffAPI.post("/admin/withdrawals/" + encodeURIComponent(id) + "/pay", otp ? { otp } : {}); showToast("Retrait marqué comme versé.", "success"); return true; }
  catch (e) {
    if (e.code === "OTP_REQUIRED") { otpId = id; document.getElementById("otp-info").textContent = (apiWd.find(w => w.id === id) ? orgName(apiWd.find(w => w.id === id).organizer) + " · " + formatFCFA(apiWd.find(w => w.id === id).amount) : ""); document.getElementById("otp-code").value = ""; otpModal.open(); if (otp) showToast(e.message, "error"); return false; }
    showToast(apiErrorText(e), "error"); return false;
  }
}
async function decideWithdrawalApi(id, ok) {
  if (ok) { if (await payApi(id)) { await loadApiFinance(); refresh(); } return; }
  try { await KiffAPI.post("/admin/withdrawals/" + encodeURIComponent(id) + "/reject", {}); showToast("Demande refusée.", "success"); await loadApiFinance(); refresh(); }
  catch (e) { showToast(apiErrorText(e), "error"); }
}
function decideWithdrawal(id, ok) {
  if (isApiMode()) return decideWithdrawalApi(id, ok);
  const all = KiffFinance.withdrawals(), w = all.find(x => x.id === id); if (!w || w.status !== "PENDING") return;
  if (ok) {
    /* contrôle de cohérence : le solde retirable (hors cette demande) doit couvrir le montant */
    const L = KiffFinance.ledger(w.organizerId);
    if ((L.released - L.paid) < w.amount) { showToast("Solde insuffisant : les événements concernés ne sont pas tous terminés.", "error"); return; }
  }
  const me = (window.SpaceAuth && SpaceAuth.session() || {}).name || "Admin";
  const raw = JSON.parse(localStorage.getItem(KiffFinance.WITHDRAWALS_KEY) || "[]"), r = raw.find(x => x.id === id);
  r.status = ok ? "PAID" : "REJECTED"; r.decidedAt = new Date().toISOString(); r.decidedBy = me;
  localStorage.setItem(KiffFinance.WITHDRAWALS_KEY, JSON.stringify(raw));
  updateAdminState(s => {
    const p = nowParts();
    if (ok) (s.payouts = s.payouts || []).unshift({ id: "PAY" + Date.now().toString(36), organizerId: w.organizerId, organizerName: w.organizerName, amount: w.amount, withdrawalId: w.id, date: p.date, time: p.time, iso: p.iso });
    s.activityLog.unshift({ user: me, action: ok ? "Retrait versé" : "Retrait refusé", details: w.organizerName + " : " + formatFCFA(w.amount), device: "Espace admin", status: "Succès", date: p.date, time: p.time, iso: p.iso });
  });
  showToast(ok ? "Retrait marqué comme versé." : "Demande refusée.", "success"); refresh();
}
function exportTransactions() {
  if (isApiMode()) { showToast("Export indisponible : le serveur ne fournit pas encore la liste des transactions.", "error"); return; }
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
  const el = document.getElementById("refunds-list"), pend = isApiMode() ? apiRf.map(r => ({ id: r.id, ownerName: (r.user && r.user.name) || "Client", ticketNumber: r.ticket && r.ticket.number, eventTitle: r.ticket && r.ticket.event && r.ticket.event.title, amount: r.ticket && r.ticket.price, reason: r.reason })) : loadRefunds().filter(r => r.status === "PENDING");
  el.innerHTML = pend.length ? pend.map(r => '<div class="list-card-item" style="flex-wrap:wrap"><div><div class="lci-title">' + escapeHTML(r.ownerName) + " · " + escapeHTML(r.ticketNumber) + '</div><div class="lci-sub">' + escapeHTML(r.eventTitle) + " · " + formatFCFA(r.amount) + '</div><div class="lci-sub">« ' + escapeHTML(r.reason) + ' »</div></div><div class="lci-time" style="display:flex;gap:6px"><button class="btn btn-sm btn-primary" data-rf-ok="' + escapeHTML(r.id) + '" type="button">Accepter</button><button class="btn btn-sm" data-rf-no="' + escapeHTML(r.id) + '" type="button">Refuser</button></div></div>').join("") : emptyStateHTML("card", "Aucune demande en attente", "");
}
async function decideRefundApi(id, ok, note) {
  try { await KiffAPI.post("/admin/refunds/" + encodeURIComponent(id) + "/" + (ok ? "approve" : "reject"), note ? { note } : {}); showToast(ok ? "Remboursement accepté : billet invalidé." : "Demande refusée.", "success"); await loadApiFinance(); refresh(); return true; }
  catch (e) { showToast(apiErrorText(e), "error"); return false; }
}
function decideRefund(id, ok, note) {
  if (isApiMode()) return decideRefundApi(id, ok, note);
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
function refresh() { renderStats(); renderRevenueChart(); renderFinDonut(); renderTable(); renderSummary(); renderPaymentMethods(); renderRefunds(); renderPayouts(); renderWithdrawals(); }
whenReady(async () => {
  if (isApiMode()) await loadApiFinance();
  refresh();
  otpModal = bindModal(null, "otp-modal", "close-otp");
  document.getElementById("otp-form").addEventListener("submit", async e => {
    e.preventDefault(); const c = document.getElementById("otp-code").value.trim();
    if (!/^\d{6}$/.test(c)) return showToast("Saisissez le code à 6 chiffres.", "error");
    if (await payApi(otpId, c)) { otpModal.close(); await loadApiFinance(); refresh(); }
  });
  document.getElementById("fin-export").addEventListener("click", exportTransactions);
  refundModal = bindModal(null, "refund-modal", "close-refund");
  document.getElementById("refunds-list").addEventListener("click", e => {
    const ok = e.target.closest("[data-rf-ok]"), no = e.target.closest("[data-rf-no]");
    if (ok && confirm("Accepter le remboursement ? Le billet sera invalidé.")) decideRefund(ok.dataset.rfOk, true);
    if (no) { refundRej = no.dataset.rfNo; const r = isApiMode() ? apiRf.find(x => x.id === refundRej) : loadRefunds().find(x => x.id === refundRej); document.getElementById("refund-info").textContent = r ? (isApiMode() ? ((r.ticket && r.ticket.number) + " — " + ((r.user && r.user.name) || "")) : r.ticketNumber + " — " + r.ownerName) : ""; document.getElementById("refund-note").value = ""; refundModal.open(); }
  });
  document.getElementById("refund-form").addEventListener("submit", e => { e.preventDefault(); const n = document.getElementById("refund-note").value.trim(); if (n.length < 5) return showToast("Indiquez un motif.", "error"); const rr = decideRefund(refundRej, false, n); if (rr && rr.then) rr.then(ok => { if (ok) refundModal.close(); }); else refundModal.close(); });
  const wl = document.getElementById("withdrawals-list");
  if (wl) wl.addEventListener("click", e => {
    const ok = e.target.closest("[data-wd-ok]"), no = e.target.closest("[data-wd-no]");
    if (ok && confirm("Confirmez-vous avoir envoyé cet argent sur le Mobile Money de l'organisateur ?\n\nAucun argent n'est déplacé depuis cette page : elle enregistre le versement.")) decideWithdrawal(ok.dataset.wdOk, true);
    if (no && confirm("Refuser cette demande de retrait ?")) decideWithdrawal(no.dataset.wdNo, false);
  });
  document.getElementById("txn-search").addEventListener("input", () => { finPage = 1; renderTable(); });
  document.querySelectorAll("#rev-range-tabs button").forEach(b => b.addEventListener("click", () => { document.querySelectorAll("#rev-range-tabs button").forEach(x => x.classList.remove("active")); b.classList.add("active"); finRange = Number(b.dataset.range); renderRevenueChart(); }));
});
