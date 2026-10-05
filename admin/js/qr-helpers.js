/**
 * KIFFEVENT — qr-helpers.js
 * Génère un VRAI QR code (lib qrcode-generator, MIT) lisible par le scanner Staff.
 */
function renderRealQR(canvas, text, sizePx) {
  const qr = qrcode(0, "M");
  qr.addData(String(text));
  qr.make();
  const n = qr.getModuleCount();
  const margin = 2;
  const total = n + margin * 2;
  const cell = Math.max(2, Math.floor((sizePx || 220) / total));
  canvas.width = canvas.height = cell * total;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#0F172A";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (qr.isDark(r, c)) ctx.fillRect((c + margin) * cell, (r + margin) * cell, cell, cell);
  }
}
