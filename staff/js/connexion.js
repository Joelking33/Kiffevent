(function () {
  "use strict";
  var A = window.SpaceAuth, ROLE = A.role;
  var HOME = { ADMIN: "tableau-de-bord.html", ORGANIZER: "index.html", STAFF: "tableau-de-bord.html" }[ROLE];
  var $ = function (s) { return document.querySelector(s); };
  var params = new URLSearchParams(location.search);
  var dest = A.safeNext(params.get("next"), HOME);
  if (A.session()) { location.replace(dest); return; }

  var loginForm = $("#loginForm"), regForm = $("#regForm");
  var canRegister = ROLE === "ORGANIZER" || (ROLE === "ADMIN" && !A.hasAccount());
  var firstRun = ROLE === "ADMIN" && !A.hasAccount();

  function banner(form, msg, ok) { var b = form.querySelector(".banner"); b.hidden = !msg; b.textContent = msg || ""; b.className = "banner" + (ok ? " ok" : ""); }
  function fieldErr(form, name, msg) { var i = form.elements[name]; if (!i) return; i.setAttribute("aria-invalid", msg ? "true" : "false"); var e = form.querySelector('[data-err="' + name + '"]'); if (e) e.textContent = msg || ""; }
  function clear(form) { Array.prototype.forEach.call(form.elements, function (i) { if (i.name) fieldErr(form, i.name, ""); }); banner(form, ""); }
  function busy(btn, on, label) { btn.disabled = on; if (on) { btn.dataset.l = btn.textContent; btn.textContent = label; } else btn.textContent = btn.dataset.l || btn.textContent; }

  function show(which) {
    loginForm.hidden = which !== "login"; if (regForm) regForm.hidden = which !== "reg";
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
    var btn = loginForm.querySelector("button[type=submit]"); busy(btn, true, "Connexion…");
    try { await A.login(email, pw); location.href = dest; }
    catch (err) { banner(loginForm, err.message || "Connexion impossible."); busy(btn, false); }
  });

  if (regForm) regForm.addEventListener("submit", async function (e) {
    e.preventDefault(); clear(regForm);
    var f = {}; Array.prototype.forEach.call(regForm.elements, function (i) { if (i.name) f[i.name] = i.value; });
    var bad = false;
    if (ROLE === "ORGANIZER" && !String(f.company).trim()) { fieldErr(regForm, "company", "Indiquez le nom de votre organisation."); bad = true; }
    if (!A.Validate.name(f.name)) { fieldErr(regForm, "name", A.MSG.name); bad = true; }
    if (!A.Validate.email(f.email)) { fieldErr(regForm, "email", A.MSG.email); bad = true; }
    if (!A.Validate.phone(f.phone)) { fieldErr(regForm, "phone", A.MSG.phone); bad = true; }
    if (!A.Validate.password(f.password)) { fieldErr(regForm, "password", A.MSG.password); bad = true; }
    else if (f.password !== f.confirm) { fieldErr(regForm, "confirm", "Les mots de passe ne correspondent pas."); bad = true; }
    if (bad) return;
    var btn = regForm.querySelector("button[type=submit]"); busy(btn, true, "Création…");
    try { if (firstRun) await A.setupFirstAdmin(f); else await A.registerOrganizer(f); location.href = dest; }
    catch (err) { banner(regForm, err.message || "Création impossible."); busy(btn, false); }
  });
})();
