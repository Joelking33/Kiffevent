/* ==========================================================
   api.js — client de l'API KiffEvent (SOURCE UNIQUE : shared/api.src.js)
   Copié dans chaque espace par `node scripts/sync-api.mjs` (chaque espace reste un dossier autonome).
   NE PAS ÉDITER les copies js/api.js : modifier shared/api.src.js puis relancer la synchronisation.

   - Sessions par cookie HttpOnly (le navigateur l'envoie tout seul ; aucun jeton n'est lisible ni stocké par le JS).
   - Mode « demo » : API_BASE absent -> les espaces gardent leur ancien stockage local (localStorage).
   - Erreurs : Error avec .status (HTTP), .code (ex. "SOLD_OUT"), .fields ([{path,message}]) et .data (corps d'erreur complet).
   ========================================================== */
(function () {
  "use strict";
  if (window.KiffAPI) return;
  var cfg = window.KIFF_CONFIG || { MODE: "demo", API_BASE: "" };
  var base = String(cfg.API_BASE || "").replace(/\/+$/, "");

  function fail(status, data) {
    var e = (data && data.error) || {};
    var err = new Error(e.message || (status === 0 ? "Impossible de joindre le serveur. Vérifiez votre connexion." : "Une erreur est survenue."));
    err.status = status; err.code = e.code || (status === 0 ? "NETWORK" : "ERROR"); err.fields = e.fields || null; err.data = e;
    return err;
  }
  function request(method, path, body, opts) {
    opts = opts || {};
    var init = { method: method, credentials: "include", headers: { "Accept": "application/json" }, cache: "no-store" };
    if (body !== undefined && body !== null) {
      if (opts.raw) { init.body = body; init.headers["Content-Type"] = opts.contentType; }
      else { init.body = JSON.stringify(body); init.headers["Content-Type"] = "application/json"; }
    }
    return fetch(base + path, init).then(function (res) {
      if (opts.text && res.ok) return res.text();
      return res.text().then(function (t) {
        var data = null; try { data = t ? JSON.parse(t) : null; } catch (_) { data = null; }
        if (!res.ok) throw fail(res.status, data);
        return data;
      });
    }, function () { throw fail(0, null); });
  }
  window.KiffAPI = {
    mode: cfg.MODE === "api" && base ? "api" : "demo",
    isApi: function () { return cfg.MODE === "api" && !!base; },
    base: base,
    get: function (p) { return request("GET", p); },
    getText: function (p) { return request("GET", p, null, { text: true }); },
    post: function (p, b) { return request("POST", p, b === undefined ? {} : b); },
    patch: function (p, b) { return request("PATCH", p, b); },
    put: function (p, b) { return request("PUT", p, b); },
    del: function (p, b) { return request("DELETE", p, b); },
    /** Envoi d'une image (File/Blob JPG, PNG ou WebP) : renvoie { url }. */
    upload: function (blob) { return request("POST", "/uploads/image", blob, { raw: true, contentType: blob.type }); },
    /** Téléchargement d'un fichier protégé (CSV…) : renvoie un Blob. */
    download: function (p) { return fetch(base + p, { credentials: "include" }).then(function (r) { if (!r.ok) throw fail(r.status, null); return r.blob(); }, function () { throw fail(0, null); }); }
  };
})();
