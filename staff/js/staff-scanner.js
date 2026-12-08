/**
 * KIFFEVENT STAFF — staff-scanner.js
 * Une vue à la fois : caméra (QR) -> résultat -> « Revenir sur le QR code ».
 */
const STAFF_NAME = (window.SpaceAuth && SpaceAuth.session() && SpaceAuth.session().name) || "Staff";
let scanner = null, cameraOn = false, torchOn = false, showingResult = false;

function ini(n) { return String(n || "?").split(" ").map(w => w[0]).slice(0, 2).join("").toUpperCase(); }
function $(id) { return document.getElementById(id); }

function showView(name) {
  showingResult = name === "result";
  $("view-scan").hidden = showingResult;
  $("view-result").hidden = !showingResult;
}

function showResult(r) {
  const t = r.ticket; const ev = loadAdminState().currentEvent;
  let cls, ic, title, sub;
  if (r.result === "VALID") { cls = "valid"; ic = "checkCircle"; title = "Billet valide"; sub = "Le participant peut entrer."; }
  else if (r.result === "ALREADY_USED") { cls = "used"; ic = "alert"; title = "Billet déjà utilisé"; sub = "Déjà validé à " + (t.usedAt || "—") + (t.usedBy ? " par " + t.usedBy : "") + "."; }
  else if (r.result === "WRONG_EVENT") { cls = "invalid"; ic = "xCircle"; title = "Autre événement"; sub = "Ce billet est pour « " + t.eventTitle + " », que vous n'êtes pas autorisé à contrôler."; }
  else { cls = "invalid"; ic = "xCircle"; title = "Billet invalide"; sub = t && t.status === "REFUNDED" ? "Ce billet a été remboursé." : "Aucun billet ne correspond à « " + r.code + " »."; }
  let html = '<div class="scan-result ' + cls + '"><div class="sr-icon">' + icon(ic) + '</div><div class="sr-title ' + cls + '">' + title + '</div><div class="sr-sub">' + escapeHTML(sub) + "</div></div>";
  if (t && r.result !== "NOT_FOUND" && r.result !== "WRONG_EVENT") {
    html += '<div class="participant-card"><div class="avatar" style="width:44px;height:44px;">' + escapeHTML(ini(t.participantName)) + '</div><div style="min-width:0;"><div class="p-title">' + escapeHTML(t.participantName) + '</div><div class="p-sub">' + escapeHTML(t.eventTitle) + '</div></div><span class="badge badge-blue">' + escapeHTML(t.ticketType) + "</span></div>" +
      '<div class="participant-detail"><div class="pd-row"><span class="pd-icon">' + icon("ticket") + '</span><span class="pd-label">N° billet</span><span class="pd-value">' + escapeHTML(t.number) + "</span></div>" +
      '<div class="pd-row"><span class="pd-icon">' + icon("calendar") + '</span><span class="pd-label">Émis le</span><span class="pd-value">' + escapeHTML(t.date + " · " + t.time) + "</span></div>" +
      (ev && ev.location ? '<div class="pd-row"><span class="pd-icon">' + icon("mapPin") + '</span><span class="pd-label">Lieu</span><span class="pd-value">' + escapeHTML(ev.location) + "</span></div>" : "") + "</div>";
  }
  html += '<div class="result-actions"><button class="btn btn-primary btn-block" id="back-btn" type="button">' + icon("qrcode") + "Revenir sur le QR code</button></div>";
  $("scan-result-panel").innerHTML = html;
  $("back-btn").addEventListener("click", backToScanner);
}

function handleCode(raw) {
  if (showingResult) return;
  scanner.stop();
  const me = window.SpaceAuth && SpaceAuth.refresh();
  if (!me) { location.href = "connexion.html"; return; }          // compte désactivé entre-temps
  const r = validateScannedTicket(raw, me.name, me.assignedEventIds);
  showResult(r); showView("result");
  if (navigator.vibrate) try { navigator.vibrate(r.result === "VALID" ? 80 : [60, 40, 60]); } catch (e) { }
}

function backToScanner() { showView("scan"); startCamera(); }

function setOverlay(iconName, text) { $("scan-overlay").innerHTML = iconName ? icon(iconName) + "<span>" + escapeHTML(text) + "</span>" : ""; }
function setStatus(text, err) { const el = $("scan-status"); el.textContent = text || ""; el.className = "scan-status" + (err ? " err" : ""); }
function startCamera() { setStatus("Demande d'accès à la caméra..."); $("camera-btn").hidden = true; scanner.start(); }

document.addEventListener("DOMContentLoaded", () => {
  const torchBtn = $("torch-btn"), laser = $("scan-laser"), camBtn = $("camera-btn");
  scanner = createQrScanner({
    videoEl: $("scan-video"), canvasEl: $("scan-canvas"), onDecode: handleCode,
    onStatus: st => {
      cameraOn = st === "RUNNING"; laser.hidden = !cameraOn;
      if (st === "RUNNING") { setOverlay(null); setStatus("Caméra active. Présentez un QR code."); torchBtn.hidden = !scanner.torchSupported(); }
      else { torchBtn.hidden = true; torchOn = false; torchBtn.classList.remove("active"); torchBtn.querySelector("span").textContent = "Activer la lampe torche"; }
    },
    onError: e => {
      setOverlay("xCircle", e.message); setStatus("", true);
      camBtn.innerHTML = icon("camera") + "Réessayer"; camBtn.hidden = false;
    },
  });
  camBtn.addEventListener("click", startCamera);
  torchBtn.addEventListener("click", async () => {
    const ok = await scanner.setTorch(!torchOn);
    if (!ok) { showToast("Lampe torche indisponible sur cet appareil", "error"); return; }
    torchOn = !torchOn; torchBtn.classList.toggle("active", torchOn);
    torchBtn.querySelector("span").textContent = torchOn ? "Éteindre la lampe torche" : "Activer la lampe torche";
  });
  window.addEventListener("pagehide", () => scanner.stop());
  document.addEventListener("visibilitychange", () => { if (document.hidden && cameraOn) scanner.stop(); else if (!document.hidden && !showingResult && !cameraOn) startCamera(); });
  startCamera();
});
