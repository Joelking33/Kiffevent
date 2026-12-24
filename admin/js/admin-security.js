/**
 * KIFFEVENT ADMIN — admin-security.js (données réelles uniquement)
 * Aucune IP / géolocalisation fictive : seules les informations réellement
 * connues du navigateur et de l'état sont affichées.
 */
function logStatusBadge(st) { return st === "Succès" ? '<span class="badge badge-green">Succès</span>' : '<span class="badge badge-red">Échec</span>'; }
function ini(name) { return String(name).split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase(); }

/* Mode API : journal (GET /admin/activity), utilisateurs (GET /admin/users), commission (GET/PUT /admin/settings). */
let apiLogs = [], apiSecUsers = [], apiMe = null;
const SEC_TYPE = { CLIENT: "Client", ORGANIZER: "Organisateur", STAFF: "Staff", ADMIN: "Admin" };
async function loadApiSecurity() {
  try {
    const [lg, us, st] = await Promise.all([KiffAPI.get("/admin/activity?limit=100"), KiffAPI.get("/admin/users"), KiffAPI.get("/admin/settings")]);
    apiLogs = lg.logs.map(l => ({ date: fmtDateIso(l.createdAt), time: fmtTimeIso(l.createdAt), user: l.userName, action: l.action, details: l.details, device: l.device, status: l.ok ? "Succès" : "Échec" }));
    apiSecUsers = us.users.map(u => ({ name: u.name, type: SEC_TYPE[u.role] || u.role, status: u.status === "ACTIVE" ? "Actif" : "Suspendu", registered: fmtDateIso(u.createdAt) }));
    COMMISSION_RATE = st.commissionRate;
  } catch (e) { showToast(apiErrorText(e), "error"); }
}
function secLogs() { return isApiMode() ? apiLogs : loadAdminState().activityLog; }
function renderStats() {
  const s = loadAdminState();
  if (isApiMode()) {
    setText("sec-connected", 1); setText("sec-attempts", formatNumber(apiLogs.filter(l => l.status === "Échec").length)); setText("sec-alerts", "—"); setText("sec-sessions", 1);
    const l2 = document.querySelector("#sec-attempts") && document.querySelector("#sec-attempts").previousElementSibling; if (l2) l2.textContent = "Actions échouées (journal)";
    return;
  }
  setText("sec-connected", 1);
  setText("sec-attempts", formatNumber(s.activityLog.filter(l => l.action === "Scan").length));
  setText("sec-alerts", formatNumber(s.securityAlerts.length));
  setText("sec-sessions", 1);
  const lbl = document.querySelector("#sec-attempts") && document.querySelector("#sec-attempts").previousElementSibling;
  if (lbl) lbl.textContent = "Scans contrôlés";
}

function renderActivityLog() {
  const log = secLogs().slice(0, 10);
  document.getElementById("activity-log-body").innerHTML = log.length ? log.map(l => "<tr><td>" + escapeHTML(l.date) + '<div class="cu-sub">' + escapeHTML(l.time) + '</div></td><td><div class="cell-user"><div class="avatar" style="width:28px;height:28px;font-size:10px;">' + escapeHTML(ini(l.user)) + "</div>" + escapeHTML(l.user) + "</div></td><td>" + escapeHTML(l.action) + '</td><td class="cu-sub">' + escapeHTML(l.details) + '</td><td class="cu-sub">' + escapeHTML(l.device || "—") + "</td><td>" + logStatusBadge(l.status) + "</td></tr>").join("")
    : '<tr><td colspan="6" class="empty-cell">' + emptyStateHTML("clock", "Aucune activité enregistrée", "Le journal se remplit avec les actions réelles (création, scan, remboursement...).") + "</td></tr>";
}

function renderSessions() {
  const dev = currentDeviceLabel(); const mobile = /Android|iOS/.test(dev);
  document.getElementById("sessions-list").innerHTML = '<div class="session-row"><div class="sess-icon">' + icon(mobile ? "smartphone" : "desktop") + '</div><div><div class="sess-device">' + escapeHTML(dev) + '</div><div class="sess-loc">Cet appareil</div></div><div class="sess-right"><span class="badge badge-green">En ligne</span><div class="sess-time">Session actuelle</div></div></div>';
}

