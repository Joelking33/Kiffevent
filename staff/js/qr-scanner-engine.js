/**
 * KIFFEVENT STAFF — qr-scanner-engine.js
 * Lecture caméra réelle (getUserMedia) + décodage QR (jsQR).
 * createQrScanner({videoEl, canvasEl, onDecode, onError, onStatus}) -> {start, stop, setTorch}
 */
function createQrScanner(opts) {
  const video = opts.videoEl, canvas = opts.canvasEl;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  let stream = null, raf = 0, running = false, lastCode = "", lastAt = 0;
  const status = s => opts.onStatus && opts.onStatus(s);
  const fail = (code, message) => { status("STOPPED"); opts.onError && opts.onError({ code, message }); };

  function tick() {
    if (!running) return;
    if (video.readyState >= 2 && video.videoWidth) {
      const w = video.videoWidth, h = video.videoHeight;
      const scale = Math.min(1, 640 / Math.max(w, h));
      canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const res = (typeof jsQR === "function") ? jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" }) : null;
      if (res && res.data) {
        const now = Date.now();
        if (res.data !== lastCode || now - lastAt > 1500) { lastCode = res.data; lastAt = now; opts.onDecode && opts.onDecode(res.data); }
      }
    }
    raf = requestAnimationFrame(tick);
  }

  async function start() {
    if (running) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return fail("NO_CAMERA_API", window.isSecureContext ? "Caméra non supportée par ce navigateur." : "La caméra exige une connexion sécurisée (HTTPS) ou localhost.");
    }
    status("REQUESTING");
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
    } catch (e) {
      const n = e && e.name;
      if (n === "NotAllowedError" || n === "SecurityError") return fail("PERMISSION_DENIED", "Accès à la caméra refusé. Autorisez-la dans les réglages du navigateur.");
      if (n === "NotFoundError" || n === "OverconstrainedError") return fail("NO_CAMERA_FOUND", "Aucune caméra détectée sur cet appareil.");
      return fail("UNKNOWN", "Impossible de démarrer la caméra.");
    }
    video.srcObject = stream;
    try { await video.play(); } catch (e) { /* autoplay géré par l'attribut */ }
    running = true; lastCode = ""; status("RUNNING");
    raf = requestAnimationFrame(tick);
  }

  function stop() {
    running = false; cancelAnimationFrame(raf);
    if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
    video.srcObject = null; status("STOPPED");
  }

  async function setTorch(on) {
    try {
      const track = stream && stream.getVideoTracks()[0];
      const caps = track && track.getCapabilities ? track.getCapabilities() : {};
      if (!caps.torch) return false;
      await track.applyConstraints({ advanced: [{ torch: !!on }] });
      return true;
    } catch (e) { return false; }
  }
  function torchSupported() {
    try { const t = stream && stream.getVideoTracks()[0]; return !!(t && t.getCapabilities && t.getCapabilities().torch); } catch (e) { return false; }
  }
  return { start, stop, setTorch, torchSupported };
}
