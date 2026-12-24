/* Activation de la double authentification (admin, mode API) : mot de passe -> secret + QR -> code -> codes de secours. */
(function () {
  "use strict";
  var A = window.SpaceAuth, $ = function (s) { return document.querySelector(s); };
  if (!A || !A.isApi()) { $("#pwForm").hidden = true; var b0 = $("#mfaBanner"); b0.hidden = false; b0.textContent = "La double authentification n'est disponible qu'avec le serveur."; return; }
  function banner(t, ok) { var b = $("#mfaBanner"); b.hidden = !t; b.textContent = t || ""; b.className = "banner" + (ok ? " ok" : ""); }
  function ferr(n, t) { var e = document.querySelector('[data-err="' + n + '"]'); if (e) e.textContent = t || ""; }
  A.ready.then(function (me) {
    if (me.mfaEnabled) { $("#pwForm").hidden = true; $("#sub").textContent = "La double authentification est déjà active sur votre compte."; $("#alreadyBox").hidden = false; }
  });
  $("#pwForm").addEventListener("submit", async function (e) {
    e.preventDefault(); banner(""); ferr("password", "");
    var pw = $("#m-password").value; if (!pw) { ferr("password", "Saisissez votre mot de passe."); return; }
    var btn = e.target.querySelector("button"); btn.disabled = true;
    try {
      var r = await KiffAPI.post("/me/mfa/setup", { password: pw });
      $("#mfaSecret").textContent = r.secret; renderRealQR($("#mfaQr"), r.otpauthUrl, 220);
      $("#pwForm").hidden = true; $("#codeForm").hidden = false; $("#m-code").focus();
    } catch (err) { banner(err.message); btn.disabled = false; }
  });
  $("#codeForm").addEventListener("submit", async function (e) {
    e.preventDefault(); banner(""); ferr("code", "");
    var code = $("#m-code").value.trim(); if (!/^\d{6}$/.test(code)) { ferr("code", "Saisissez le code à 6 chiffres."); return; }
    var btn = e.target.querySelector("button[type=submit]"); btn.disabled = true;
    try {
      var r = await KiffAPI.post("/me/mfa/enable", { code: code });
      var ul = $("#recoveryList"); ul.textContent = "";
      (r.recoveryCodes || []).forEach(function (c) { var li = document.createElement("li"); li.textContent = c; ul.appendChild(li); });
      $("#codeForm").hidden = true; $("#doneBox").hidden = false; $("#title").textContent = "Double authentification activée"; $("#sub").textContent = "";
      await A.fetchMe();
    } catch (err) { banner(err.message); btn.disabled = false; }
  });
})();
