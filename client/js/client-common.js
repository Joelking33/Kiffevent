/* ==========================================================
   common.js — comportements partagés par les pages
   (toast, fenêtres Connexion / S'inscrire, menu mobile)
   Chaque bloc ne s'active que si les éléments existent dans la page :
   la page de détail (sans boutons Connexion / S'inscrire) peut donc
   l'utiliser aussi, uniquement pour le toast.
   À charger AVANT script.js et evenement.js
   ========================================================== */
(function () {
  "use strict";
  const $id = id => document.getElementById(id);

  /* ---------- Toast ---------- */
  const toast = $id("toast");
  window.showToast = function (message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(window.__toast);
    window.__toast = setTimeout(() => toast.classList.remove("show"), 2200);
  };

  /* ---------- Fenêtre Connexion / Créer un compte ---------- */
  const modal = $id("modal");
  const modalTitle = $id("modalTitle");
  const loginBtn = $id("loginBtn");
  window.openModal = function (title) {
    if (!modal) return;
    modalTitle.textContent = title;
    modal.classList.add("open");
  };
  if (modal) {
    const closeBtn = $id("modalClose");
    if (closeBtn) closeBtn.addEventListener("click", () => modal.classList.remove("open"));
    modal.addEventListener("click", e => { if (e.target === modal) modal.classList.remove("open"); });
  }
  if (loginBtn) loginBtn.addEventListener("click", () => window.openModal("Connexion"));

  /* ==========================================================
     Menu mobile (le bouton « S'inscrire » doit rester accessible sur téléphone)
     ========================================================== */
  const navbar = document.querySelector(".navbar");
  const menuBtn = $id("menuBtn");
  function closeMenu() {
    if (!navbar || !menuBtn) return;
    navbar.classList.remove("menu-open");
    menuBtn.setAttribute("aria-expanded", "false");
    menuBtn.textContent = "☰";
  }
  if (navbar && menuBtn) {
    menuBtn.addEventListener("click", () => {
      const open = navbar.classList.toggle("menu-open");
      menuBtn.setAttribute("aria-expanded", String(open));
      menuBtn.textContent = open ? "✕" : "☰";
    });
    document.querySelectorAll(".main-nav a").forEach(a => a.addEventListener("click", closeMenu));
    if (loginBtn) loginBtn.addEventListener("click", closeMenu);
    window.matchMedia("(min-width:761px)").addEventListener("change", e => { if (e.matches) closeMenu(); });
  }

  /* ---------- Échap : ferme la fenêtre Connexion et le menu mobile ---------- */
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    if (modal) modal.classList.remove("open");
    closeMenu();
  });

  /* ==========================================================
     Menu « Client / Organisateur » — s'ouvre avec le bouton « S'inscrire »
     ========================================================== */
  const roleModal = $id("roleModal");
  if (!roleModal) return;                      // page sans ce menu (ex. page de détail)

  // Pages vers lesquelles envoyer chaque profil après « Continuer ».
  // Laisse vide pour ouvrir le formulaire « Créer un compte » existant. Exemple : client:"client.html"
  const ROUTES = { client: "inscription.html", organisateur: "../organisateur/index.html" };

  const signupBtn = $id("signupBtn");
  const roleForm = $id("roleForm");
  const roleContinue = $id("roleContinue");
  const roleHint = $id("roleHint");

  const selectedRole = () => roleForm.querySelector('input[name="role"]:checked');

  function syncRole() {
    const choice = selectedRole();
    roleContinue.disabled = !choice;                     // « Continuer » actif seulement si un choix est fait
    roleHint.textContent = choice
      ? "Vous pourrez modifier ce choix à tout moment."
      : "Sélectionnez une option pour continuer.";
  }

  function openRoleModal() {
    closeMenu();
    roleForm.reset();
    syncRole();
    roleModal.classList.add("open");
    document.body.classList.add("no-scroll");
    roleForm.querySelector("input").focus();
  }

  function closeRoleModal(restoreFocus = true) {
    roleModal.classList.remove("open");
    document.body.classList.remove("no-scroll");
    if (restoreFocus) (signupBtn.offsetParent ? signupBtn : menuBtn).focus();
  }

  signupBtn.addEventListener("click", openRoleModal);
  $id("roleClose").addEventListener("click", () => closeRoleModal());
  roleModal.addEventListener("click", e => { if (e.target === roleModal) closeRoleModal(); });
  roleForm.addEventListener("change", syncRole);

  roleForm.addEventListener("submit", e => {
    e.preventDefault();
    const choice = selectedRole();
    if (!choice) { roleHint.textContent = "Veuillez choisir une option avant de continuer."; return; }

    try { localStorage.setItem("kiffevent:role", choice.value); } catch (_) {}   // mémorise le profil

    const url = ROUTES[choice.value];
    if (url) {
      window.location.href = url + (url.includes("?") ? "&" : "?") + "role=" + encodeURIComponent(choice.value);
      return;
    }
    closeRoleModal(false);
    window.openModal(choice.value === "client" ? "Créer un compte client" : "Créer un compte organisateur");
  });

  // Clavier : Échap ferme le menu, Tab reste dans la fenêtre ouverte
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && roleModal.classList.contains("open")) { closeRoleModal(); return; }
    if (e.key === "Tab" && roleModal.classList.contains("open")) {
      const stops = [$id("roleClose"), selectedRole() || roleForm.querySelector("input")];
      if (!roleContinue.disabled) stops.push(roleContinue);
      const i = stops.indexOf(document.activeElement);
      if (!e.shiftKey && i === stops.length - 1) { e.preventDefault(); stops[0].focus(); }
      else if (e.shiftKey && i <= 0) { e.preventDefault(); stops[stops.length - 1].focus(); }
    }
  });
})();
