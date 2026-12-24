(function () {
  "use strict";
  var A = window.SpaceAuth, ROLE = A.role;
  var HOME = { ADMIN: "tableau-de-bord.html", ORGANIZER: "index.html", STAFF: "tableau-de-bord.html" }[ROLE];
  var $ = function (s) { return document.querySelector(s); };
  var params = new URLSearchParams(location.search);
  var dest = A.safeNext(params.get("next"), HOME);
  if (A.api) { A.init().then(function (u) { if (u) location.replace(dest); }, function () { }); }
  else if (A.session()) { location.replace(dest); return; }

  var loginForm = $("#loginForm"), regForm = $("#regForm");
  if (!loginForm) return;                                  // espace Staff : accès par lien uniquement
  var forgotForm = $("#forgotForm"), otpBox = $("#otpBox"), recBox = $("#recBox"), mfaStep = false, recMode = false;
  if (A.api && $("#loginExtra")) $("#loginExtra").hidden = false;
  var canRegister = ROLE === "ORGANIZER" || (ROLE === "ADMIN" && !A.hasAccount());
  var firstRun = ROLE === "ADMIN" && !A.hasAccount();

  function banner(form, msg, ok) { var b = form.querySelector(".banner"); b.hidden = !msg; b.textContent = msg || ""; b.className = "banner" + (ok ? " ok" : ""); }
  function fieldErr(form, name, msg) { var i = form.elements[name]; if (!i) return; i.setAttribute("aria-invalid", msg ? "true" : "false"); var e = form.querySelector('[data-err="' + name + '"]'); if (e) e.textContent = msg || ""; }
  function clear(form) { Array.prototype.forEach.call(form.elements, function (i) { if (i.name) fieldErr(form, i.name, ""); }); banner(form, ""); }
  function busy(btn, on, label) { btn.disabled = on; if (on) { btn.dataset.l = btn.textContent; btn.textContent = label; } else btn.textContent = btn.dataset.l || btn.textContent; }

  function show(which) {
    loginForm.hidden = which !== "login"; if (regForm) regForm.hidden = which !== "reg"; if (forgotForm) forgotForm.hidden = which !== "forgot";
    var t = $("#title"), s = $("#sub"), sw = $("#switchTxt");
    if (which === "reg") { t.textContent = firstRun ? "Créer le compte administrateur" : "Créer un compte organisateur"; s.textContent = firstRun ? "Premier lancement : ce compte aura tous les droits. Il ne pourra plus être créé ensuite." : "Publiez vos événements et gérez votre billetterie."; sw.innerHTML = firstRun ? "" : 'Déjà un compte ? <button type="button" id="goLogin">Se connecter</button>'; }
    else { t.textContent = "Connexion"; s.textContent = { ADMIN: "Accès réservé à l'équipe d'administration.", ORGANIZER: "Connectez-vous à votre espace organisateur.", STAFF: "Connectez-vous avec les identifiants remis par votre organisateur." }[ROLE]; sw.innerHTML = canRegister && !firstRun ? 'Pas encore de compte ? <button type="button" id="goReg">Créer un compte</button>' : ""; }
    var g1 = $("#goLogin"), g2 = $("#goReg"); if (g1) g1.onclick = function () { show("login"); }; if (g2) g2.onclick = function () { show("reg"); };
  }
  show(firstRun ? "reg" : "login");

  loginForm.addEventListener("submit", async function (e) {
    e.preventDefault(); clear(loginForm);
    var email = loginForm.elements.email.value, pw = loginForm.elements.password.value, bad = false;
    if (!A.Validate.email(email)) { fieldErr(loginForm, "email", A.MSG.email); bad = true; }
    if (!pw) { fieldErr(loginForm, "password", "Saisissez votre mot de passe."); bad = true; }
    if (bad) return;
    var extra = null;
    if (mfaStep) {
      if (recMode) { var rc = loginForm.elements.recovery.value.trim(); if (!rc) { fieldErr(loginForm, "recovery", "Saisissez un code de secours."); return; } extra = { recovery: rc }; }
      else { var oc = loginForm.elements.otp.value.replace(/\s/g, ""); if (!/^\d{6}$/.test(oc)) { fieldErr(loginForm, "otp", "Le code comporte 6 chiffres."); return; } extra = { otp: oc }; }
    }
    var btn = loginForm.querySelector("button[type=submit]"); busy(btn, true, "Connexion…");
    try { await A.login(email, pw, extra); location.href = dest; }
    catch (err) {
      busy(btn, false);
      if (err.code === "MFA_REQUIRED") { mfaStep = true; setMfa(false); banner(loginForm, err.message); return; }
      banner(loginForm, err.message || "Connexion impossible.");
    }
  });
  function setMfa(rec) {
    recMode = rec; otpBox.hidden = rec; recBox.hidden = !rec; $("#goRecovery").hidden = false; $("#goRecovery").textContent = rec ? "Utiliser le code de l'application" : "Utiliser un code de secours";
    (rec ? loginForm.elements.recovery : loginForm.elements.otp).focus();
  }
  $("#goRecovery").addEventListener("click", function () { setMfa(!recMode); });
  $("#goForgot").addEventListener("click", function () { clear(forgotForm); forgotForm.elements.email.value = loginForm.elements.email.value; show("forgot"); $("#title").textContent = "Mot de passe oublié"; $("#sub").textContent = "Nous vous envoyons un code à 6 chiffres par e-mail."; $("#switchTxt").textContent = ""; });
  $("#forgotBack").addEventListener("click", function () { $("#resetBox").hidden = true; forgotForm.querySelector("button[type=submit]").textContent = "Envoyer le code"; show("login"); });
  forgotForm.addEventListener("submit", async function (e) {
    e.preventDefault(); clear(forgotForm);
    var em = forgotForm.elements.email.value, btn = forgotForm.querySelector("button[type=submit]"), step2 = !$("#resetBox").hidden;
    if (!A.Validate.email(em)) return fieldErr(forgotForm, "email", A.MSG.email);
    try {
      if (!step2) { busy(btn, true, "Envoi…"); await A.forgot(em); busy(btn, false); $("#resetBox").hidden = false; btn.textContent = "Changer le mot de passe"; banner(forgotForm, "Si un compte existe pour cette adresse, un code vient d'être envoyé (valable 15 minutes).", true); return; }
      var code = forgotForm.elements.code.value.trim(), pw = forgotForm.elements.password.value, bad = false;
      if (!/^\d{6}$/.test(code)) { fieldErr(forgotForm, "code", "Le code comporte 6 chiffres."); bad = true; }
      if (!A.Validate.password(pw)) { fieldErr(forgotForm, "password", A.MSG.password); bad = true; }
      if (bad) return;
      busy(btn, true, "Enregistrement…"); await A.resetPassword(em, code, pw); busy(btn, false);
      $("#resetBox").hidden = true; btn.textContent = "Envoyer le code"; loginForm.elements.email.value = em; loginForm.elements.password.value = ""; show("login"); banner(loginForm, "Mot de passe modifié. Connectez-vous avec le nouveau.", true);
    } catch (err) { busy(btn, false); banner(forgotForm, err.message || "Opération impossible."); }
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
    if (bad) return;
    var btn = regForm.querySelector("button[type=submit]"); busy(btn, true, "Création…");
    try { if (firstRun) await A.setupFirstAdmin(f); else await A.registerOrganizer(f); location.href = dest; }
    catch (err) { banner(regForm, err.message || "Création impossible."); busy(btn, false); }
  });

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
