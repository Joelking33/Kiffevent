/* staff/acces.html — lien de l'événement + identifiant personnel -> session sur cet appareil */
(function () {
  "use strict";
  var A = window.SpaceAuth, $ = function (s) { return document.querySelector(s); };
  var token = new URLSearchParams(location.search).get("e") || "";
  var info = A.eventInfo(token), msg = $("#msg"), form = $("#codeForm");
  function bad(t) { msg.hidden = false; msg.textContent = t; }
  function go() { $("#go").style.display = "block"; form.hidden = true; setTimeout(function () { location.href = "scanner-controle.html"; }, 1200); }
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