let secUserFilter = "Tous";
function renderSecUsers() {
  const users = isApiMode() ? apiSecUsers : loadAdminState().users;
  const cnt = t => t === "Tous" ? users.length : users.filter(u => u.type === t).length;
  document.querySelectorAll("#sec-user-tabs button").forEach(b => { const t = b.getAttribute("data-t"); b.textContent = (t === "Tous" ? "Tous" : t === "Client" ? "Clients" : t === "Organisateur" ? "Organisateurs" : "Staff") + " (" + cnt(t) + ")"; });
  const q = document.getElementById("sec-user-search").value.toLowerCase();
  const list = users.filter(u => (secUserFilter === "Tous" || u.type === secUserFilter) && u.name.toLowerCase().includes(q)).slice(0, 6);
  document.getElementById("sec-users-body").innerHTML = list.length ? list.map(u => '<tr><td><div class="cell-user"><div class="avatar" style="width:28px;height:28px;font-size:10px;">' + escapeHTML(ini(u.name)) + "</div>" + escapeHTML(u.name) + '</div></td><td><span class="badge badge-' + (u.type === "Client" ? "blue" : u.type === "Organisateur" ? "purple" : "green") + '">' + escapeHTML(u.type) + '</span></td><td><span class="badge ' + (u.status === "Actif" ? "badge-green" : "badge-red") + '">' + escapeHTML(u.status) + '</span></td><td class="cu-sub">' + escapeHTML(u.registered) + "</td></tr>").join("")
    : '<tr><td colspan="4" class="empty-cell">' + emptyStateHTML("users", "Pas d'utilisateur", "Aucun compte à afficher.") + "</td></tr>";
}

function renderPlatformSettings() {
  const items = [
    { icon: "chart", title: "Commissions", sub: "Taux appliqué aux paiements réussis (0 à 30 %)", extra: '<div style="display:flex;gap:8px;align-items:center;margin-top:8px"><input class="input" id="commission-input" type="number" min="0" max="30" step="0.5" value="' + (Math.round(COMMISSION_RATE * 1000) / 10) + '" style="width:90px" aria-label="Taux de commission en pourcent"> % <button class="btn btn-sm btn-primary" id="commission-save" type="button">Enregistrer</button></div>' },
    { icon: "card", title: "Moyens de paiement", sub: "Wave, Orange Money, MTN MoMo, Moov, carte, espèces" },
    { icon: "database", title: "Stockage des données", sub: isApiMode() ? "Base de données du serveur" : "Local au navigateur (backend à brancher)" },
    { icon: "qrcode", title: "Scanner de billets", sub: "Caméra requise : HTTPS ou localhost" },
  ];
  if (isApiMode()) items.push({ icon: "shield", title: "Double authentification", sub: apiMe && apiMe.mfaEnabled ? "Activée sur votre compte" : "Non activée sur votre compte", extra: apiMe && apiMe.mfaEnabled ? "" : '<div style="margin-top:8px"><a class="btn btn-sm btn-primary" href="double-authentification.html">Activer</a></div>' });
  document.getElementById("platform-settings").innerHTML = items.map(it => '<div class="settings-row"><div class="set-icon">' + icon(it.icon) + '</div><div><div class="set-title">' + escapeHTML(it.title) + '</div><div class="set-sub">' + escapeHTML(it.sub) + "</div>" + (it.extra || "") + "</div></div>").join("");
  const sv = document.getElementById("commission-save");
  if (sv) sv.addEventListener("click", () => {
    const pct = Number(document.getElementById("commission-input").value);
    if (!(pct >= 0 && pct <= 30)) return showToast("Le taux doit être compris entre 0 et 30 %.", "error");
    if (isApiMode()) {
      KiffAPI.put("/admin/settings", { commissionRate: pct / 100 }).then(async () => { COMMISSION_RATE = pct / 100; showToast("Commission mise à jour : " + pct + " %.", "success"); await loadApiSecurity(); refresh(); }, e => showToast(apiErrorText(e), "error"));
      return;
    }
    try { localStorage.setItem("kiffevent:settings", JSON.stringify({ commissionRate: pct / 100 })); } catch (_) { return showToast("Enregistrement impossible.", "error"); }
    COMMISSION_RATE = pct / 100;
    updateAdminState(s => { const p = nowParts(); s.activityLog.unshift({ user: (window.SpaceAuth && SpaceAuth.session() || {}).name || "Admin", action: "Configuration", details: "Commission fixée à " + pct + " %", device: "Espace admin", status: "Succès", date: p.date, time: p.time, iso: p.iso }); });
    showToast("Commission mise à jour : " + pct + " %.", "success"); refresh();
  });
}

