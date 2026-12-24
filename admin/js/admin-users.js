/**
 * KIFFEVENT ADMIN — admin-users.js (données réelles uniquement)
 */
let activeType = "Tous";
let currentPage = 1;
const PAGE_SIZE = 8;
const AVATAR_COLORS = ["#2E6BF0", "#7C3AED", "#0D9488", "#F59E0B", "#DC2626", "#0EA5E9"];
let addModal = null;

/* Mode API : GET /admin/users (200 plus récents), jamais de localStorage. */
let apiUsers = [];
const API_TYPE = { CLIENT: "Client", ORGANIZER: "Organisateur", STAFF: "Staff", ADMIN: "Admin" };
function fromApiUser(u) { return { id: u.id, name: u.name, email: u.email, phone: u.phone, type: API_TYPE[u.role] || u.role, role: u.role, status: u.status === "ACTIVE" ? "Actif" : "Suspendu", verified: !!u.verified, company: u.company, registered: fmtDateIso(u.createdAt), iso: u.createdAt }; }
async function loadApiUsers() { try { apiUsers = (await KiffAPI.get("/admin/users")).users.map(fromApiUser); } catch (e) { showToast(apiErrorText(e), "error"); } }
function allUsers() { return isApiMode() ? apiUsers : loadAdminState().users; }
function typeBadge(type) { const map = { Client: "blue", Organisateur: "purple", Staff: "green" }; return '<span class="badge badge-' + (map[type] || "gray") + '">' + escapeHTML(type) + "</span>"; }
function statusBadgeUser(st) { return st === "Actif" ? '<span class="badge badge-green">Actif</span>' : '<span class="badge badge-red">Suspendu</span>'; }
function initials(name) { return name.split(" ").map(w => w[0]).slice(0, 2).join("").toUpperCase(); }

function getFiltered() {
  const q = document.getElementById("user-search").value.toLowerCase();
  const sf = document.getElementById("status-filter").value;
  return allUsers().filter(u => {
    const tab = activeType === "Tous" || (activeType === "Suspendu" ? u.status === "Suspendu" : u.type === activeType);
    const mq = !q || u.name.toLowerCase().includes(q) || (u.email || "").toLowerCase().includes(q);
    return tab && mq && (sf === "all" || u.status === sf);
  });
}

function renderStats() {
  const u = allUsers();
  setText("users-clients", formatNumber(u.filter(x => x.type === "Client").length));
  setText("users-organizers", formatNumber(u.filter(x => x.type === "Organisateur").length));
  setText("users-staff", formatNumber(u.filter(x => x.type === "Staff").length));
  setText("users-suspended", formatNumber(u.filter(x => x.status === "Suspendu").length));
}

function renderTable() {
  const all = allUsers();
  const list = getFiltered();
  const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  currentPage = Math.min(currentPage, totalPages);
  const items = list.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const body = document.getElementById("users-table-body");
  if (!items.length) {
    body.innerHTML = '<tr><td colspan="6" class="empty-cell">' + (all.length ? emptyStateHTML("search", "Aucun résultat", "Aucun utilisateur ne correspond à ce filtre.") : emptyStateHTML("users", "Pas de client, ni d'utilisateur", "Aucun compte pour le moment. Utilisez « Ajouter un utilisateur ».")) + "</td></tr>";
  } else {
    body.innerHTML = items.map((u, i) => '<tr><td><div class="cell-user"><div class="avatar" style="background:' + AVATAR_COLORS[i % 6] + '">' + escapeHTML(initials(u.name)) + '</div><div><div class="cu-name">' + escapeHTML(u.name) + '</div><div class="cu-sub">' + escapeHTML(u.id) + "</div></div></div></td><td>" + typeBadge(u.type) + "</td><td><div>" + escapeHTML(u.email || "—") + '</div><div class="cu-sub">' + escapeHTML(u.phone || "—") + "</div></td><td>" + escapeHTML(u.registered) + "</td><td>" + statusBadgeUser(u.status) + '</td><td class="row-actions">' + (isApiMode() && u.role === "ADMIN" ? "" : (isApiMode() && u.role === "ORGANIZER" ? '<button class="btn btn-sm" data-toggle-verified="' + escapeHTML(u.id) + '" type="button">' + (u.verified ? "Retirer la vérification" : "Vérifier") + "</button> " : "") + '<button class="icon-action" data-toggle-status="' + escapeHTML(u.id) + '" title="' + (u.status === "Actif" ? "Suspendre" : "Réactiver") + '">' + (u.status === "Actif" ? icon("ban") : icon("checkCircle")) + "</button>") + "</td></tr>").join("");
  }
  document.getElementById("pagination-info").textContent = list.length ? "Affichage de " + ((currentPage - 1) * PAGE_SIZE + 1) + " à " + Math.min(currentPage * PAGE_SIZE, list.length) + " sur " + list.length + " utilisateurs" : "0 utilisateur";
  let ph = '<button ' + (currentPage === 1 ? "disabled" : "") + ' data-page="prev">‹</button>';
  for (let p = 1; p <= totalPages; p++) ph += '<button class="' + (p === currentPage ? "active" : "") + '" data-page="' + p + '">' + p + "</button>";
  ph += '<button ' + (currentPage === totalPages ? "disabled" : "") + ' data-page="next">›</button>';
  document.getElementById("pagination-pages").innerHTML = ph;
  document.querySelectorAll("[data-page]").forEach(b => b.addEventListener("click", () => {
    const p = b.getAttribute("data-page");
    if (p === "prev") currentPage--; else if (p === "next") currentPage++; else currentPage = Number(p);
    renderTable();
  }));
  document.querySelectorAll("[data-toggle-verified]").forEach(b => b.addEventListener("click", () => {
    const u = allUsers().find(x => x.id === b.getAttribute("data-toggle-verified")); if (!u) return;
    apiPatchUser(u.id, { verified: !u.verified }, u.verified ? "Vérification retirée pour " + u.name : u.name + " est maintenant vérifié", "success");
  }));
  document.querySelectorAll("[data-toggle-status]").forEach(b => b.addEventListener("click", () => {
    const id = b.getAttribute("data-toggle-status");
    const u = allUsers().find(x => x.id === id);
    if (!u) return;
    const ns = u.status === "Actif" ? "Suspendu" : "Actif";
    if (isApiMode()) { apiPatchUser(id, { status: ns === "Actif" ? "ACTIVE" : "SUSPENDED" }, u.name + (ns === "Actif" ? " a été réactivé" : " a été suspendu"), ns === "Actif" ? "success" : "error"); return; }
    setUserStatus(id, ns);
    showToast(u.name + (ns === "Actif" ? " a été réactivé" : " a été suspendu"), ns === "Actif" ? "success" : "error");
    refresh();
  }));
}

