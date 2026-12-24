/**
 * KIFFEVENT ADMIN — admin-dashboard.js (données réelles uniquement)
 */
/* Mode API : agrège GET /admin/finance, /admin/events, /admin/users et /admin/activity. */
let apiDash = { fin: null, events: [], users: [], logs: [] };
async function loadApiDash() {
  try {
    const [fin, ev, us, lg] = await Promise.all([KiffAPI.get("/admin/finance"), KiffAPI.get("/admin/events"), KiffAPI.get("/admin/users"), KiffAPI.get("/admin/activity?limit=5")]);
    apiDash = { fin, events: ev.events, users: us.users, logs: lg.logs };
  } catch (e) { showToast(apiErrorText(e), "error"); }
}
function lastNDaysSeries(state, n) {
  const labels = [], values = [], days = [];
  for (let i = n - 1; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push(d); }
  days.forEach(d => {
    const key = pad2(d.getDate()) + "/" + pad2(d.getMonth() + 1) + "/" + d.getFullYear();
    labels.push(pad2(d.getDate()) + "/" + pad2(d.getMonth() + 1));
    values.push(state.tickets.filter(t => t.date === key && t.status !== "REFUNDED").length);
  });
  return { labels, values };
}

function renderSalesChart(range) {
  const el = document.getElementById("sales-chart");
  if (isApiMode()) { el.innerHTML = emptyStateHTML("chart", "Courbe indisponible", "Le serveur ne fournit pas encore le détail des ventes par jour."); return; }
  const s = loadAdminState();
  if (!s.tickets.length) { el.innerHTML = emptyStateHTML("chart", "Aucune vente pour le moment", "Les ventes de billets apparaîtront ici dès la première commande."); return; }
  const n = Number(range) || 7;
  const ser = lastNDaysSeries(s, n);
  const step = Math.ceil(n / 12);
  renderLineChart(el, { labels: ser.labels.filter((_, i) => i % step === 0 || i === n - 1), values: ser.values, color: "#2E6BF0", tooltipLabel: formatNumber(ser.values[ser.values.length - 1]) + " billets" });
}

function renderRevenueDonut() {
  const ring = document.getElementById("revenue-donut"), legend = document.getElementById("revenue-legend");
  const s = loadAdminState(); const f = apiDash.fin;
  const t = isApiMode() ? { revenue: f ? f.gross : 0, commissions: f ? f.commission : 0 } : computeTotals(s);
  if (!t.revenue) { ring.style.background = "none"; ring.innerHTML = emptyStateHTML("wallet", "Aucun revenu", "La répartition s'affichera après le premier paiement."); legend.innerHTML = ""; return; }
  renderDonutChart(ring, legend, {
    segments: [
      { label: "Reversé aux organisateurs", value: t.revenue - t.commissions, color: "#2E6BF0" },
      { label: "Commissions KiffEvent", value: t.commissions, color: "#0D9488" },
    ],
    centerLabel: "FCFA", centerValue: formatNumber(t.revenue),
  });
}

function statusBadge(status) {
  const map = { "Publié": "green", "Brouillon": "amber", "Programmé": "purple", "Terminé": "gray", "Archivé": "gray", "Suspendu": "red", "Refusé": "red", "En attente": "purple" };
  return '<span class="badge badge-' + (map[status] || "gray") + '">' + escapeHTML(status) + "</span>";
}

function renderRecentEvents() {
  const s = loadAdminState(); const body = document.getElementById("recent-events-body");
  if (isApiMode()) {
    const lbl = e => e.status === "CANCELLED" ? "Archivé" : e.status === "SUSPENDED" ? "Suspendu" : e.reviewStatus === "REJECTED" ? "Refusé" : e.status === "DRAFT" ? "Brouillon" : e.reviewStatus === "APPROVED" ? (e.ended ? "Terminé" : "Publié") : "En attente";
    body.innerHTML = apiDash.events.length ? apiDash.events.slice(0, 5).map(e => '<tr><td><div class="ev-thumb" style="background-image:linear-gradient(135deg,#1D4ED8,#60A5FA)"></div></td><td class="ev-name-cell">' + escapeHTML(e.title) + "</td><td>" + escapeHTML(e.organizer && e.organizer.name || "—") + "</td><td>" + escapeHTML(fmtDateIso(e.startsAt)) + "</td><td>" + statusBadge(lbl(e)) + '</td><td class="row-actions"><a class="icon-action" href="evenements-contenus.html" title="Voir">' + icon("eye") + "</a></td></tr>").join("")
      : '<tr><td colspan="6" class="empty-cell">' + emptyStateHTML("calendar", "Pas d'événement", "Les événements créés par les organisateurs apparaîtront ici.") + "</td></tr>";
    return;
  }
  if (!s.currentEvent) { body.innerHTML = '<tr><td colspan="6" class="empty-cell">' + emptyStateHTML("calendar", "Pas d'événement", "Définissez un événement depuis « Événements & contenus ».") + "</td></tr>"; return; }
  const e = s.currentEvent;
  body.innerHTML = '<tr><td><div class="ev-thumb" style="background-image:linear-gradient(135deg,#1D4ED8,#60A5FA)"></div></td><td class="ev-name-cell">' + escapeHTML(e.title) + "</td><td>" + escapeHTML(e.organizer || "—") + "</td><td>" + escapeHTML(e.date || "—") + "</td><td>" + statusBadge(e.status) + '</td><td class="row-actions"><a class="icon-action" href="evenements-contenus.html" title="Voir">' + icon("eye") + "</a></td></tr>";
}