function renderSecurityAlerts() {
  if (isApiMode()) { document.getElementById("security-alerts-list").innerHTML = emptyStateHTML("shield", "Alertes indisponibles", "Le serveur ne fournit pas encore de flux d'alertes de sécurité."); return; }
  const a = loadAdminState().securityAlerts;
  document.getElementById("security-alerts-list").innerHTML = a.length ? a.map(x => '<div class="alert-row"><div class="al-icon" style="background:var(--amber-bg);">' + icon("alert") + '</div><div><div class="al-title">' + escapeHTML(x.title) + '</div><div class="al-sub">' + escapeHTML(x.sub || "") + '</div></div><div class="al-time">' + timeAgo(x.iso) + "</div></div>").join("") : emptyStateHTML("shield", "Aucune alerte de sécurité", "Rien à signaler.");
}

function renderSecurityScore() {
  const s = loadAdminState();
  const secure = location.protocol === "https:" || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const checks = [
    { ok: s.securityAlerts.length === 0, ok_t: "Aucune alerte ouverte", ko_t: s.securityAlerts.length + " alerte(s) à traiter" },
    { ok: secure, ok_t: "Contexte sécurisé (caméra autorisée)", ko_t: "Contexte non sécurisé : HTTPS requis pour la caméra" },
    { ok: isApiMode(), ok_t: "Authentification serveur active", ko_t: "Authentification serveur : à brancher (backend)" },
    { ok: false, ok_t: "", ko_t: "Sauvegardes automatiques : à brancher (backend)" },
  ];
  if (isApiMode()) { checks.shift(); checks.push({ ok: !!(apiMe && apiMe.mfaEnabled), ok_t: "Double authentification activée sur votre compte", ko_t: "Double authentification non activée sur votre compte" }); }
  const okN = checks.filter(c => c.ok).length, pct = Math.round(okN / checks.length * 100);
  renderDonutChart(document.getElementById("security-donut"), null, { segments: [{ label: "OK", value: Math.max(okN, 0.0001), color: "#16A34A" }, { label: "À faire", value: checks.length - okN || 0.0001, color: "#E2E8F0" }], centerLabel: "contrôles", centerValue: okN + "/" + checks.length });
  document.getElementById("security-checklist").innerHTML = checks.map(c => '<li class="' + (c.ok ? "ok" : "warn") + '">' + escapeHTML(c.ok ? c.ok_t : c.ko_t) + "</li>").join("");
  const b = document.getElementById("security-badge"); b.textContent = pct + " %"; b.className = "badge " + (pct >= 75 ? "badge-green" : pct >= 50 ? "badge-amber" : "badge-red");
  setText("security-desc", "Évaluation basée sur l'état réel de la plateforme. Les contrôles serveur seront actifs avec le backend.");
}

function refresh() { renderStats(); renderActivityLog(); renderSessions(); renderSecUsers(); renderPlatformSettings(); renderSecurityAlerts(); renderSecurityScore(); }
whenReady(async () => {
  if (isApiMode()) { apiMe = SpaceAuth.session(); COMMISSION_RATE = 0.10; await loadApiSecurity(); }
  refresh();
  document.querySelectorAll("#sec-user-tabs button").forEach(btn => btn.addEventListener("click", () => {
    document.querySelectorAll("#sec-user-tabs button").forEach(b => b.classList.remove("active"));
    btn.classList.add("active"); secUserFilter = btn.getAttribute("data-t"); renderSecUsers();
  }));
  document.getElementById("sec-user-search").addEventListener("input", renderSecUsers);
});
