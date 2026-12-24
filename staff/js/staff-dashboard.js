/**
 * KIFFEVENT STAFF — staff-dashboard.js (données réelles uniquement)
 */
function ini(n) { return String(n || "?").split(" ").map(w => w[0]).slice(0, 2).join("").toUpperCase(); }

/* Mode API : GET /staff/events (événements assignés, compteurs scannés/total). */
let apiEvents = [];
function apiScans() { const total = apiEvents.reduce((n, e) => n + e.total, 0), validated = apiEvents.reduce((n, e) => n + e.scanned, 0); return { total, validated, remaining: total - validated, rejected: null }; }
function renderStats() {
  if (isApiMode()) { const a = apiScans(); setText("dash-expected", formatNumber(a.total)); setText("dash-checked", formatNumber(a.validated)); setText("dash-remaining", formatNumber(a.remaining)); setText("dash-rejected", "—"); return; }
  const s = loadAdminState().scans;
  setText("dash-expected", formatNumber(s.total)); setText("dash-checked", formatNumber(s.validated));
  setText("dash-remaining", formatNumber(s.remaining)); setText("dash-rejected", formatNumber(s.rejected));
}

function renderEvent() {
  if (isApiMode()) {
    const box = document.getElementById("staff-event-box"), info = document.getElementById("staff-event-info");
    if (!apiEvents.length) { box.innerHTML = emptyStateHTML("calendar", "Aucun événement assigné", "Votre organisateur doit vous affecter à un événement publié."); info.innerHTML = emptyStateHTML("info", "Pas d'événement", ""); return; }
    box.innerHTML = apiEvents.map(ev => { const pct = ev.total ? Math.round(ev.scanned / ev.total * 100) : 0;
      return '<div class="staff-event-card"><div class="se-thumb" style="background-image:linear-gradient(135deg,#1D4ED8,#60A5FA)"></div><div class="se-body"><div class="flex-between"><h4>' + escapeHTML(ev.title) + '</h4><span class="badge badge-green">Publié</span></div><div class="se-meta">' + icon("calendar") + escapeHTML(fmtDateIso(ev.startsAt) + " · " + fmtTimeIso(ev.startsAt)) + '</div><div class="se-meta">' + icon("mapPin") + escapeHTML(ev.place || "") + '</div><div class="se-progress"><div class="progress-bg"><div class="progress-fill" style="width:' + pct + '%"></div></div><span>' + pct + '%</span></div><div class="se-note">' + ev.scanned + " / " + ev.total + " billets contrôlés</div></div></div>"; }).join("");
    const f = apiEvents[0]; info.innerHTML = [["Lieu", f.place], ["Date", fmtDateIso(f.startsAt)]].filter(r => r[1]).map(r => '<div class="info-row"><span>' + r[0] + "</span><b>" + escapeHTML(r[1]) + "</b></div>").join("");
    return;
  }
  const st = loadAdminState(); const ev = st.currentEvent; const sc = st.scans;
  const box = document.getElementById("staff-event-box"); const info = document.getElementById("staff-event-info");
  if (!ev) {
    box.innerHTML = emptyStateHTML("calendar", "Aucun événement assigné", "L'administrateur doit définir l'événement actif.");
    info.innerHTML = emptyStateHTML("info", "Pas d'événement", ""); return;
  }
  const pct = sc.total ? Math.round(sc.validated / sc.total * 100) : 0;
  box.innerHTML = '<div class="staff-event-card"><div class="se-thumb" style="background-image:linear-gradient(135deg,#1D4ED8,#60A5FA)"></div><div class="se-body"><div class="flex-between"><h4>' + escapeHTML(ev.title) + '</h4><span class="badge badge-green">' + escapeHTML(ev.status || "Publié") + '</span></div>' +
    (ev.date ? '<div class="se-meta">' + icon("calendar") + escapeHTML(ev.date) + "</div>" : "") + (ev.location ? '<div class="se-meta">' + icon("mapPin") + escapeHTML(ev.location) + "</div>" : "") + (ev.organizer ? '<div class="se-meta">' + icon("building") + escapeHTML(ev.organizer) + "</div>" : "") +
    '<div class="se-progress"><div class="progress-bg"><div class="progress-fill" style="width:' + pct + '%"></div></div><span>' + pct + '%</span></div><div class="se-note">' + sc.validated + " / " + sc.total + " billets contrôlés</div></div></div>";
  const rows = [["Catégorie", ev.category], ["Lieu", ev.location], ["Date", ev.date], ["Organisateur", ev.organizer]].filter(r => r[1]);
  info.innerHTML = rows.map(r => '<div class="info-row"><span>' + r[0] + "</span><b>" + escapeHTML(r[1]) + "</b></div>").join("");
}

