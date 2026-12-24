/* profil.html — informations personnelles, mot de passe, activité */
(async function () {
  "use strict";
  await ClientAPI.ready();
  const U = ClientUI, V = ClientAPI.Validate, M = ClientAPI.MESSAGES;
  const me = U.requireAuth(); if (!me) return;
  const f = id => document.getElementById(id);
  f("name").value = me.name; f("email").value = me.email; f("phone").value = me.phone || "";

  f("infoForm").addEventListener("submit", async e => {
    e.preventDefault();
    const a = U.setError(f("name"), V.name(f("name").value) ? "" : M.name), b = U.setError(f("phone"), !f("phone").value.trim() || V.phone(f("phone").value) ? "" : M.phone);
    if (!a || !b) return;
    const btn = f("infoBtn"); U.busy(btn, true, "Enregistrement…");
    try { await ClientAPI.updateProfile({ name: f("name").value, phone: f("phone").value }); U.toast("Profil mis à jour."); U.busy(btn, false); const n = document.querySelector(".user-nm"); if (n) n.textContent = f("name").value.trim().split(/\s+/)[0]; }
    catch (err) { U.busy(btn, false); U.formBanner(f("infoForm"), err.message, "bad"); }
  });

  f("pwdForm").addEventListener("submit", async e => {
    e.preventDefault();
    const a = U.setError(f("current"), f("current").value ? "" : "Saisissez votre mot de passe actuel."), b = U.setError(f("next"), V.password(f("next").value) ? "" : M.password);
    if (!a || !b) return;
    const btn = f("pwdBtn"); U.busy(btn, true, "Enregistrement…");
    try { await ClientAPI.changePassword({ current: f("current").value, next: f("next").value }); U.busy(btn, false); e.target.reset(); U.toast("Mot de passe modifié."); }
    catch (err) { U.busy(btn, false); if (err.code === "BAD_CREDENTIALS") U.setError(f("current"), err.message); else U.setError(f("next"), err.message); }
  });

  f("logoutBtn").addEventListener("click", async () => { await ClientAPI.logout(); location.href = "connexion.html"; });

  Promise.all([ClientAPI.getMyTickets(), ClientAPI.getFavorites()]).then(([t, fav]) => {
    const valid = t.filter(x => x.status === "VALID").length;
    f("pfStats").innerHTML = '<div class="pf-stat"><strong>' + t.length + "</strong><span>Billets achetés</span></div>" + '<div class="pf-stat"><strong>' + valid + "</strong><span>Billets valides</span></div>" + '<div class="pf-stat"><strong>' + fav.length + "</strong><span>Favoris</span></div>";
  }).catch(() => { f("pfStats").textContent = ""; });

  document.getElementById("exportBtn").addEventListener("click", async () => {
    try {
      const data = await ClientAPI.exportMyData(), a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" })); a.download = "mes-donnees-kiffevent.json";
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 500);
    } catch (e) { U.toast(e.message); }
  });
  document.getElementById("delBtn").addEventListener("click", () => {
    const d = U.openDialog('<div class="mb-dialog"><h2>Supprimer mon compte</h2><p class="mb-sub">Action définitive. Vos favoris et vos coordonnées sont effacés ; l\'historique des paiements est conservé de façon anonyme (obligation comptable).</p><form id="delForm" novalidate><div class="u-field"><label for="delPwd">Confirmez avec votre mot de passe</label><input id="delPwd" type="password" autocomplete="current-password"><span class="u-err" id="delErr" role="alert"></span></div><button class="u-btn u-danger" type="submit">Supprimer définitivement</button></form></div>');
    d.el.querySelector("#delForm").addEventListener("submit", async e => {
      e.preventDefault(); const btn = e.target.querySelector("button"), err = d.el.querySelector("#delErr"); err.textContent = ""; btn.disabled = true;
      try { await ClientAPI.deleteAccount({ password: d.el.querySelector("#delPwd").value }); location.href = "../index.html"; }
      catch (x) { err.textContent = x.message; btn.disabled = false; }
    });
  });
})();
