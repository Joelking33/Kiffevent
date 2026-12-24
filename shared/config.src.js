/* ==========================================================
   config.js — configuration du front (SOURCE : shared/config.src.js, copiée dans chaque espace)
   Aucun secret ici : ce fichier est public. Seule l'URL de l'API est configurable.

   Modes :
   - "api"  : le front parle à l'API KiffEvent (cookies de session, base PostgreSQL).
   - "demo" : ancien fonctionnement 100 % navigateur (localStorage), utilisé par les tests front et les maquettes.

   Choix (par ordre de priorité) :
   1. localStorage["kiffevent:apiBase"] = "demo"  -> force le mode démo ;  = "http://…" -> force une URL d'API (développement).
   2. Hors production (localhost / 127.0.0.1) -> API locale http://localhost:4000.
   3. Sinon -> PROD_API_BASE (à renseigner au déploiement : `node scripts/set-api-url.mjs https://api.votredomaine.ci`).
   ========================================================== */
(function () {
  "use strict";
  var PROD_API_BASE = "";
  var forced = null;
  try { forced = localStorage.getItem("kiffevent:apiBase"); } catch (_) {}
  var local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  var base = forced !== null ? forced : (local ? "http://localhost:4000" : PROD_API_BASE);
  var demo = base === "demo" || base === "";
  window.KIFF_CONFIG = { MODE: demo ? "demo" : "api", API_BASE: demo ? "" : base };
})();