const ORG_COLORS = ["#2E6BF0", "#7C3AED", "#0D9488", "#F59E0B", "#DC2626"];
function renderTopOrganizers() {
  const s = loadAdminState(); const el = document.getElementById("top-organizers-list");
  const orgs = isApiMode() ? apiDash.users.filter(u => u.role === "ORGANIZER").map(u => ({ name: u.company || u.name, email: u.email })) : s.users.filter(u => u.type === "Organisateur");
  if (!orgs.length) { el.innerHTML = emptyStateHTML("briefcase", "Pas d'organisateur", "Les organisateurs créés apparaîtront ici."); return; }
  const rev = !isApiMode() && s.currentEvent && s.currentEvent.organizer ? computeTotals(s).revenue : 0;
  el.innerHTML = orgs.slice(0, 5).map((o, i) => {
    const isRef = !isApiMode() && s.currentEvent && s.currentEvent.organizer && s.currentEvent.organizer.toLowerCase() === o.name.toLowerCase();
    return '<div class="org-row"><span class="rank-badge">' + (i + 1) + '</span><div class="org-logo" style="background:' + ORG_COLORS[i % 5] + '">' + escapeHTML(o.name.slice(0, 2).toUpperCase()) + '</div><div><div class="o-name">' + escapeHTML(o.name) + '</div><div class="o-sub">' + escapeHTML(o.email || "—") + '</div></div><div class="o-amount">' + (isApiMode() ? "" : formatFCFA(isRef ? rev : 0)) + "</div></div>";
  }).join("");
}

function renderRecentActivity() {
  const s = loadAdminState(); const el = document.getElementById("recent-activity-list");
  if (isApiMode()) s.activityLog = apiDash.logs.map(l => ({ action: l.action, details: l.details, iso: l.createdAt }));
  if (!s.activityLog.length) { el.innerHTML = emptyStateHTML("clock", "Aucune activité", "Les actions réalisées sur la plateforme seront listées ici."); return; }
  const ic = { Création: "user", Billet: "ticket", Événement: "calendar", Remboursement: "refund", Scan: "qrcode", Modération: "shield" };
  el.innerHTML = s.activityLog.slice(0, 5).map(a => '<div class="list-card-item"><div class="lci-icon" style="background:var(--blue-100);">' + icon(ic[a.action] || "info") + '</div><div><div class="lci-title">' + escapeHTML(a.action) + '</div><div class="lci-sub">' + escapeHTML(a.details) + '</div></div><div class="lci-time">' + timeAgo(a.iso) + "</div></div>").join("");
}

function renderAlerts() {
  const s = loadAdminState(); const el = document.getElementById("alerts-list");
  if (isApiMode()) { el.innerHTML = emptyStateHTML("shield", "Alertes indisponibles", "Le serveur ne fournit pas encore de flux d'alertes de sécurité."); return; }
  if (!s.securityAlerts.length) { el.innerHTML = emptyStateHTML("shield", "Aucune alerte", "Aucun incident de sécurité enregistré."); return; }
  el.innerHTML = s.securityAlerts.slice(0, 4).map(a => '<div class="list-card-item"><div class="lci-icon" style="background:var(--amber-bg);">' + icon("alert") + '</div><div><div class="lci-title">' + escapeHTML(a.title) + '</div><div class="lci-sub">' + escapeHTML(a.sub || "") + '</div></div><div class="lci-time">' + timeAgo(a.iso) + "</div></div>").join("");
}

function renderStats() {
  if (isApiMode()) {
    const f = apiDash.fin || { gross: 0, sales: 0 };
    setText("stat-users", formatNumber(apiDash.users.length)); setText("stat-events", formatNumber(apiDash.events.length));
    setText("stat-tickets", formatNumber(f.sales)); setText("stat-revenue", formatFCFA(f.gross));
    document.querySelectorAll("[data-notif-count]").forEach(n => { n.style.display = "none"; });
    return;
  }
  const s = loadAdminState(); const t = computeTotals(s);
  setText("stat-users", formatNumber(s.users.length));
  setText("stat-events", formatNumber(s.currentEvent ? 1 : 0));
  setText("stat-tickets", formatNumber(t.ticketsSold));
  setText("stat-revenue", formatFCFA(t.revenue));
  document.querySelectorAll("[data-notif-count]").forEach(n => { n.textContent = s.securityAlerts.length; n.style.display = s.securityAlerts.length ? "" : "none"; });
}

whenReady(async () => {
  if (isApiMode()) await loadApiDash();
  renderStats(); renderSalesChart(7); renderRevenueDonut(); renderRecentEvents(); renderTopOrganizers(); renderRecentActivity(); renderAlerts();
  document.querySelectorAll("#sales-range-tabs button").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#sales-range-tabs button").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      renderSalesChart(btn.getAttribute("data-range"));
    });
  });
});
