/* Garde de session + menu utilisateur (Admin et Staff). Doit être chargé après space-auth.js. */
(function () {
  "use strict";
  var A = window.SpaceAuth; if (!A) return;
  var me = A.guard("connexion.html"); if (!me) return;
if (A.role === "STAFF" && !A.refresh()) { location.replace("connexion.html"); return; }      // lien révoqué ou compte désactivé
  var LABEL = { ADMIN: "Administrateur", STAFF: "Contrôleur", ORGANIZER: "Organisateur" }[A.role];

  function initials(n) { return String(n || "?").split(/\s+/).slice(0, 2).map(function (x) { return x[0]; }).join("").toUpperCase(); }
  function out() { A.logout(); location.href = "connexion.html"; }

  document.addEventListener("DOMContentLoaded", function () {
    var av = document.querySelector(".topbar-user .avatar"), nm = document.querySelector(".topbar-user .u-name"), rl = document.querySelector(".topbar-user .u-role");
    if (av) av.textContent = initials(me.name);
    if (nm) nm.textContent = me.name;
    if (rl) rl.textContent = LABEL + (me.company ? " · " + me.company : "");

    var box = document.querySelector(".topbar-user");
    if (box) {
      box.style.position = "relative"; box.style.cursor = "pointer"; box.setAttribute("role", "button"); box.setAttribute("tabindex", "0"); box.setAttribute("aria-haspopup", "true");
      var menu = document.createElement("div"); menu.hidden = true;
      menu.style.cssText = "position:absolute;right:0;top:calc(100% + 8px);min-width:200px;background:#fff;color:#0f172a;border:1px solid #dbe3f3;border-radius:12px;box-shadow:0 12px 32px rgba(15,23,42,.18);padding:6px;z-index:200";
      menu.innerHTML = '<div style="padding:8px 10px;font-size:12px;color:#64748b;word-break:break-all">' + A.esc(me.email) + '</div><button type="button" style="display:block;width:100%;text-align:left;padding:9px 10px;border:0;background:none;border-radius:8px;font:inherit;font-weight:600;color:#b42318;cursor:pointer">Se déconnecter</button>';
      box.appendChild(menu);
      var toggle = function (e) { if (e && e.target.closest("button")) return; menu.hidden = !menu.hidden; };
      box.addEventListener("click", toggle);
      box.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } if (e.key === "Escape") menu.hidden = true; });
      menu.querySelector("button").addEventListener("click", out);
      document.addEventListener("click", function (e) { if (!box.contains(e.target)) menu.hidden = true; });
    }
    var mob = document.querySelector('.mobile-topbar-right button[aria-label="Profil"]');
    if (mob) mob.addEventListener("click", function () { if (confirm("Se déconnecter (" + me.name + ") ?")) out(); });
  });
})();