function renderLastValidations() {
  if (isApiMode()) { document.getElementById("last-validations-body").innerHTML = '<tr><td colspan="7" class="empty-cell">' + emptyStateHTML("qrcode", "Historique indisponible", "Le serveur ne fournit pas encore la liste des derniers billets contrôlés.") + "</td></tr>"; return; }
  const l = loadAdminState().lastScans.slice(0, 8); const body = document.getElementById("last-validations-body");
  body.innerHTML = l.length ? l.map((s, i) => "<tr><td>" + (i + 1) + '</td><td><div class="cell-user"><div class="avatar" style="width:30px;height:30px;font-size:10.5px;">' + escapeHTML(ini(s.name)) + "</div>" + escapeHTML(s.name || "Billet inconnu") + '</div></td><td class="badge-code">' + escapeHTML(s.ticketNo) + "</td><td>" + (s.type ? '<span class="badge badge-blue">' + escapeHTML(s.type) + "</span>" : "—") + "</td><td>" + (s.status === "Validé" ? '<span class="badge badge-green">Validé</span>' : '<span class="badge badge-red">Refusé</span>') + "</td><td>" + escapeHTML(s.time) + "</td><td></td></tr>").join("")
    : '<tr><td colspan="7" class="empty-cell">' + emptyStateHTML("qrcode", "Aucune validation", "Aucun billet n'a encore été scanné.") + "</td></tr>";
  if (typeof initTableScrollHints === "function") initTableScrollHints();
}

function renderProgress() {
  const s = isApiMode() ? apiScans() : loadAdminState().scans; const ring = document.getElementById("progress-donut"); const lg = document.getElementById("progress-legend");
  if (!s.total && !s.rejected) { ring.style.background = "#E2E8F0"; ring.innerHTML = '<div class="donut-hole"><div class="dh-value">0%</div><div class="dh-label">0 / 0</div></div>'; }
  else {
    const segs = [{ label: "Validés", value: s.validated, color: "#16A34A" }, { label: "Rejetés", value: s.rejected, color: "#DC2626" }, { label: "Restants", value: s.remaining, color: "#7C3AED" }].filter(x => x.value > 0);
    renderDonutChart(ring, null, { segments: segs, centerLabel: s.validated + " / " + s.total, centerValue: (s.total ? Math.round(s.validated / s.total * 100) : 0) + "%" });
  }
  lg.innerHTML = '<div class="prog-legend-row"><span class="status-dot green"></span>Validés<b>' + s.validated + '</b></div><div class="prog-legend-row"><span class="status-dot red"></span>Rejetés<b>' + (s.rejected == null ? "—" : s.rejected) + '</b></div><div class="prog-legend-row"><span class="status-dot purple"></span>Restants<b>' + s.remaining + "</b></div>";
}

whenReady(async () => {
  if (isApiMode()) { try { apiEvents = (await KiffAPI.get("/staff/events")).events; } catch (e) { if (e.status === 401) { location.href = "connexion.html"; return; } showToast(apiErrorText(e), "error"); } }
  renderStats(); renderEvent(); renderLastValidations(); renderProgress();
});
