/* inscription.html — création d'un compte client */
(async function () {
  "use strict";
  await ClientAPI.ready();
  const U = ClientUI, V = ClientAPI.Validate, M = ClientAPI.MESSAGES, form = document.getElementById("signupForm");
  if (ClientAPI.currentUser()) { U.goAfterLogin("mes-billets.html"); return; }
  const next = new URLSearchParams(location.search).get("next");
  if (next && U.safeNext(next)) document.getElementById("toLogin").href = "connexion.html?next=" + encodeURIComponent(next);

  U.mountGoogle(document.getElementById("googleBox"), () => U.goAfterLogin("mes-billets.html"));

  const rules = {
    name: el => V.name(el.value) ? "" : M.name,
    email: el => V.email(el.value) ? "" : M.email,
    phone: el => !el.value.trim() || V.phone(el.value) ? "" : M.phone,
    password: el => V.password(el.value) ? "" : M.password
  };
  Object.keys(rules).forEach(k => form[k].addEventListener("blur", () => U.setError(form[k], rules[k](form[k]))));

  form.addEventListener("submit", async e => {
    e.preventDefault();
    U.formBanner(form, "");
    let ok = true;
    Object.keys(rules).forEach(k => { if (!U.setError(form[k], rules[k](form[k]))) ok = false; });
    const acc = document.getElementById("accept"), accErr = document.getElementById("accept-err");
    accErr.textContent = acc.checked ? "" : "Acceptez les conditions pour créer votre compte.";
    if (!acc.checked) ok = false;
    if (!ok) { const bad = form.querySelector('[aria-invalid="true"]'); if (bad) bad.focus(); return; }
    const btn = document.getElementById("submitBtn"); U.busy(btn, true, "Création du compte…");
    try {
      await ClientAPI.register({ name: form.name.value, email: form.email.value, phone: form.phone.value, password: form.password.value });
      U.goAfterLogin("mes-billets.html");
    } catch (err) {
      U.busy(btn, false);
      if (err.code === "EMAIL_TAKEN") U.setError(form.email, err.message); else U.formBanner(form, err.message, "bad");
    }
  });
})();
