/* connexion.html — formulaire de connexion */
(async function () {
  "use strict";
  await ClientAPI.ready();
  const U = ClientUI, form = document.getElementById("loginForm");
  U.mountGoogle(document.getElementById("googleBox"), () => U.goAfterLogin("mes-billets.html"));
  const next = new URLSearchParams(location.search).get("next");
  if (ClientAPI.currentUser()) { U.goAfterLogin("mes-billets.html"); return; }
  if (next && U.safeNext(next)) document.getElementById("toSignup").href = "inscription.html?next=" + encodeURIComponent(next);
  if (new URLSearchParams(location.search).get("reset") === "1") U.formBanner(form, "Mot de passe modifié. Vous pouvez vous connecter.", "ok");

  form.addEventListener("submit", async e => {
    e.preventDefault();
    const email = form.email, pwd = form.password, btn = document.getElementById("submitBtn");
    U.formBanner(form, "");
    const okE = U.setError(email, ClientAPI.Validate.email(email.value) ? "" : ClientAPI.MESSAGES.email);
    const okP = U.setError(pwd, pwd.value ? "" : "Saisissez votre mot de passe.");
    if (!okE || !okP) return;
    U.busy(btn, true, "Connexion…");
    try { await ClientAPI.login({ email: email.value, password: pwd.value }); U.goAfterLogin("mes-billets.html"); }
    catch (err) { U.busy(btn, false); U.formBanner(form, err.message, "bad"); }
  });
})();
