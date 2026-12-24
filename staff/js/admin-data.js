/**
 * KIFFEVENT — admin-data.js
 * Couche de données RÉELLES partagée par Admin et Staff (même origine).
 * Aucune donnée fictive : l'état par défaut est vide. Tout ce qui s'affiche
 * provient de ce qui a été saisi (utilisateurs, événement, billets, scans).
 * Persistance : localStorage (le backend Node/Prisma remplacera ce module).
 */
const ADMIN_STORAGE_KEY = "kiffevent_admin_state_v2";
// Taux de commission : réglable par l'admin (page Sécurité & configuration), 10 % par défaut. Stocké dans kiffevent:settings.
let COMMISSION_RATE = (function () { try { const v = Number(JSON.parse(localStorage.getItem("kiffevent:settings") || "{}").commissionRate); return v >= 0 && v <= 0.3 ? v : 0.10; } catch (_) { return 0.10; } })();

function formatFCFA(n) { return Number(n || 0).toLocaleString("fr-FR").replace(/[  ]/g, " ") + " FCFA"; }
function formatNumber(n) { return Number(n || 0).toLocaleString("fr-FR").replace(/[  ]/g, " "); }
function escapeHTML(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function pad2(n) { return String(n).padStart(2, "0"); }
function nowParts() {
  const d = new Date();
  return {
    iso: d.toISOString(),
    date: pad2(d.getDate()) + "/" + pad2(d.getMonth() + 1) + "/" + d.getFullYear(),
    time: pad2(d.getHours()) + ":" + pad2(d.getMinutes()),
  };
}
function timeAgo(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "à l'instant";
  if (s < 3600) return "il y a " + Math.floor(s / 60) + " min";
  if (s < 86400) return "il y a " + Math.floor(s / 3600) + " h";
  return "il y a " + Math.floor(s / 86400) + " j";
}

function defaultState() {
  return {
    users: [], tickets: [], transactions: [], activityLog: [],
    scans: { validated: 0, rejected: 0, remaining: 0, total: 0 },
    lastScans: [], currentEvent: null, securityAlerts: [],
  };
}
function loadAdminState() {
  try {
    const raw = localStorage.getItem(ADMIN_STORAGE_KEY);
    if (!raw) return defaultState();
    return Object.assign(defaultState(), JSON.parse(raw));
  } catch (e) { return defaultState(); }
}
function saveAdminState(state) {
  try { localStorage.setItem(ADMIN_STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* stockage indisponible */ }
}
function updateAdminState(mutator) { const s = loadAdminState(); mutator(s); saveAdminState(s); return s; }

function currentDeviceLabel() {
  const ua = navigator.userAgent || "";
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad/i.test(ua) ? "iOS" : /Windows/i.test(ua) ? "Windows" : /Mac/i.test(ua) ? "macOS" : /Linux/i.test(ua) ? "Linux" : "Appareil";
  const br = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Navigateur";
  return os + " - " + br;
}

function logActivity(state, e) {
  const p = nowParts();
  state.activityLog.unshift({ user: e.user || "Admin", action: e.action, details: e.details || "", device: currentDeviceLabel(), status: e.status || "Succès", date: p.date, time: p.time, iso: p.iso });
  if (state.activityLog.length > 200) state.activityLog.length = 200;
}

/* ---------------- Utilisateurs ---------------- */
function addUser(u) {
  return updateAdminState(s => {
    const p = nowParts();
    s.users.unshift({
      id: "U" + Date.now().toString(36) + Math.floor(Math.random() * 99),
      name: u.name.trim(), email: (u.email || "").trim(), phone: (u.phone || "").trim(),
      type: u.type || "Client", status: "Actif", registered: p.date, iso: p.iso,
    });
    logActivity(s, { action: "Création", details: "Nouvel utilisateur : " + u.name.trim() + " (" + (u.type || "Client") + ")" });
  });
}
function setUserStatus(id, status) {
  return updateAdminState(s => {
    const u = s.users.find(x => x.id === id);
    if (!u) return;
    u.status = status;
    logActivity(s, { action: "Modération", details: u.name + " : " + status });
  });
}

/* ---------------- Événement actif ---------------- */
function setCurrentEvent(evt) {
  return updateAdminState(s => {
    s.currentEvent = Object.assign({ createdIso: nowParts().iso, status: "Publié" }, evt);
    logActivity(s, { action: "Événement", details: "Événement défini : " + evt.title });
  });
}

/* ---------------- Billets ---------------- */
function genTicketNumber() {
  const d = new Date();
  const ymd = d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate());
  const s = loadAdminState();
  let n = s.tickets.filter(t => t.number.indexOf("KEV-" + ymd) === 0).length + 1;
  let num;
  do { num = "KEV-" + ymd + "-" + String(n++).padStart(4, "0"); } while (s.tickets.some(t => t.number === num));
  return num;
}
function addTicket(t) {
  let created = null;
  updateAdminState(s => {
    const p = nowParts();
    const price = Math.max(0, Number(t.price) || 0);
    const number = genTicketNumber();
    created = {
      number, eventTitle: t.eventTitle, participantName: t.participantName.trim(),
      ticketType: t.ticketType || "Standard", price, method: t.method || "Espèces",
      status: "VALID", date: p.date, time: p.time, iso: p.iso, usedAt: null, usedBy: null,
    };
    s.tickets.unshift(created);
    s.scans.total = s.tickets.filter(x => x.status !== "REFUNDED").length;
    s.scans.remaining = s.tickets.filter(x => x.status === "VALID").length;
    if (price > 0) {
      s.transactions.unshift({
        ref: "#" + number, ticketNumber: number, eventTitle: t.eventTitle, participantName: created.participantName,
        amount: price, method: created.method, status: "Réussi", date: p.date, time: p.time, iso: p.iso,
      });
    }
    logActivity(s, { action: "Billet", details: "Billet " + number + " créé pour " + created.participantName });
  });
  return created;
}
function refundTicket(number) {
  return updateAdminState(s => {
    const t = s.tickets.find(x => x.number === number);
    if (!t || t.status === "REFUNDED") return;
    t.status = "REFUNDED";
    const tr = s.transactions.find(x => x.ticketNumber === number);
    if (tr) tr.status = "Remboursé";
    s.scans.total = s.tickets.filter(x => x.status !== "REFUNDED").length;
    s.scans.remaining = s.tickets.filter(x => x.status === "VALID").length;
    logActivity(s, { action: "Remboursement", details: "Billet " + number + " remboursé" });
  });
}
function findTicket(number, state) {
  const s = state || loadAdminState();
  const key = String(number || "").trim().toUpperCase();
  return s.tickets.find(t => t.number.toUpperCase() === key) || null;
}

/* ---------------- Validation (Staff) ---------------- */
function validateScannedTicket(rawText, staffName, allowedEventIds) {
  const staff = staffName || "Staff";
  let out = { result: "NOT_FOUND", code: String(rawText || "").trim() };
  updateAdminState(s => {
    const p = nowParts();
    const t = findTicket(out.code, s);
    const pushLast = (status) => {
      s.lastScans.unshift({ ticketNo: out.code, name: t ? t.participantName : null, type: t ? t.ticketType : null, status, time: p.time, iso: p.iso });
      if (s.lastScans.length > 50) s.lastScans.length = 50;
    };
    if (t && t.status !== "REFUNDED" && allowedEventIds && allowedEventIds.length && allowedEventIds.indexOf(t.eventId) < 0) {
      s.scans.rejected++; pushLast("Refusé");
      logActivity(s, { user: staff, action: "Scan", details: "Billet d'un autre événement : " + t.number + " (" + t.eventTitle + ")", status: "Échec" });
      out = { result: "WRONG_EVENT", code: t.number, ticket: Object.assign({}, t) };
    } else if (!t || t.status === "REFUNDED") {
      s.scans.rejected++; pushLast("Refusé");
      logActivity(s, { user: staff, action: "Scan", details: "Billet introuvable ou remboursé : " + out.code, status: "Échec" });
      out = { result: "NOT_FOUND", code: out.code, ticket: t || null };
    } else if (t.status === "USED") {
      s.scans.rejected++; pushLast("Refusé");
      logActivity(s, { user: staff, action: "Scan", details: "Billet déjà utilisé : " + t.number, status: "Échec" });
      out = { result: "ALREADY_USED", code: t.number, ticket: Object.assign({}, t) };
    } else {
      t.status = "USED"; t.usedAt = p.time; t.usedAtIso = p.iso; t.usedBy = staff;
      s.scans.validated++;
      s.scans.remaining = s.tickets.filter(x => x.status === "VALID").length;
      pushLast("Validé");
      logActivity(s, { user: staff, action: "Scan", details: "Billet validé : " + t.number });
      out = { result: "VALID", code: t.number, ticket: Object.assign({}, t) };
    }
  });
  return out;
}

/* ---------------- Calculs ---------------- */
function computeTotals(state) {
  const s = state || loadAdminState();
  const paid = s.transactions.filter(t => t.status === "Réussi");
  const refunded = s.transactions.filter(t => t.status === "Remboursé");
  const revenue = paid.reduce((a, t) => a + t.amount, 0);
  const refunds = refunded.reduce((a, t) => a + t.amount, 0);
  return {
    revenue, refunds, commissions: Math.round(revenue * COMMISSION_RATE),
    paidCount: paid.length, refundCount: refunded.length,
    ticketsSold: s.tickets.filter(t => t.status !== "REFUNDED").length,
    gross: revenue + refunds,
  };
}

/* ---------------- Mode API : aides communes ---------------- */
function isApiMode() { return !!(window.KiffAPI && KiffAPI.isApi()); }
/* Exécute fn quand la page est prête ; en mode API, seulement après confirmation de session par le serveur. */
function whenReady(fn) {
  const go = () => { if (isApiMode() && window.SpaceAuth && SpaceAuth.ready) SpaceAuth.ready.then(fn); else fn(); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", go); else go();
}
function fmtDateIso(iso) { if (!iso) return "—"; const d = new Date(iso); return isNaN(d) ? "—" : pad2(d.getDate()) + "/" + pad2(d.getMonth() + 1) + "/" + d.getFullYear(); }
function fmtTimeIso(iso) { if (!iso) return ""; const d = new Date(iso); return isNaN(d) ? "" : pad2(d.getHours()) + ":" + pad2(d.getMinutes()); }
function apiErrorText(e) { return (e && e.message) || "Une erreur est survenue."; }

/* ---------------- UI utilitaires ---------------- */
function showToast(message, type) {
  let wrap = document.querySelector(".toast-wrap");
  if (!wrap) { wrap = document.createElement("div"); wrap.className = "toast-wrap"; document.body.appendChild(wrap); }
  const toast = document.createElement("div");
  toast.className = "toast" + (type ? " " + type : "");
  toast.textContent = message;
  wrap.appendChild(toast);
  setTimeout(() => toast.remove(), 3200);
}
function emptyStateHTML(iconName, title, sub) {
  const ic = (typeof icon === "function") ? icon(iconName) : "";
  return '<div class="empty-state"><div class="empty-ic">' + ic + '</div><div class="empty-title">' + escapeHTML(title) + '</div>' +
    (sub ? '<div class="empty-sub">' + escapeHTML(sub) + '</div>' : "") + '</div>';
}
function setText(id, v) { const el = document.getElementById(id); if (el) el.textContent = v; }
function bindModal(openBtn, modalId, closeId) {
  const m = document.getElementById(modalId);
  if (!m) return null;
  const open = () => m.classList.add("open");
  const close = () => m.classList.remove("open");
  if (openBtn) openBtn.addEventListener("click", open);
  const c = document.getElementById(closeId);
  if (c) c.addEventListener("click", close);
  m.addEventListener("click", e => { if (e.target === m) close(); });
  return { open, close };
}
