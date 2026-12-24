(function () {
  "use strict";
  var A = window.SpaceAuth, ROLE = A.role;
  var HOME = { ADMIN: "tableau-de-bord.html", ORGANIZER: "index.html", STAFF: "tableau-de-bord.html" }[ROLE];
  var $ = function (s) { return document.querySelector(s); };
  var params = new URLSearchParams(location.search);
  var dest = A.safeNext(params.get("next"), HOME);
  var API = A.isApi();
  var MFA_PAGE = "double-authentification.html";
  /* Mode API : si le serveur reconnaît déjà une session de ce rôle, on entre directement. */
  if (API) A.fetchMe().then(function (u) { if (u && u.role === ROLE) location.replace(u.mfaSetupRequired ? MFA_PAGE : dest); }, function () {});
  if (!API && A.session()) { location.replace(dest); return; }

  var loginForm = $("#loginForm"), regForm = $("#regForm");
  if (!loginForm) return;                                  // espace Staff : accès par lien uniquement
  var canRegister = ROLE === "ORGANIZER" || (ROLE === "ADMIN" && (API || !A.hasAccount()));
  var firstRun = ROLE === "ADMIN" && !API && !A.hasAccount();
  var boot = API && ROLE === "ADMIN";                      // API : création du premier administrateur avec le jeton serveur
  var forgotForm = $("#forgotForm"), forgotStep = 1, pendingMfa = false;

  function banner(form, msg, ok) { var b = form.querySelector(".banner"); b.hidden = !msg; b.textContent = msg || ""; b.className = "banner" + (ok ? " ok" : ""); }
  function fieldErr(form, name, msg) { var i = form.elements[name]; if (!i) return; i.setAttribute("aria-invalid", msg ? "true" : "false"); var e = form.querySelector('[data-err="' + name + '"]'); if (e) e.textContent = msg || ""; }
  function clear(form) { Array.prototype.forEach.call(form.elements, function (i) { if (i.name) fieldErr(form, i.name, ""); }); banner(form, ""); }
  function applyFields(form, err) { var any = false; (err && err.fields || []).forEach(function (f) { var n = String(f.path || "").split(".").pop(); if (form.elements[n]) { fieldErr(form, n, f.message); any = true; } }); return any; }
  function busy(btn, on, label) { btn.disabled = on; if (on) { btn.dataset.l = btn.textContent; btn.textContent = label; } else btn.textContent = btn.dataset.l || btn.textContent; }

  function show(which) {
    loginForm.hidden = which !== "login"; if (regForm) regForm.hidden = which !== "reg"; if (forgotForm) forgotForm.hidden = which !== "forgot";
    if (which === "forgot") { $("#title").textContent = "Mot de passe oublié"; $("#sub").textContent = "Saisissez votre adresse e-mail : un code à 6 chiffres vous sera envoyé."; $("#switchTxt").textContent = ""; return; }
    var t = $("#title"), s = $("#sub"), sw = $("#switchTxt");
    if (which === "reg") { t.textContent = firstRun ? "Créer le compte administrateur" : "Créer un compte organisateur"; s.textContent = firstRun ? "Premier lancement : ce compte aura tous les droits. Il ne pourra plus être créé ensuite." : "Publiez vos événements et gérez votre billetterie."; sw.innerHTML = firstRun ? "" : 'Déjà un compte ? <button type="button" id="goLogin">Se connecter</button>'; var tf = $("#tokenField"); if (tf) tf.hidden = !boot; }
    else { t.textContent = "Connexion"; s.textContent = { ADMIN: "Accès réservé à l'équipe d'administration.", ORGANIZER: "Connectez-vous à votre espace organisateur.", STAFF: "Connectez-vous avec les identifiants remis par votre organisateur." }[ROLE]; sw.innerHTML = boot ? 'Premier lancement ? <button type="button" id="goReg">Créer le compte administrateur</button>' : canRegister && !firstRun ? 'Pas encore de compte ? <button type="button" id="goReg">Créer un compte</button>' : ""; var fl = $("#forgotLink"); if (fl) fl.hidden = !API; }
    var g1 = $("#goLogin"), g2 = $("#goReg"); if (g1) g1.onclick = function () { show("login"); }; if (g2) g2.onclick = function () { show("reg"); };
  }
  show(firstRun ? "reg" : "login");

  loginForm.addEventListener("submit", async function (e) {
    e.preventDefault(); clear(loginForm);
    var email = loginForm.elements.email.value, pw = loginForm.elements.password.value, bad = false;
    if (!A.Validate.email(email)) { fieldErr(loginForm, "email", A.MSG.email); bad = true; }
    if (!pw) { fieldErr(loginForm, "password", "Saisissez votre mot de passe."); bad = true; }
    var extra = null;
    if (API && pendingMfa) {
      var rec = !$("#recField").hidden, otp = loginForm.elements.otp.value.trim(), rc = loginForm.elements.recovery.value.trim();
      if (!rec && !/^\d{6}$/.test(otp)) { fieldErr(loginForm, "otp", "Saisissez le code à 6 chiffres."); bad = true; }
      if (rec && !rc) { fieldErr(loginForm, "recovery", "Saisissez un code de secours."); bad = true; }
      extra = rec ? { recovery: rc } : { otp: otp };
    }
    if (bad) return;
    var btn = loginForm.querySelector("button[type=submit]"); busy(btn, true, "Connexion…");
    try {
      if (API) { var u = await A.apiLogin(email, pw, extra); location.href = u.mfaSetupRequired ? MFA_PAGE : dest; }
      else { await A.login(email, pw); location.href = dest; }
    }
    catch (err) {
      if (API && err.code === "MFA_REQUIRED") { pendingMfa = true; $("#mfaField").hidden = false; $("#mfaSwitch").hidden = false; loginForm.elements.otp.focus(); banner(loginForm, err.message); }
      else banner(loginForm, err.message || "Connexion impossible.");
      busy(btn, false);
    }
  });

  if (regForm) regForm.addEventListener("submit", async function (e) {
    e.preventDefault(); clear(regForm);
    var f = {}; Array.prototype.forEach.call(regForm.elements, function (i) { if (i.name) f[i.name] = i.value; });
    if (ROLE === "ORGANIZER" && f.firstname && f.firstname.trim()) f.name = f.firstname.trim() + " " + String(f.name).trim();
    var bad = false;
    if (ROLE === "ORGANIZER" && !String(f.company).trim()) { fieldErr(regForm, "company", "Indiquez le nom de votre organisation."); bad = true; }
    if (ROLE === "ORGANIZER" ? String(f.name).trim().length < 2 : !A.Validate.name(f.name)) { fieldErr(regForm, "name", ROLE === "ORGANIZER" ? "Indiquez votre nom (2 caractères minimum)." : A.MSG.name); bad = true; }
    if (!A.Validate.email(f.email)) { fieldErr(regForm, "email", A.MSG.email); bad = true; }
    if ((ROLE !== "ORGANIZER" || String(f.phone).trim()) && !A.Validate.phone(f.phone)) { fieldErr(regForm, "phone", A.MSG.phone); bad = true; }
    if (!A.Validate.password(f.password)) { fieldErr(regForm, "password", A.MSG.password); bad = true; }
    else if (regForm.elements.confirm && f.password !== f.confirm) { fieldErr(regForm, "confirm", "Les mots de passe ne correspondent pas."); bad = true; }
    if (boot && !String(f.token || "").trim()) { fieldErr(regForm, "token", "Saisissez le jeton de premier lancement."); bad = true; }
    if (bad) return;
    var btn = regForm.querySelector("button[type=submit]"); busy(btn, true, "Création…");
    try {
      if (boot) { var nu = await A.apiBootstrap(f); location.href = nu.mfaSetupRequired ? MFA_PAGE : dest; return; }
      if (firstRun) await A.setupFirstAdmin(f); else await A.registerOrganizer(f); location.href = dest;
    }
    catch (err) { if (!applyFields(regForm, err) || !err.fields) banner(regForm, err.message || "Création impossible."); busy(btn, false); }
  });

  // Mode API : code de secours, mot de passe oublié
  if (API && ROLE === "ADMIN") {
    $("#useRecovery").addEventListener("click", function () { $("#mfaField").hidden = true; $("#recField").hidden = false; $("#mfaSwitch").hidden = true; loginForm.elements.recovery.focus(); });
    $("#goForgot").addEventListener("click", function () { forgotStep = 1; $("#forgotStep2").hidden = true; forgotForm.querySelector("button[type=submit]").textContent = "Envoyer le code"; clear(forgotForm); show("forgot"); });
    $("#forgotBack").addEventListener("click", function () { show("login"); });
    forgotForm.addEventListener("submit", async function (e) {
      e.preventDefault(); clear(forgotForm);
      var em = forgotForm.elements.email.value, btn = forgotForm.querySelector("button[type=submit]");
      if (!A.Validate.email(em)) { fieldErr(forgotForm, "email", A.MSG.email); return; }
      if (forgotStep === 1) {
        busy(btn, true, "Envoi…");
        try { await A.apiForgot(em); forgotStep = 2; $("#forgotStep2").hidden = false; busy(btn, false); btn.textContent = "Réinitialiser le mot de passe"; banner(forgotForm, "Si un compte existe pour cette adresse, un code vient d'être envoyé (valable 15 minutes).", true); }
        catch (err) { banner(forgotForm, err.message); busy(btn, false); }
        return;
      }
      var code = forgotForm.elements.code.value.trim(), pw = forgotForm.elements.password.value, bad = false;
      if (!/^\d{6}$/.test(code)) { fieldErr(forgotForm, "code", "Saisissez le code à 6 chiffres."); bad = true; }
      if (!A.Validate.password(pw)) { fieldErr(forgotForm, "password", A.MSG.password); bad = true; }
      if (bad) return;
      busy(btn, true, "Enregistrement…");
      try { await A.apiReset(em, code, pw); busy(btn, false); forgotForm.reset(); show("login"); banner(loginForm, "Mot de passe modifié. Vous pouvez vous connecter.", true); }
      catch (err) { if (!applyFields(forgotForm, err)) banner(forgotForm, err.message); busy(btn, false); }
    });
  }

  // Continuer avec Google (organisateur)
  var gbox = $("#googleBox");
  if (gbox && A.loginWithGoogle) {
    var cid = window.KIFF_CONFIG && KIFF_CONFIG.googleClientId, G = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z"/><path fill="#FBBC05" d="M10.5 28.7A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.8-4.7l-7.9-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.8 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>';
    var gdone = async function (cred) { try { await A.loginWithGoogle(cred); location.href = dest; } catch (err) { banner(loginForm.hidden ? regForm : loginForm, err.message || "Connexion Google impossible."); } };
    if (!cid) {
      gbox.innerHTML = '<button type="button" class="g-btn">' + G + "Continuer avec Google</button>";
      gbox.firstChild.addEventListener("click", function () { banner(loginForm.hidden ? regForm : loginForm, "Connexion Google non configurée : ajoutez votre identifiant client dans client/js/client-config.js."); });
    } else {
      var ginit = function () { google.accounts.id.initialize({ client_id: cid, callback: function (r) { gdone(r.credential); }, ux_mode: "popup" }); google.accounts.id.renderButton(gbox, { theme: "outline", size: "large", width: Math.min(360, gbox.clientWidth || 320), text: "continue_with", locale: "fr" }); };
      if (window.google && google.accounts) ginit(); else { var sc = document.createElement("script"); sc.src = "https://accounts.google.com/gsi/client"; sc.async = true; sc.onload = ginit; document.head.appendChild(sc); }
    }
  }

  // Afficher / masquer le mot de passe : œil barré = masqué, œil ouvert = visible
  var EYE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  var EYE_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 6.1A9.9 9.9 0 0 1 12 6c6.4 0 10 6 10 6a17 17 0 0 1-3.2 3.9"/><path d="M6.6 6.6A17 17 0 0 0 2 12s3.6 6 10 6a9.7 9.7 0 0 0 4.2-.9"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
  Array.prototype.forEach.call(document.querySelectorAll('input[type="password"]'), function (inp) {
    var w = document.createElement("div"); w.className = "pw"; inp.parentNode.insertBefore(w, inp); w.appendChild(inp);
    var b = document.createElement("button"); b.type = "button"; b.className = "pw-btn"; b.setAttribute("aria-label", "Afficher le mot de passe"); b.innerHTML = EYE_OFF; w.appendChild(b);
    b.addEventListener("click", function () { var show = inp.type === "password"; inp.type = show ? "text" : "password"; b.innerHTML = show ? EYE : EYE_OFF; b.classList.toggle("on", show); b.setAttribute("aria-label", show ? "Masquer le mot de passe" : "Afficher le mot de passe"); });
  });
})();
