/**
 * KIFFEVENT ADMIN — admin-events.js (données réelles)
 * Lit les événements créés par les organisateurs (kiffevent:createdEvents) et gère leur validation :
 *   PUBLISHED + reviewStatus PENDING  → à valider
 *   PUBLISHED + reviewStatus APPROVED → visible côté client
 * Champs écrits par l'admin : reviewStatus, rejectReason, reviewedAt, reviewedBy, status (SUSPENDED).
 */
const EVENTS_KEY = "kiffevent:createdEvents";
let tab = "tous", rejectId = null, rejectModal = null;

/* Mode API : les événements viennent de GET /admin/events (cache mémoire, jamais de localStorage). */
let apiEvents = [], apiTotals = { sold: null, revenue: null };
function fromApi(e) { return { id: e.id, title: e.title, cat: e.category, organizer: { name: e.organizer && e.organizer.name }, place: e.place, city: e.city, image: e.imageUrl, status: e.status, reviewStatus: e.reviewStatus, rejectReason: e.rejectReason, startsAt: e.startsAt, ended: !!e.ended }; }
async function loadApi() {
  try {
    const [ev, fin] = await Promise.all([KiffAPI.get("/admin/events"), KiffAPI.get("/admin/finance")]);
    apiEvents = ev.events.map(fromApi); apiTotals = { sold: fin.sales, revenue: fin.gross };
  } catch (e) { showToast(apiErrorText(e), "error"); }
}
function loadEvents() { if (isApiMode()) return apiEvents.slice(); try { return JSON.parse(localStorage.getItem(EVENTS_KEY) || "[]"); } catch (_) { return []; } }
function saveEvents(list) { try { localStorage.setItem(EVENTS_KEY, JSON.stringify(list)); return true; } catch (_) { return false; } }
function evStart(e) {
  if (e.startsAt) return new Date(e.startsAt).getTime();
  const p = e.dateISO.split("-"), t = /(\d{1,2})h(\d{2})?/.exec(e.time || "") || [];
  return new Date(+p[0], +p[1] - 1, +p[2], +t[1] || 0, +t[2] || 0).getTime();
}
function evState(e) {
  if (e.status === "CANCELLED") return { key: "CANCELLED", label: "Annulé", color: "gray" };
  if (e.status === "SUSPENDED") return { key: "SUSPENDED", label: "Suspendu", color: "red" };
  if (e.reviewStatus === "REJECTED") return { key: "REJECTED", label: "Refusé", color: "red" };    // le serveur repasse un événement refusé en brouillon : « Refusé » prime
  if (e.status === "DRAFT") return { key: "DRAFT", label: "Brouillon", color: "amber" };
  if (e.reviewStatus !== "APPROVED") return { key: "PENDING", label: "En attente", color: "purple" };
  if (e.ended || Date.now() > evStart(e) + 8 * 3600e3) return { key: "ENDED", label: "Terminé", color: "gray" };
  return { key: "LIVE", label: "Publié", color: "green" };
}
function evDate(e) { if (e.startsAt) return fmtDateIso(e.startsAt) + " · " + fmtTimeIso(e.startsAt); const p = e.dateISO.split("-"); return p[2] + "/" + p[1] + "/" + p[0] + " · " + (e.time || ""); }
function sales() {
  if (isApiMode()) return {};
  const s = loadAdminState(), per = {};
  const nums = {};
  s.tickets.forEach(t => { if (t.eventId) { const p = per[t.eventId] = per[t.eventId] || { sold: 0, revenue: 0 }; if (t.status !== "REFUNDED") p.sold++; nums[t.number] = t.eventId; } });
  s.transactions.forEach(x => { const id = nums[x.ticketNumber]; if (id && x.status === "Réussi") per[id].revenue += x.amount; });
  return per;
}
/* URL d'image sûre pour un style CSS : http(s) uniquement, caractères spéciaux encodés. */
function cssImg(u) { u = String(u || ""); return /^https?:\/\//i.test(u) ? u.replace(/[\s'"()\\]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")) : ""; }
function evBadge(st) { return '<span class="badge badge-' + st.color + '">' + st.label + "</span>"; }

function renderStats() {
  const list = loadEvents(), per = sales();
  setText("events-total", list.length);
  setText("events-active", list.filter(e => evState(e).key === "LIVE").length);
  setText("events-participants", formatNumber(isApiMode() ? apiTotals.sold : Object.values(per).reduce((n, p) => n + p.sold, 0)));
  setText("events-revenue", formatFCFA(isApiMode() ? apiTotals.revenue : Object.values(per).reduce((n, p) => n + p.revenue, 0)));
  const pend = list.filter(e => evState(e).key === "PENDING").length, b = document.getElementById("pending-count");
  b.hidden = !pend; b.textContent = pend;
}

function renderEventsTable() {
  const q = document.getElementById("event-search").value.toLowerCase();
  const cat = document.getElementById("category-filter").value;
  const st = document.getElementById("event-status-filter").value;
  const all = loadEvents().sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  const list = all.filter(e => {
    const s = evState(e);
    return (!q || (e.title + " " + (e.organizer && e.organizer.name)).toLowerCase().includes(q)) && (cat === "all" || e.cat === cat) &&
      (st === "all" || s.key === st) && (tab !== "avalider" || s.key === "PENDING");
  });
  const body = document.getElementById("events-table-body");
  body.innerHTML = list.length ? list.map(e => {
    const s = evState(e), org = e.organizer && e.organizer.name || e.organizerEmail || "—";
    const acts = [];
    if (s.key === "PENDING") {
      acts.push('<button class="btn btn-primary btn-sm" data-act="approve" data-id="' + escapeHTML(e.id) + '">Valider</button>');
      acts.push('<button class="btn btn-sm" data-act="reject" data-id="' + escapeHTML(e.id) + '">Refuser</button>');
    }
    if (s.key === "LIVE") acts.push('<button class="btn btn-sm" data-act="suspend" data-id="' + escapeHTML(e.id) + '">Suspendre</button>');
    if (s.key === "SUSPENDED") acts.push('<button class="btn btn-sm" data-act="resume" data-id="' + escapeHTML(e.id) + '">Réactiver</button>');
    if (s.key === "LIVE" || s.key === "ENDED") acts.push('<a class="btn btn-sm" target="_blank" rel="noopener" href="../client/evenement.html?id=' + encodeURIComponent(e.id) + '">Voir</a>');
    return '<tr><td></td><td><div class="cell-user"><div class="ev-thumb-lg" style="background-image:url(\'' + escapeHTML(cssImg(e.image)) + '\');background-size:cover;background-position:center"></div><div><div class="ev-name-cell">' + escapeHTML(e.title) + "</div>" +
      (e.reviewStatus === "REJECTED" && e.rejectReason ? '<div class="se-sub">Motif : ' + escapeHTML(e.rejectReason) + "</div>" : "") + '</div></div></td><td><span class="badge badge-blue">' + escapeHTML(e.cat || "—") + "</span></td><td>" + escapeHTML(org) + "</td><td>" + escapeHTML(evDate(e)) + "</td><td>" + escapeHTML([e.place, e.city].filter(Boolean).join(", ") || "—") + "</td><td>" + evBadge(s) + '</td><td class="row-actions" style="display:flex;gap:6px;flex-wrap:wrap">' + acts.join("") + "</td></tr>";
  }).join("") : '<tr><td colspan="8" class="empty-cell">' + (all.length ? emptyStateHTML("search", "Aucun résultat", "Aucun événement ne correspond à ce filtre.") : emptyStateHTML("calendar", "Pas d'événement", "Les événements créés par les organisateurs apparaîtront ici pour validation.")) + "</td></tr>";
  document.getElementById("pagination-info").textContent = list.length + " événement" + (list.length > 1 ? "s" : "");
  document.getElementById("pagination-pages").innerHTML = "";
}

function renderCategories() {
  const sel = document.getElementById("category-filter"), list = loadEvents(), cats = {};
  list.forEach(e => { cats[e.cat || "Autres"] = (cats[e.cat || "Autres"] || 0) + 1; });
  const keep = sel.value; sel.innerHTML = '<option value="all">Toutes catégories</option>' + Object.keys(cats).sort().map(c => "<option>" + escapeHTML(c) + "</option>").join(""); sel.value = cats[keep] ? keep : "all";
  const el = document.getElementById("categories-list");
  el.innerHTML = Object.keys(cats).length ? Object.keys(cats).sort((a, b) => cats[b] - cats[a]).map(c => '<div class="cat-row"><div class="cat-dot" style="background:#2E6BF0">' + icon("tag") + '</div><div class="cat-name">' + escapeHTML(c) + '</div><div class="cat-count">' + cats[c] + "</div></div>").join("") : emptyStateHTML("tag", "Aucune catégorie", "Elles apparaissent avec les événements.");
}

function renderSide() {
  const el = document.getElementById("recent-events-side"), list = loadEvents().sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || "")).slice(0, 4);
  el.innerHTML = list.length ? list.map(e => '<div class="side-event-row"><div class="thumb" style="background-image:url(\'' + escapeHTML(cssImg(e.image)) + '\');background-size:cover"></div><div><div class="se-name">' + escapeHTML(e.title) + '</div><div class="se-sub">' + escapeHTML(evDate(e)) + " · " + evState(e).label + "</div></div></div>").join("") : emptyStateHTML("calendar", "Aucun événement", "");
}

