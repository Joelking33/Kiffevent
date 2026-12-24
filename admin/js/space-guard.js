/* Garde de session + menu utilisateur (Admin et Staff). Doit être chargé après space-auth.js. */
(function () {
  "use strict";
  var A = window.SpaceAuth; if (!A) return;
  var LABEL = { ADMIN: "Administrateur", STAFF: "Contrôleur", ORGANIZER: "Organisateur" }[A.role];
  var API = A.isApi && A.isApi();

  function initials(n) { return String(n || "?").split(/\s+/).slice(0, 2).map(function (x) { return x[0]; }).join("").toUpperCase(); }
  function out() {
    if (API) { A.apiLogout().then(function () { location.href = "connexion.html"; }); return; }
    A.logout(); location.href = "connexion.html";
  }

  function setupMenu(me) {
    var av = document.querySelector(".topbar-user .avatar"), nm = document.querySelector(".topbar-user .u-name"), rl = document.querySelector(".topbar-user .u-role");
    if (av) av.textContent = initials(me.name);
    if (nm) nm.textContent = me.name;
    if (rl) rl.textContent = LABEL + (me.company ? " · " + me.company : "");

    var box = document.querySelector(".topbar-user");
    if (box) {
      box.style.position = "relative"; box.style.cursor = "pointer"; box.setAttribute("role", "button"); box.setAttribute("tabindex", "0"); box.setAttribute("aria-haspopup", "true");
      var menu = document.createElement("div"); menu.hidden = true;
      menu.style.cssText = "position:absolute;right:0;top:calc(100% + 8px);min-width:200px;background:#fff;color:#0f172a;border:1px solid #dbe3f3;border-radius:12px;box-shadow:0 12px 32px rgba(15,23,42,.18);padding:6px;z-index:200";
      var who = document.createElement("div"); who.style.cssText = "padding:8px 10px;font-size:12px;color:#64748b;word-break:break-all"; who.textContent = me.email || "";
      var btn = document.createElement("button"); btn.type = "button"; btn.textContent = "Se déconnecter";
      btn.style.cssText = "display:block;width:100%;text-align:left;padding:9px 10px;border:0;background:none;border-radius:8px;font:inherit;font-weight:600;color:#b42318;cursor:pointer";
      menu.appendChild(who); menu.appendChild(btn);
      box.appendChild(menu);
      var toggle = function (e) { if (e && e.target.closest("button")) return; menu.hidden = !menu.hidden; };
      box.addEventListener("click", toggle);
      box.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } if (e.key === "Escape") menu.hidden = true; });
      btn.addEventListener("click", out);
      document.addEventListener("click", function (e) { if (!box.contains(e.target)) menu.hidden = true; });
    }
    var mob = document.querySelector('.mobile-topbar-right button[aria-label="Profil"]');
    if (mob) mob.addEventListener("click", function () { if (confirm("Se déconnecter (" + me.name + ") ?")) out(); });
  }

  if (API) {
    /* Mode API : rien ne s'affiche tant que le serveur n'a pas confirmé le rôle (GET /me). */
    var hide = document.createElement("style"); hide.id = "kiff-guard"; hide.textContent = "body{visibility:hidden!important}";
    document.head.appendChild(hide);
    var here = location.pathname.split("/").pop() + location.search;
    var MFA_PAGE = "double-authentification.html";
    A.ready = A.fetchMe().then(function (u) {
      if (!u || u.role !== A.role) { location.replace("connexion.html?next=" + encodeURIComponent(here)); return new Promise(function () {}); }
      if (A.role === "ADMIN" && u.mfaSetupRequired && location.pathname.split("/").pop() !== MFA_PAGE) { location.replace(MFA_PAGE); return new Promise(function () {}); }
      hide.remove();
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setupMenu(u); }); else setupMenu(u);
      return u;
    }, function (e) {
      hide.remove();
      var d = document.createElement("div"); d.style.cssText = "padding:40px;text-align:center;font:16px sans-serif"; d.setAttribute("role", "alert"); d.textContent = e.message || "Impossible de joindre le serveur.";
      var go = function () { document.body.textContent = ""; document.body.appendChild(d); };
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", go); else go();
      return new Promise(function () {});
    });
    return;
  }

  var me = A.guard("connexion.html"); if (!me) return;
  if (A.role === "STAFF" && !A.refresh()) { location.replace("connexion.html"); return; }      // lien révoqué ou compte désactivé
  document.addEventListener("DOMContentLoaded", function () { setupMenu(me); });
})();
