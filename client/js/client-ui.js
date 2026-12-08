/* ==========================================================
   client-ui.js — éléments d'interface communs à l'espace Client
   (menu utilisateur dans l'en-tête, protection des pages, états
   chargement / erreur / vide, erreurs de formulaire, vrai QR code)
   À charger après client-api.js
   ========================================================== */
(function () {
  "use strict";

  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const initials = name => String(name || "?").trim().split(/\s+/).map(w => w[0]).slice(0, 2).join("").toUpperCase();

  /* Icônes (même jeu que les pages, en ligne pour pouvoir les injecter partout) */
  const PATHS = {
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    ticket: '<path d="M3 9.5V6.8A1.8 1.8 0 0 1 4.8 5h14.4A1.8 1.8 0 0 1 21 6.8v2.7a2.5 2.5 0 0 0 0 5v2.7a1.8 1.8 0 0 1-1.8 1.8H4.8A1.8 1.8 0 0 1 3 17.2v-2.7a2.5 2.5 0 0 0 0-5z"/><path d="M14 5v14" stroke-dasharray="2 2.4"/>',
    heart: '<path d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 3.6 4.5 6.9 4.5c2 0 3.5 1 5.1 3 1.6-2 3.1-3 5.1-3 3.3 0 5.3 3.1 4.1 6.6-1.7 4.8-9.2 9.4-9.2 9.4z"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2.4"/><path d="M4 6.5l7.3 5.8a1.2 1.2 0 0 0 1.4 0L20 6.5"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2.2"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    alert: '<path d="M12 3.5l9.5 16.5h-19z"/><path d="M12 10v4.5M12 17.5v.01"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2.6"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    pin: '<path d="M12 21.5s7-6.1 7-11.6a7 7 0 0 0-14 0c0 5.5 7 11.6 7 11.6z"/><circle cx="12" cy="10" r="2.5"/>',
    download: '<path d="M12 3v13M7 12l5 5 5-5"/><path d="M4 20h16"/>',
    qr: '<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"/><rect x="8" y="8" width="3" height="3"/><rect x="13" y="8" width="3" height="3"/><rect x="8" y="13" width="3" height="3"/><path d="M13 13h3v3"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 8v.01"/>',
    arrow: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'
  };
  const icon = (n, cls) => '<svg class="u-i ' + (cls || "") + '" viewBox="0 0 24 24" aria-hidden="true">' + (PATHS[n] || "") + "</svg>";

  const inClientDir = /\/client\/[^/]*$/.test(location.pathname) || /\/client\/?$/.test(location.pathname);
  const toClient = file => (inClientDir ? "" : "client/") + file;   // chemin d'une page client depuis la page courante

  /* ---------- Toast (si la page n'a pas son propre #toast) ---------- */
  function toast(message) {
    if (typeof window.showToast === "function" && document.getElementById("toast")) { window.showToast(message); return; }
    let t = document.getElementById("u-toast");
    if (!t) { t = document.createElement("div"); t.id = "u-toast"; t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
    t.textContent = message; t.classList.add("show");
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 2600);
  }

  /* ---------- Page protégée ---------- */
  function currentPageRef() { return location.pathname.split("/").pop() + location.search; }
  function safeNext(v) {                                  // seulement une page client relative (pas d'URL externe)
    return /^[a-z0-9\-]+\.html(\?[a-zA-Z0-9\-_=&%.]*)?$/.test(v || "") ? v : "";
  }
  function requireAuth() {
    const me = ClientAPI.currentUser();
    if (!me) { location.replace("connexion.html?next=" + encodeURIComponent(currentPageRef())); return null; }
    return me;
  }
  function goAfterLogin(fallback) {
    const next = safeNext(new URLSearchParams(location.search).get("next"));
    location.href = next || fallback || "mes-billets.html";
  }

  /* ---------- Menu utilisateur dans l'en-tête ---------- */
  function mountAuthNav() {
    const me = ClientAPI.currentUser();
    const guests = document.querySelectorAll('[data-auth="guest"]');
    if (!me) { guests.forEach(g => g.hidden = false); return; }
    guests.forEach(g => g.hidden = true);
    if (document.querySelector(".user-menu")) return;
    const host = (guests[0] && guests[0].parentNode) || document.querySelector(".top-actions, .nav-actions");
    if (!host) return;
    const wrap = document.createElement("div");
    wrap.className = "user-menu";
    wrap.innerHTML =
      '<button class="user-chip" type="button" aria-haspopup="menu" aria-expanded="false"><span class="user-av" aria-hidden="true">' + esc(initials(me.name)) + '</span><span class="user-nm">' + esc(me.name.split(" ")[0]) + "</span></button>" +
      '<div class="user-dd" role="menu" hidden>' +
      '<div class="user-dd-head"><strong>' + esc(me.name) + "</strong><span>" + esc(me.email) + "</span></div>" +
      '<a role="menuitem" href="' + toClient("mes-billets.html") + '">' + icon("ticket") + "Mes billets</a>" +
      '<a role="menuitem" href="' + toClient("favoris.html") + '">' + icon("heart") + "Mes favoris</a>" +
      '<a role="menuitem" href="' + toClient("profil.html") + '">' + icon("user") + "Mon profil</a>" +
      '<button role="menuitem" type="button" data-logout>' + icon("logout") + "Se déconnecter</button></div>";
    host.insertBefore(wrap, guests[0] || host.firstChild);
    const btn = wrap.querySelector(".user-chip"), dd = wrap.querySelector(".user-dd");
    const close = () => { dd.hidden = true; btn.setAttribute("aria-expanded", "false"); };
    btn.addEventListener("click", e => { e.stopPropagation(); const open = dd.hidden; dd.hidden = !open; btn.setAttribute("aria-expanded", String(open)); });
    document.addEventListener("click", e => { if (!e.target.closest(".user-menu")) close(); });
    document.addEventListener("keydown", e => { if (e.key === "Escape") close(); });
    wrap.querySelector("[data-logout]").addEventListener("click", async () => { await ClientAPI.logout(); location.href = toClient("connexion.html"); });
  }

  /* ---------- États d'une zone de contenu ---------- */
  const stateBox = (cls, ic, title, sub, extra) =>
    '<div class="u-state ' + cls + '"><div class="u-state-ic">' + icon(ic) + "</div><h2>" + esc(title) + "</h2>" + (sub ? "<p>" + esc(sub) + "</p>" : "") + (extra || "") + "</div>";
  const state = {
    loading: (el, msg) => { el.innerHTML = '<div class="u-state is-loading" role="status"><span class="u-spin" aria-hidden="true"></span><p>' + esc(msg || "Chargement…") + "</p></div>"; },
    empty: (el, ic, title, sub, actionHtml) => { el.innerHTML = stateBox("is-empty", ic, title, sub, actionHtml); },
    error: (el, message, retry) => {
      el.innerHTML = stateBox("is-error", "alert", "Une erreur est survenue", message || "Impossible de charger les données.", retry ? '<button class="u-btn" type="button" data-retry>Réessayer</button>' : "");
      const b = el.querySelector("[data-retry]"); if (b) b.addEventListener("click", retry);
    }
  };

  /* ---------- Erreurs de formulaire ---------- */
  function setError(input, message) {
    const f = input.closest(".u-field") || input.parentNode;
    let p = f.querySelector(".u-err");
    if (!p) { p = document.createElement("p"); p.className = "u-err"; p.id = (input.id || "f") + "-err"; p.setAttribute("role", "alert"); f.appendChild(p); }
    p.textContent = message || "";
    input.setAttribute("aria-invalid", message ? "true" : "false");
    if (message) input.setAttribute("aria-describedby", p.id); else input.removeAttribute("aria-describedby");
    return !message;
  }
  function formBanner(form, message, kind) {
    let b = form.querySelector(".u-banner");
    if (!b) { b = document.createElement("div"); b.className = "u-banner"; b.setAttribute("role", "alert"); form.insertBefore(b, form.firstChild); }
    b.className = "u-banner " + (kind || "bad"); b.textContent = message || ""; b.hidden = !message;
  }
  function busy(btn, on, label) {
    if (on) { btn._t = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="u-spin sm" aria-hidden="true"></span>' + esc(label || "Veuillez patienter…"); }
    else { btn.disabled = false; if (btn._t) btn.innerHTML = btn._t; }
  }

  /* ---------- Vrai QR code (qrcode-generator) ---------- */
  function qrMatrix(text) { const q = qrcode(0, "M"); q.addData(String(text)); q.make(); return q; }
  function qrSvg(text, size) {                            // SVG scannable (utilisé dans la page et l'impression)
    const q = qrMatrix(text), n = q.getModuleCount(), m = 2, t = n + m * 2;
    let d = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += "M" + (c + m) + " " + (r + m) + "h1v1h-1z";
    return '<svg viewBox="0 0 ' + t + " " + t + '" width="' + size + '" height="' + size + '" role="img" aria-label="QR code du billet ' + esc(text) + '" shape-rendering="crispEdges"><rect width="' + t + '" height="' + t + '" fill="#fff"/><path fill="#0F172A" d="' + d + '"/></svg>';
  }
  function qrCanvas(canvas, text, px) {
    const q = qrMatrix(text), n = q.getModuleCount(), m = 2, t = n + m * 2, cell = Math.max(2, Math.floor((px || 260) / t));
    canvas.width = canvas.height = cell * t;
    const ctx = canvas.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.fillStyle = "#0F172A";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) ctx.fillRect((c + m) * cell, (r + m) * cell, cell, cell);
  }

  /* ---------- Fenêtre modale simple (focus + Échap) ---------- */
  function openDialog(html, onClose) {
    const prev = document.activeElement;
    const ov = document.createElement("div"); ov.className = "u-overlay";
    ov.innerHTML = '<div class="u-dialog" role="dialog" aria-modal="true"><button class="u-x" type="button" aria-label="Fermer">&times;</button>' + html + "</div>";
    document.body.appendChild(ov); document.body.classList.add("no-scroll");
    const close = () => { ov.remove(); document.body.classList.remove("no-scroll"); document.removeEventListener("keydown", key); if (prev && prev.focus) prev.focus(); if (onClose) onClose(); };
    const key = e => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", key);
    ov.addEventListener("click", e => { if (e.target === ov) close(); });
    ov.querySelector(".u-x").addEventListener("click", close);
    ov.querySelector(".u-x").focus();
    return { el: ov.firstChild, close };
  }

  document.addEventListener("DOMContentLoaded", mountAuthNav);

  /* Fichier agenda (.ics) : heure locale flottante, durée par défaut 4 h */
  function downloadIcs(ev, ticket) {
    const p = ev.dateISO.split("-"), t = /(\d{1,2})h(\d{2})?/.exec(ev.time || "") || [];
    const z = n => String(n).padStart(2, "0"), start = new Date(+p[0], +p[1] - 1, +p[2], +t[1] || 0, +t[2] || 0), end = new Date(start.getTime() + 4 * 3600e3);
    const f = d => d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + "T" + z(d.getHours()) + z(d.getMinutes()) + "00";
    const e = v => String(v || "").replace(/[\\;,]/g, m => "\\" + m).replace(/\r?\n/g, "\\n");
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//KiffEvent//FR", "CALSCALE:GREGORIAN", "BEGIN:VEVENT", "UID:" + (ticket ? ticket.number : ev.id) + "@kiffevent", "DTSTAMP:" + f(new Date()), "DTSTART:" + f(start), "DTEND:" + f(end),
      "SUMMARY:" + e(ev.title), "LOCATION:" + e([ev.place, ev.city].filter(Boolean).join(", ")), "DESCRIPTION:" + e(ticket ? "Billet " + ticket.ticketType + " — " + ticket.number : ev.title), "END:VEVENT", "END:VCALENDAR"];
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" }));
    a.download = (ev.id || "evenement") + ".ics"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 500);
  }

  /* Information stockage local (aucun traceur) + état de connexion */
  function mountNotice() {
    try { if (localStorage.getItem("kiffevent:notice") === "1") return; } catch (_) { return; }
    const d = document.createElement("div"); d.className = "u-notice"; d.setAttribute("role", "region"); d.setAttribute("aria-label", "Information sur le stockage local");
    d.innerHTML = '<p>KiffEvent utilise uniquement le stockage de votre navigateur pour votre session et votre panier. Aucun traceur publicitaire. <a href="' + toClient("confidentialite.html") + '">En savoir plus</a></p><button type="button" class="u-btn">J\'ai compris</button>';
    d.querySelector("button").addEventListener("click", () => { try { localStorage.setItem("kiffevent:notice", "1"); } catch (_) {} d.remove(); });
    document.body.appendChild(d);
  }
  window.addEventListener("offline", () => toast("Vous êtes hors connexion."));
  window.addEventListener("online", () => toast("Connexion rétablie."));
  document.addEventListener("DOMContentLoaded", mountNotice);

  /* Bouton « Continuer avec Google » (GIS). Sans identifiant client configuré : bouton explicatif. */
  function mountGoogle(box, onDone) {
    const cid = window.KIFF_CONFIG && KIFF_CONFIG.googleClientId, G = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z"/><path fill="#FBBC05" d="M10.5 28.7A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.8-4.7l-7.9-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.8 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>';
    const done = async cred => { try { await ClientAPI.loginWithGoogle(cred); onDone(); } catch (e) { toast(e.message); } };
    if (!cid) {
      box.innerHTML = '<button type="button" class="u-btn ghost block u-social">' + G + "Continuer avec Google</button>";
      box.firstChild.addEventListener("click", () => toast("Connexion Google non configurée : ajoutez votre identifiant client dans client/js/client-config.js."));
      return;
    }
    const init = () => { google.accounts.id.initialize({ client_id: cid, callback: r => done(r.credential), ux_mode: "popup" }); google.accounts.id.renderButton(box, { theme: "outline", size: "large", width: Math.min(360, box.clientWidth || 320), text: "continue_with", locale: "fr" }); };
    if (window.google && google.accounts) return init();
    const sc = document.createElement("script"); sc.src = "https://accounts.google.com/gsi/client"; sc.async = true; sc.onload = init;
    sc.onerror = () => { box.innerHTML = '<p class="u-err">Google est inaccessible pour le moment.</p>'; }; document.head.appendChild(sc);
  }

  /* Bouton « afficher / masquer » sur les champs mot de passe */
  function eyeToggles() {
    document.querySelectorAll('input[type="password"]').forEach(inp => {
      if (inp.dataset.eye) return; inp.dataset.eye = "1";
      const w = document.createElement("div"); w.className = "u-pw"; inp.parentNode.insertBefore(w, inp); w.appendChild(inp);
      const b = document.createElement("button"); b.type = "button"; b.className = "u-pw-btn"; b.setAttribute("aria-label", "Afficher le mot de passe"); b.innerHTML = icon("eye"); w.appendChild(b);
      b.addEventListener("click", () => { const show = inp.type === "password"; inp.type = show ? "text" : "password"; b.setAttribute("aria-label", show ? "Masquer le mot de passe" : "Afficher le mot de passe"); b.classList.toggle("on", show); });
    });
  }
  document.addEventListener("DOMContentLoaded", eyeToggles);

  window.ClientUI = { mountGoogle, downloadIcs, esc, icon, initials, toast, requireAuth, goAfterLogin, safeNext, mountAuthNav, state, setError, formBanner, busy, qrSvg, qrCanvas, openDialog, toClient };
})();
