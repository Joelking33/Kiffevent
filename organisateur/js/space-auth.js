/* KiffEvent — session et comptes par rôle (Admin, Organisateur, Staff).
   Démo front : comptes dans localStorage. À remplacer par l'API d'authentification (JWT/cookie) côté backend.
   Le rôle et le nom de session sont lus sur la balise <script data-role="ADMIN" data-session="kiffevent:session:admin">. */
(function () {
  "use strict";
  var tag = document.currentScript;
  var ROLE = tag && tag.dataset.role || "ADMIN";
  var SESSION_KEY = tag && tag.dataset.session || "kiffevent:session:" + ROLE.toLowerCase();
  var ACCOUNTS_KEY = "kiffevent:accounts";
  var SHARED_KEY = "kiffevent_admin_state_v2";

  function read(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (_) { return false; } }
  function norm(s) { return String(s || "").trim().toLowerCase(); }
  function fail(code, msg) { var e = new Error(msg); e.code = code; return e; }

  var Validate = {
    email: function (v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || "").trim()); },
    phoneClean: function (v) { return String(v || "").replace(/[\s.\-()]/g, "").replace(/^(\+|00)225/, ""); },
    phone: function (v) { return /^\d{10}$/.test(Validate.phoneClean(v)); },
    name: function (v) { var s = String(v || "").trim(); return s.length >= 3 && /\s/.test(s); },
    password: function (v) { return typeof v === "string" && v.length >= 8 && /[A-Za-z]/.test(v) && /\d/.test(v); }
  };
  var MSG = {
    email: "Adresse e-mail invalide.", phone: "Numéro invalide : 10 chiffres (ex. 07 00 00 00 00).",
    name: "Indiquez le nom et le prénom.", password: "8 caractères minimum, avec au moins une lettre et un chiffre."
  };

  function salt() { return Math.random().toString(36).slice(2, 10); }
  async function hash(password, s) {
    var text = s + ":" + password;
    if (window.crypto && crypto.subtle && window.isSecureContext) {
      var buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
      return "s256:" + Array.prototype.map.call(new Uint8Array(buf), function (b) { return b.toString(16).padStart(2, "0"); }).join("");
    }
    var h = 5381; for (var i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
    return "dj:" + (h >>> 0).toString(16);
  }

  function session() { var s = read(SESSION_KEY, null); return s && s.email ? s : null; }
  function open(acc) {
    write(SESSION_KEY, { id: acc.id, name: acc.name, email: acc.email, role: acc.role, organizerId: acc.organizerId || null,
      company: acc.company || "", assignedEventIds: acc.assignedEventIds || [], at: new Date().toISOString() });
    return session();
  }
  function accounts() { return read(ACCOUNTS_KEY, []); }

  function logActivity(user, action, details) {
    var s = read(SHARED_KEY, {}); if (!s.activityLog) s.activityLog = [];
    var d = new Date(), p = function (n) { return String(n).padStart(2, "0"); };
    s.activityLog.unshift({ user: user, action: action, details: details, device: "Espace " + ROLE.toLowerCase(), status: "Succès",
      date: p(d.getDate()) + "/" + p(d.getMonth() + 1) + "/" + d.getFullYear(), time: p(d.getHours()) + ":" + p(d.getMinutes()), iso: d.toISOString() });
    if (s.activityLog.length > 200) s.activityLog.length = 200;
    write(SHARED_KEY, s);
  }

  var Auth = {
    role: ROLE, Validate: Validate, MSG: MSG, session: session,
    hasAccount: function () { return accounts().some(function (a) { return a.role === ROLE; }); },

    async login(email, password) {
      var acc = accounts().find(function (a) { return norm(a.email) === norm(email); });
      var bad = fail("BAD_CREDENTIALS", "E-mail ou mot de passe incorrect.");
      if (!acc || (acc.role || "CLIENT") !== ROLE) throw bad;
      if (await hash(password, acc.salt) !== acc.passHash) throw bad;
      if (acc.status === "DISABLED" || acc.status === "SUSPENDED") throw fail("SUSPENDED", "Ce compte est désactivé. Contactez votre responsable.");
      var shu = (read(SHARED_KEY, {}).users || []).find(function (u) { return norm(u.email) === norm(acc.email); });
      if (shu && (shu.status === "Suspendu" || shu.status === "Banni")) throw fail("SUSPENDED", "Ce compte est suspendu. Contactez l'administration.");
      logActivity(acc.name, "Connexion", "Connexion à l'espace " + ROLE.toLowerCase());
      return open(acc);
    },

    // Premier lancement : création du compte administrateur (impossible dès qu'un admin existe)
    async setupFirstAdmin(f) {
      if (ROLE !== "ADMIN") throw fail("FORBIDDEN", "Action non autorisée.");
      if (Auth.hasAccount()) throw fail("FORBIDDEN", "Un administrateur existe déjà.");
      return create(f, { role: "ADMIN" });
    },
    async registerOrganizer(f) {
      if (ROLE !== "ORGANIZER") throw fail("FORBIDDEN", "Action non autorisée.");
      if (!String(f.company || "").trim()) throw fail("INVALID_COMPANY", "Indiquez le nom de votre organisation.");
      return create(f, { role: "ORGANIZER", company: String(f.company).trim(), isVerified: false });
    },
    // Création d'un staff par un organisateur connecté (ne change pas la session)
    async createStaff(f) {
      if (ROLE !== "ORGANIZER" || !session()) throw fail("AUTH", "Connexion requise.");
      return create(f, { role: "STAFF", organizerId: session().id, assignedEventIds: f.assignedEventIds || [], status: "ACTIVE" }, true);
    },
    updateStaff: function (id, patch) {
      var all = accounts(), a = all.find(function (x) { return x.id === id && x.organizerId === (session() || {}).id; });
      if (!a) throw fail("NOT_FOUND", "Membre introuvable.");
      Object.assign(a, patch); write(ACCOUNTS_KEY, all); return a;
    },
    async resetStaffPassword(id, password) {
      if (!Validate.password(password)) throw fail("WEAK_PASSWORD", MSG.password);
      var all = accounts(), a = all.find(function (x) { return x.id === id && x.organizerId === (session() || {}).id; });
      if (!a) throw fail("NOT_FOUND", "Membre introuvable.");
      a.salt = salt(); a.passHash = await hash(password, a.salt); write(ACCOUNTS_KEY, all);
    },
    listStaff: function () {
      var me = session(); if (!me) return [];
      return accounts().filter(function (a) { return a.role === "STAFF" && a.organizerId === me.id; })
        .map(function (a) { return { id: a.id, name: a.name, email: a.email, phone: a.phone, status: a.status || "ACTIVE", assignedEventIds: a.assignedEventIds || [], invitedAt: a.createdAt }; });
    },
    // Relit le compte (désactivation ou changement d'événements affectés par l'organisateur)
    refresh: function () {
      var s = session(); if (!s) return null;
      var acc = accounts().find(function (a) { return a.id === s.id; });
      if (!acc || acc.status === "DISABLED" || acc.status === "SUSPENDED") { Auth.logout(); return null; }
      s.assignedEventIds = acc.assignedEventIds || []; s.name = acc.name; write(SESSION_KEY, s); return s;
    },
    logout: function () { try { localStorage.removeItem(SESSION_KEY); } catch (_) {} },

    // Redirige vers la page de connexion si aucune session ; renvoie la session sinon
    guard: function (loginUrl) {
      var s = session();
      if (s) return s;
      var here = location.pathname.split("/").pop() + location.search;
      location.replace(loginUrl + "?next=" + encodeURIComponent(here));
      return null;
    },
    safeNext: function (n, fallback) { return n && /^[\w\-./]+(\?[\w\-=&%.]*)?$/.test(n) && n.indexOf("//") < 0 ? n : fallback; },
    esc: function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  };

  async function create(f, extra, keepSession) {
    if (!Validate.name(f.name)) throw fail("INVALID_NAME", MSG.name);
    if (!Validate.email(f.email)) throw fail("INVALID_EMAIL", MSG.email);
    if (!Validate.phone(f.phone)) throw fail("INVALID_PHONE", MSG.phone);
    if (!Validate.password(f.password)) throw fail("WEAK_PASSWORD", MSG.password);
    var all = accounts();
    if (all.some(function (a) { return norm(a.email) === norm(f.email); })) throw fail("EMAIL_TAKEN", "Un compte existe déjà avec cette adresse e-mail.");
    var s = salt();
    var acc = Object.assign({ id: extra.role[0] + Date.now().toString(36) + Math.floor(Math.random() * 99), name: String(f.name).trim().replace(/\s+/g, " "),
      email: norm(f.email), phone: Validate.phoneClean(f.phone), salt: s, passHash: await hash(f.password, s), createdAt: new Date().toISOString() }, extra);
    all.push(acc); write(ACCOUNTS_KEY, all);
    var sh = read(SHARED_KEY, {}); if (!sh.users) sh.users = [];
    var d = new Date(), p = function (n) { return String(n).padStart(2, "0"); };
    var type = { ADMIN: "Admin", ORGANIZER: "Organisateur", STAFF: "Staff" }[acc.role];
    sh.users.unshift({ id: "U" + Date.now().toString(36), name: acc.name, email: acc.email, phone: acc.phone, type: type, status: "Actif",
      organization: acc.company || "", registered: p(d.getDate()) + "/" + p(d.getMonth() + 1) + "/" + d.getFullYear(), iso: d.toISOString() });
    write(SHARED_KEY, sh);
    logActivity(acc.name, "Création de compte", type + " : " + acc.name);
    return keepSession ? acc : open(acc);
  }

  window.SpaceAuth = Auth;
})();
