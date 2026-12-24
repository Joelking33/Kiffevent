/* mot-de-passe-oublie.html — demande de code puis nouveau mot de passe */
(function () {
  "use strict";
  const U = ClientUI, req = document.getElementById("requestForm"), reset = document.getElementById("resetForm");
  let email = "";

  req.addEventListener("submit", async e => {
    e.preventDefault();
    U.formBanner(req, "");
    const el = document.getElementById("email");
    if (!U.setError(el, ClientAPI.Validate.email(el.value) ? "" : ClientAPI.MESSAGES.email)) return;
    const btn = document.getElementById("requestBtn"); U.busy(btn, true, "Envoi…");
    try {
      const r = await ClientAPI.requestPasswordReset(el.value);
      email = el.value.trim();
      req.hidden = true; reset.hidden = false;
      document.getElementById("au-sub").textContent = "Si un compte existe pour " + email + ", un code de réinitialisation a été préparé. Il est valable 15 minutes.";
      const b = document.getElementById("demoBanner");
      b.hidden = KiffAPI.isApi();
      if (!KiffAPI.isApi()) b.textContent = r.demoCode ? "Mode démonstration (sans serveur d'e-mail) : votre code est " + r.demoCode + "." : "Mode démonstration : aucun compte ne correspond à cette adresse.";
      document.getElementById("code").focus();
    } catch (err) { U.busy(btn, false); U.formBanner(req, err.message, "bad"); }
  });

  reset.addEventListener("submit", async e => {
    e.preventDefault();
    const code = document.getElementById("code"), pwd = document.getElementById("password");
    const a = U.setError(code, /^\d{6}$/.test(code.value.trim()) ? "" : "Saisissez le code à 6 chiffres.");
    const b = U.setError(pwd, ClientAPI.Validate.password(pwd.value) ? "" : ClientAPI.MESSAGES.password);
    if (!a || !b) return;
    const btn = document.getElementById("resetBtn"); U.busy(btn, true, "Enregistrement…");
    try { await ClientAPI.resetPassword({ email, code: code.value, password: pwd.value }); location.href = "connexion.html?reset=1"; }
    catch (err) { U.busy(btn, false); U.setError(code, err.code === "BAD_CODE" ? err.message : ""); if (err.code !== "BAD_CODE") U.formBanner(reset, err.message, "bad"); }
  });
})();
