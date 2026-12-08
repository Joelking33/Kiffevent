/* aide.html — formulaire de contact (enregistré localement tant que le backend n'existe pas) */
(function () {
  "use strict";
  const U = ClientUI, f = id => document.getElementById(id), form = f("ctForm");
  const me = ClientAPI.currentUser();
  if (me) { f("ctName").value = me.name; f("ctEmail").value = me.email; }
  form.addEventListener("submit", e => {
    e.preventDefault();
    const a = U.setError(f("ctName"), ClientAPI.Validate.name(f("ctName").value) ? "" : ClientAPI.MESSAGES.name);
    const b = U.setError(f("ctEmail"), ClientAPI.Validate.email(f("ctEmail").value) ? "" : ClientAPI.MESSAGES.email);
    const c = U.setError(f("ctMsg"), f("ctMsg").value.trim().length >= 10 ? "" : "Décrivez votre demande (10 caractères minimum).");
    if (!a || !b || !c) return;
    try {
      const list = JSON.parse(localStorage.getItem("kiffevent:supportMessages") || "[]");
      list.push({ name: f("ctName").value.trim(), email: f("ctEmail").value.trim(), message: f("ctMsg").value.trim(), at: new Date().toISOString() });
      localStorage.setItem("kiffevent:supportMessages", JSON.stringify(list));
    } catch (_) { U.formBanner(form, "Impossible d'enregistrer le message sur cet appareil.", "bad"); return; }
    form.reset(); if (me) { f("ctName").value = me.name; f("ctEmail").value = me.email; }
    U.formBanner(form, "Message enregistré. Notre équipe vous répondra dès que le support sera en ligne.", "ok");
  });
})();
