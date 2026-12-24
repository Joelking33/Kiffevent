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
  var LINKS_KEY = "kiffevent:staffLinks", ATT_KEY = "kiffevent:staffAttempts";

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

  function rnd(n) { var arr = new Uint8Array(n); crypto.getRandomValues(arr); return Array.prototype.map.call(arr, function (b) { return b.toString(16).padStart(2, "0"); }).join(""); }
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

  /* Mode API : la session est un cookie HttpOnly côté serveur ; le JS ne garde en mémoire (jamais dans localStorage) que l'utilisateur renvoyé par GET /me. */
  function isApi() { return !!(window.KiffAPI && window.KiffAPI.isApi()); }
  var cached = null;
  function mapUser(u) { return { id: u.id, name: u.name, email: u.email, role: u.role, company: u.company || "", organizerId: u.organizerId || null, assignedEventIds: u.assignedEventIds || [], mfaEnabled: !!u.mfaEnabled, mfaSetupRequired: !!u.mfaSetupRequired }; }

  function session() { if (isApi()) return cached && cached.role === ROLE ? cached : null; var s = read(SESSION_KEY, null); return s && (s.email || s.id) ? s : null; }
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
    role: ROLE, Validate: Validate, MSG: MSG, session: session, isApi: isApi,
    // --- Mode API ---
    fetchMe: async function () {
      try { var r = await KiffAPI.get("/me"); cached = mapUser(r.user); return cached; }
      catch (e) { if (e.status === 401) { cached = null; return null; } throw e; }
    },
    apiLogin: async function (email, password, extra) {
      var body = { email: String(email || "").trim(), password: password, role: ROLE };
      if (extra && extra.otp) body.otp = extra.otp; if (extra && extra.recovery) body.recovery = extra.recovery;
      var r = await KiffAPI.post("/auth/login", body); cached = mapUser(r.user); return cached;
    },
    apiBootstrap: async function (f) {
      await KiffAPI.post("/admin/bootstrap", { token: f.token, name: f.name, email: f.email, phone: f.phone || "", password: f.password });
      return Auth.apiLogin(f.email, f.password);
    },
    apiForgot: function (email) { return KiffAPI.post("/auth/forgot", { email: String(email || "").trim() }); },
    apiReset: function (email, code, password) { return KiffAPI.post("/auth/reset", { email: String(email || "").trim(), code: code, password: password }); },
    apiLogout: async function () { try { await KiffAPI.post("/auth/logout", {}); } catch (_) {} cached = null; },

    hasAccount: function () { return accounts().some(function (a) { return a.role === ROLE; }); },

    // Connexion / inscription Google (organisateur). Ici le jeton est seulement décodé : le BACKEND doit le vérifier (POST /auth/google).
    async loginWithGoogle(credential) {
      if (ROLE !== "ORGANIZER") throw fail("FORBIDDEN", "Action non autorisée.");
      var c; try { c = JSON.parse(decodeURIComponent(escape(atob(String(credential).split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))))); } catch (_) { throw fail("BAD_TOKEN", "Connexion Google impossible. Réessayez."); }
      var cid = window.KIFF_CONFIG && KIFF_CONFIG.googleClientId;
      if (!cid || c.aud !== cid || !/^(https:\/\/)?accounts\.google\.com$/.test(c.iss || "") || c.exp * 1000 < Date.now()) throw fail("BAD_TOKEN", "Connexion Google refusée (jeton invalide ou expiré).");
      if (!c.email || c.email_verified !== true) throw fail("BAD_TOKEN", "Votre adresse Google n'est pas vérifiée.");
      var acc = accounts().find(function (a) { return norm(a.email) === norm(c.email); });
      if (acc && acc.role !== "ORGANIZER") throw fail("BAD_CREDENTIALS", "Cette adresse appartient à un autre type de compte.");
      if (!acc) {
        var nm = String(c.name || c.email.split("@")[0]).trim();
        return create({ name: nm, email: c.email }, { role: "ORGANIZER", company: nm, isVerified: false, provider: "google", picture: c.picture || "" });
      }
      if (acc.status === "DISABLED" || acc.status === "SUSPENDED") throw fail("SUSPENDED", "Ce compte est désactivé. Contactez l'administration.");
      logActivity(acc.name, "Connexion", "Connexion Google à l'espace organisateur");
      return open(acc);
    },

    async login(email, password) {
      var acc = accounts().find(function (a) { return norm(a.email) === norm(email); });
      var bad = fail("BAD_CREDENTIALS", "E-mail ou mot de passe incorrect.");
      if (!acc || (acc.role || "CLIENT") !== ROLE) throw bad;
      if (acc.provider === "google" && !acc.passHash) throw fail("USE_GOOGLE", "Ce compte a été créé avec Google. Utilisez « Continuer avec Google ».");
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
    // Accès staff = lien de l'ÉVÉNEMENT (partageable à toute l'équipe) + identifiant PERSONNEL remis par l'organisation.
    // Le lien seul ne donne aucun accès ; l'identifiant seul non plus (il faut être affecté à l'événement du lien).
    eventLink: function (eventId, renew) {
      var me = session(); if (!me || ROLE !== "ORGANIZER") throw fail("AUTH", "Connexion requise.");
      var all = read(LINKS_KEY, []), l = all.find(function (x) { return x.eventId === eventId && x.organizerId === me.id && x.active; });
      if (l && renew) { l.active = false; l = null; }
      if (!l) { l = { token: rnd(16), eventId: eventId, organizerId: me.id, active: true, createdAt: new Date().toISOString() }; all.push(l); write(LINKS_KEY, all); }
      return new URL("../staff/acces.html?e=" + l.token, location.href).href;
    },
    // Identifiant personnel d'un membre (affiché UNE fois, stocké haché). Un nouveau code déconnecte tous ses appareils.
    async newStaffCode(id) {
      var all = accounts(), a = all.find(function (x) { return x.id === id && x.role === "STAFF" && x.organizerId === (session() || {}).id; });
      if (!a) throw fail("NOT_FOUND", "Membre introuvable.");
      var AL = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", arr = new Uint8Array(8); crypto.getRandomValues(arr);
      var raw = Array.prototype.map.call(arr, function (b) { return AL[b % AL.length]; }).join("");
      a.salt = salt(); a.passHash = await hash(raw, a.salt); a.sv = (a.sv || 0) + 1; a.codeAt = new Date().toISOString();
      write(ACCOUNTS_KEY, all); return raw.slice(0, 4) + "-" + raw.slice(4);
    },
    // Page staff/acces.html : infos publiques de l'événement du lien (null si lien invalide/révoqué)
    eventInfo: function (token) {
      var l = read(LINKS_KEY, []).find(function (x) { return x.token === token && x.active; }); if (!l) return null;
      var ev = (read("kiffevent:createdEvents", []).find(function (e) { return e.id === l.eventId; })) || {};
      if (ev.status === "CANCELLED") return null;
      return { eventId: l.eventId, title: ev.title || "Événement", date: ev.dateISO || "", time: ev.time || "", place: ev.place || "", company: (ev.organizer && ev.organizer.name) || "" };
    },
    // Staff : lien + identifiant -> session sur cet appareil (anti-force-brute : 5 essais puis 60 s ; le serveur doit refaire ce contrôle)
    async redeemAccess(token, code) {
      var info = Auth.eventInfo(token); if (!info) throw fail("BAD_LINK", "Ce lien n'est plus valable. Demandez le lien actuel à votre organisateur.");
      var att = read(ATT_KEY, {}), t = att[token] || { n: 0, until: 0 };
      if (Date.now() < t.until) throw fail("LOCKED", "Trop d'essais. Réessayez dans " + Math.ceil((t.until - Date.now()) / 1000) + " s.");
      var raw = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      var link = read(LINKS_KEY, []).find(function (x) { return x.token === token; }), found = null;
      if (raw.length === 8) for (var a of accounts()) { if (a.role === "STAFF" && a.organizerId === link.organizerId && a.passHash && await hash(raw, a.salt) === a.passHash) { found = a; break; } }
      if (!found) {
        t.n++; if (t.n >= 5) { t.n = 0; t.until = Date.now() + 60000; } att[token] = t; write(ATT_KEY, att);
        throw fail("BAD_CODE", "Identifiant incorrect. Vérifiez-le auprès de votre organisateur.");
      }
      delete att[token]; write(ATT_KEY, att);
      if (found.status === "DISABLED") throw fail("SUSPENDED", "Ce compte est désactivé. Contactez votre organisateur.");
      if ((found.assignedEventIds || []).indexOf(link.eventId) < 0) throw fail("NOT_ASSIGNED", "Vous n'êtes pas affecté à cet événement. Contactez votre organisateur.");
      var all = accounts(), acc = all.find(function (x) { return x.id === found.id; }); acc.lastLoginAt = new Date().toISOString(); write(ACCOUNTS_KEY, all);
      logActivity(acc.name, "Connexion", "Staff connecté pour « " + info.title + " »");
      open(acc); var rawS = read(SESSION_KEY, {}); rawS.sv = acc.sv || 0; rawS.eventId = link.eventId; write(SESSION_KEY, rawS); return session();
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
        .map(function (a) { return { id: a.id, name: a.name, email: a.email, phone: a.phone, status: a.status || "ACTIVE", assignedEventIds: a.assignedEventIds || [], invitedAt: a.createdAt, lastLoginAt: a.lastLoginAt || null, hasCode: !!a.passHash }; });
    },
    // Relit le compte (désactivation ou changement d'événements affectés par l'organisateur)
    refresh: function () {
      var s = session(); if (!s) return null;
      var acc = accounts().find(function (a) { return a.id === s.id; });
      if (!acc || acc.status === "DISABLED" || acc.status === "SUSPENDED" || (ROLE === "STAFF" && (acc.sv || 0) !== (s.sv || 0))) { Auth.logout(); return null; }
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
    var soft = extra.role === "ORGANIZER" || extra.role === "STAFF";          // un seul nom suffit ; le prénom est facultatif
    if (soft ? String(f.name || "").trim().length < 2 : !Validate.name(f.name)) throw fail("INVALID_NAME", soft ? "Indiquez votre nom (2 caractères minimum)." : MSG.name);
    var needEmail = extra.role !== "STAFF", needPass = extra.role !== "STAFF" && extra.provider !== "google";
    if ((needEmail || f.email) && !Validate.email(f.email)) throw fail("INVALID_EMAIL", MSG.email);
    if ((soft ? String(f.phone || "").trim() : true) && !Validate.phone(f.phone)) throw fail("INVALID_PHONE", MSG.phone);
    if (needPass && !Validate.password(f.password)) throw fail("WEAK_PASSWORD", MSG.password);
    var all = accounts();
    if (f.email && all.some(function (a) { return norm(a.email) === norm(f.email); })) throw fail("EMAIL_TAKEN", "Un compte existe déjà avec cette adresse e-mail.");
    var s = salt();
    var acc = Object.assign({ id: extra.role[0] + Date.now().toString(36) + Math.floor(Math.random() * 99), name: String(f.name).trim().replace(/\s+/g, " "),
      email: norm(f.email), phone: f.phone ? Validate.phoneClean(f.phone) : "", salt: s, passHash: f.password ? await hash(f.password, s) : "", createdAt: new Date().toISOString() }, extra);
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