function logAdmin(action, details) {
  if (isApiMode()) return;                       // le journal est tenu par le serveur
  const me = window.SpaceAuth && SpaceAuth.session();
  updateAdminState(s => { const p = nowParts(); s.activityLog.unshift({ user: me ? me.name : "Admin", action, details, device: "Espace admin", status: "Succès", date: p.date, time: p.time, iso: p.iso }); });
}
async function mutateApi(id, act, body, msg) {
  try { await KiffAPI.post("/admin/events/" + encodeURIComponent(id) + "/" + act, body || {}); showToast(msg, "success"); await loadApi(); refresh(); return true; }
  catch (e) { showToast(apiErrorText(e), "error"); return false; }
}
function mutate(id, fn, msg, logText) {
  const list = loadEvents(), e = list.find(x => x.id === id); if (!e) return;
  fn(e); e.reviewedAt = new Date().toISOString(); const me = window.SpaceAuth && SpaceAuth.session(); e.reviewedBy = me ? me.email : "";
  if (!saveEvents(list)) return showToast("Enregistrement impossible.", "error");
  logAdmin(logText, e.title); showToast(msg, "success"); refresh();
}
function refresh() { renderStats(); renderCategories(); renderEventsTable(); renderSide(); }

whenReady(async () => {
  if (isApiMode()) await loadApi();
  refresh();
  rejectModal = bindModal(null, "reject-modal", "close-reject");
  ["event-search", "category-filter", "event-status-filter"].forEach(id => { const el = document.getElementById(id); el.addEventListener("input", renderEventsTable); el.addEventListener("change", renderEventsTable); });
  document.querySelectorAll("#content-tabs button").forEach(b => b.addEventListener("click", () => {
    document.querySelectorAll("#content-tabs button").forEach(x => x.classList.toggle("active", x === b)); tab = b.dataset.tab; renderEventsTable();
  }));
  document.getElementById("events-table-body").addEventListener("click", ev => {
    const b = ev.target.closest("[data-act]"); if (!b) return; const id = b.dataset.id, act = b.dataset.act;
    if (isApiMode()) {
      if (act === "approve") mutateApi(id, "approve", {}, "Événement validé : il est en vente.");
      if (act === "suspend" && confirm("Suspendre cet événement ? Il disparaît du site (les billets déjà vendus restent valables).")) mutateApi(id, "suspend", {}, "Événement suspendu.");
      if (act === "resume") mutateApi(id, "resume", {}, "Événement réactivé.");
      if (act === "reject") { rejectId = id; document.getElementById("reject-title").textContent = (loadEvents().find(e => e.id === id) || {}).title || ""; document.getElementById("reject-reason").value = ""; rejectModal.open(); }
      return;
    }
    if (act === "approve") mutate(id, e => { e.reviewStatus = "APPROVED"; e.status = "PUBLISHED"; e.rejectReason = ""; }, "Événement validé : il est en vente.", "Événement validé");
    if (act === "suspend") { if (confirm("Suspendre cet événement ? Il disparaît du site (les billets déjà vendus restent valables).")) mutate(id, e => { e.status = "SUSPENDED"; }, "Événement suspendu.", "Événement suspendu"); }
    if (act === "resume") mutate(id, e => { e.status = "PUBLISHED"; }, "Événement réactivé.", "Événement réactivé");
    if (act === "reject") { rejectId = id; document.getElementById("reject-title").textContent = (loadEvents().find(e => e.id === id) || {}).title || ""; document.getElementById("reject-reason").value = ""; rejectModal.open(); }
  });
  document.getElementById("reject-form").addEventListener("submit", ev => {
    ev.preventDefault(); const reason = document.getElementById("reject-reason").value.trim();
    if (reason.length < 5) return showToast("Indiquez un motif (5 caractères minimum).", "error");
    if (isApiMode()) { mutateApi(rejectId, "reject", { reason }, "Événement refusé.").then(ok => { if (ok) rejectModal.close(); }); return; }
    mutate(rejectId, e => { e.reviewStatus = "REJECTED"; e.rejectReason = reason; }, "Événement refusé.", "Événement refusé"); rejectModal.close();
  });
  if (!isApiMode()) window.addEventListener("storage", refresh);
});
