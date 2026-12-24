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

/* ---------- Mode API : le serveur décide (signature, événement, état du billet) ---------- */
let apiEvents = [], apiEventId = null, apiBusy = false;
function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
function iconNode(name) { const s = el("span"); s.innerHTML = icon(name); return s.firstChild || s; }
function updateCounter() {
  const ev = apiEvents.find(e => e.id === apiEventId), c = $("scan-counter"); if (!c) return;
  c.hidden = !ev; if (ev) c.textContent = formatNumber(ev.scanned) + " / " + formatNumber(ev.total) + " billets contrôlés";
}
async function loadApiEvents() {
  try { apiEvents = (await KiffAPI.get("/staff/events")).events; } catch (e) { if (e.status === 401) { location.href = "connexion.html"; return false; } setStatus(apiErrorText(e), true); return false; }
  const sel = $("scan-event"); sel.textContent = "";
  apiEvents.forEach(e => { const o = el("option", "", e.title); o.value = e.id; sel.appendChild(o); });
  if (!apiEvents.some(e => e.id === apiEventId)) apiEventId = apiEvents.length ? apiEvents[0].id : null;
  sel.value = apiEventId || ""; sel.hidden = apiEvents.length < 2; updateCounter();
  return true;
}
const REFUSAL = { INVALID: ["Billet invalide", "QR code non reconnu."], WRONG_EVENT: ["Autre événement", "Ce billet est pour un autre événement."], ALREADY_USED: ["Billet déjà utilisé", "Billet déjà utilisé."], NOT_VALID: ["Billet non valide", "Billet non valide (remboursé ou non payé)."], EVENT_CLOSED: ["Événement non actif", "Événement non actif."] };
function showApiResult(r, errMsg) {
  const panel = $("scan-result-panel"); panel.textContent = "";
  let cls, ic, title, sub, t = null;
  if (errMsg) { cls = "invalid"; ic = "xCircle"; title = "Contrôle impossible"; sub = errMsg; }
  else if (r.result === "OK") { cls = "valid"; ic = "checkCircle"; title = "Billet valide"; sub = "Le participant peut entrer."; t = r.ticket; }
  else {
    const d = REFUSAL[r.code] || ["Billet refusé", ""]; title = d[0]; sub = r.message || d[1];
    if (r.code === "ALREADY_USED") { cls = "used"; ic = "alert"; if (r.usedAt) sub += " Validé à " + fmtTimeIso(r.usedAt) + "."; } else { cls = "invalid"; ic = "xCircle"; }
  }
  const box = el("div", "scan-result " + cls), icn = el("div", "sr-icon"); icn.appendChild(iconNode(ic));
  box.appendChild(icn); box.appendChild(el("div", "sr-title " + cls, title)); box.appendChild(el("div", "sr-sub", sub)); panel.appendChild(box);
  if (t) {
    const card = el("div", "participant-card"), av = el("div", "avatar", ini(t.participantName)); av.style.cssText = "width:44px;height:44px;";
    const mid = el("div"); mid.style.minWidth = "0"; mid.appendChild(el("div", "p-title", t.participantName)); const ev = apiEvents.find(e => e.id === apiEventId); mid.appendChild(el("div", "p-sub", ev ? ev.title : ""));
    card.appendChild(av); card.appendChild(mid); card.appendChild(el("span", "badge badge-blue", t.ticketType)); panel.appendChild(card);
    const det = el("div", "participant-detail"), row = el("div", "pd-row"), ic2 = el("span", "pd-icon"); ic2.appendChild(iconNode("ticket"));
    row.appendChild(ic2); row.appendChild(el("span", "pd-label", "N° billet")); row.appendChild(el("span", "pd-value", t.number)); det.appendChild(row); panel.appendChild(det);
  }
  const act = el("div", "result-actions"), btn = el("button", "btn btn-primary btn-block"); btn.id = "back-btn"; btn.type = "button"; btn.appendChild(iconNode("qrcode")); btn.appendChild(document.createTextNode("Revenir sur le QR code"));
  act.appendChild(btn); panel.appendChild(act); btn.addEventListener("click", backToScanner);
  const ok = !errMsg && r.result === "OK";
  if (navigator.vibrate) try { navigator.vibrate(ok ? 80 : [60, 40, 60]); } catch (e) { }
}
async function handleApiCode(raw) {
  if (apiBusy || showingResult) return;
  apiBusy = true; scanner.stop();
  try {
    if (!apiEventId) { showApiResult(null, "Aucun événement actif ne vous est assigné."); showView("result"); return; }
    let r, err = null;
    try { r = await KiffAPI.post("/staff/scan", { eventId: apiEventId, qr: String(raw) }); }
    catch (e) { if (e.status === 401) { location.href = "connexion.html"; return; } err = apiErrorText(e); }
    showApiResult(r, err); showView("result");
    if (!err) { await loadApiEvents(); }
  } finally { apiBusy = false; }
}

function handleCode(raw) {
  if (isApiMode()) { handleApiCode(raw); return; }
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

whenReady(async () => {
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
  if (isApiMode()) {
    $("scan-event").addEventListener("change", e => { apiEventId = e.target.value; updateCounter(); });
    if (await loadApiEvents() && !apiEvents.length) { setOverlay("xCircle", "Aucun événement actif ne vous est assigné."); camBtn.hidden = true; return; }
  }
  startCamera();
});
