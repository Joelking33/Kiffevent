/* staff/acces.html — lien de l'événement + identifiant personnel -> session sur cet appareil */
(function () {
  "use strict";
  var A = window.SpaceAuth, $ = function (s) { return document.querySelector(s); };
  var qs = new URLSearchParams(location.search);
  var API = A.isApi();
  var token = qs.get("t") || qs.get("e") || "";                 // lien serveur : ?t=… (ancien format démo : ?e=…)
  var msg = $("#msg"), form = $("#codeForm");
  function bad(t) { msg.hidden = false; msg.textContent = t; }
  function go() { $("#go").style.display = "block"; form.hidden = true; setTimeout(function () { location.href = "scanner-controle.html"; }, 1200); }
  function bind(onSubmit) {
    form.hidden = false; $("#code").focus();
    $("#code").addEventListener("input", function (e) { var v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8); e.target.value = v.length > 4 ? v.slice(0, 4) + "-" + v.slice(4) : v; });
    form.addEventListener("submit", async function (e) {
      e.preventDefault(); msg.hidden = true; var btn = form.querySelector("button"); btn.disabled = true;
      try { var me = await onSubmit(); $("#title").textContent = "Bienvenue " + me.name; history.replaceState(null, "", "acces.html"); go(); }
      catch (err) { bad(err.message); btn.disabled = false; }
    });
  }
  if (API) {
    /* Mode API : le lien contient le secret de l'événement ; le serveur vérifie lien + identifiant et ouvre la session (cookie HttpOnly). */
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) { $("#title").textContent = "Lien non valable"; bad("Ce lien n'est plus valable. Demandez le lien actuel à votre organisateur."); return; }
    $("#sub").textContent = "Saisissez votre identifiant personnel pour accéder au contrôle des billets.";
    bind(async function () {
      if (!/^[A-Z0-9]{4}-?[A-Z0-9]{4}$/.test($("#code").value)) { var er = new Error("Identifiant incorrect. Vérifiez-le auprès de votre organisateur."); throw er; }
      var r = await KiffAPI.post("/staff/access", { token: token, code: $("#code").value }); await A.fetchMe();
      $("#sub").textContent = r.event ? r.event.title : ""; return r.user;
    });
    return;
  }
  var info = A.eventInfo(token);
  if (!info) { $("#title").textContent = "Lien non valable"; bad("Ce lien n'est plus valable. Demandez le lien actuel à votre organisateur."); return; }
  var d = info.date ? info.date.split("-").reverse().join("/") : "";
  $("#sub").textContent = info.title + (d ? " — " + d : "") + (info.place ? " · " + info.place : "");
  var cur = A.session();
  if (cur && cur.role === "STAFF" && cur.eventId === info.eventId && A.refresh()) { $("#title").textContent = "Bon retour " + cur.name; go(); return; }
  form.hidden = false; $("#code").focus();
  $("#code").addEventListener("input", function (e) { var v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8); e.target.value = v.length > 4 ? v.slice(0, 4) + "-" + v.slice(4) : v; });
  form.addEventListener("submit", async function (e) {
    e.preventDefault(); msg.hidden = true; var btn = form.querySelector("button"); btn.disabled = true;
    try { var me = await A.redeemAccess(token, $("#code").value); $("#title").textContent = "Bienvenue " + me.name; history.replaceState(null, "", "acces.html"); go(); }
    catch (err) { bad(err.message); btn.disabled = false; }
  });
})();