async function apiPatchUser(id, body, msg, type) {
  try { await KiffAPI.patch("/admin/users/" + encodeURIComponent(id), body); showToast(msg, type); await loadApiUsers(); refresh(); }
  catch (e) { showToast(apiErrorText(e), "error"); }
}
function renderDonut() {
  const ring = document.getElementById("users-donut"), legend = document.getElementById("users-legend");
  const u = allUsers();
  if (!u.length) { ring.style.background = "none"; ring.innerHTML = emptyStateHTML("users", "Aucun utilisateur", "La répartition apparaîtra ici."); legend.innerHTML = ""; return; }
  const c = t => u.filter(x => x.type === t).length;
  const segs = [{ label: "Clients", value: c("Client"), color: "#2E6BF0" }, { label: "Organisateurs", value: c("Organisateur"), color: "#7C3AED" }, { label: "Staff", value: c("Staff"), color: "#0D9488" }].filter(x => x.value > 0);
  segs.forEach(sg => sg.displayValue = Math.round(sg.value / u.length * 100) + "% (" + sg.value + ")");
  renderDonutChart(ring, legend, { segments: segs, centerLabel: "utilisateurs", centerValue: formatNumber(u.length) });
}

function renderLatestSignups() {
  const el = document.getElementById("latest-signups");
  if (!el) return;
  const u = allUsers().slice(0, 5);
  el.innerHTML = u.length ? u.map((s, i) => '<div class="signup-row"><div class="avatar" style="background:' + AVATAR_COLORS[i % 6] + '">' + escapeHTML(initials(s.name)) + '</div><div><div class="sr-name">' + escapeHTML(s.name) + '</div><div class="sr-time">' + timeAgo(s.iso) + "</div></div>" + typeBadge(s.type) + "</div>").join("") : emptyStateHTML("userPlus", "Aucune inscription", "");
}

function refresh() { renderStats(); renderTable(); renderDonut(); renderLatestSignups(); }

whenReady(async () => {
  if (isApiMode()) await loadApiUsers();
  refresh();
  document.querySelectorAll("#user-tabs button").forEach(btn => btn.addEventListener("click", () => {
    document.querySelectorAll("#user-tabs button").forEach(b => b.classList.remove("active"));
    btn.classList.add("active"); activeType = btn.getAttribute("data-type"); currentPage = 1; renderTable();
  }));
  document.getElementById("user-search").addEventListener("input", () => { currentPage = 1; renderTable(); });
  document.getElementById("status-filter").addEventListener("change", () => { currentPage = 1; renderTable(); });

  addModal = bindModal(null, "add-user-modal", "close-add-user");
  const btns = document.querySelectorAll(".quick-actions .btn");
  const openAdd = (type) => { document.getElementById("u-type").value = type || "Client"; document.getElementById("add-user-title").textContent = type === "Organisateur" ? "Créer un organisateur" : "Ajouter un utilisateur"; addModal.open(); };
  if (btns[0]) btns[0].addEventListener("click", () => openAdd("Client"));
  if (btns[1]) btns[1].addEventListener("click", () => openAdd("Organisateur"));
  if (btns[2]) btns[2].addEventListener("click", () => showToast("Gestion des permissions : à venir avec le backend", ""));
  if (btns[3]) btns[3].addEventListener("click", () => showToast("Aucun signalement pour le moment", ""));

  document.getElementById("add-user-form").addEventListener("submit", e => {
    e.preventDefault();
    if (isApiMode()) { addModal.close(); showToast("La création de comptes par l'administration n'est pas encore disponible : les comptes se créent par inscription.", "error"); return; }
    const name = document.getElementById("u-name").value.trim();
    if (!name) return;
    addUser({ name, email: document.getElementById("u-email").value, phone: document.getElementById("u-phone").value, type: document.getElementById("u-type").value });
    e.target.reset(); addModal.close(); showToast(name + " a été ajouté", "success"); refresh();
  });
});
