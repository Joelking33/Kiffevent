/* ==========================================================
   client-api.js — couche d'accès aux données de l'espace Client
   ----------------------------------------------------------
   Toutes les pages passent par window.ClientAPI : aucune page ne lit
   localStorage directement. Les fonctions renvoient des Promesses pour que
   le passage au backend (Node/Prisma) ne change rien aux pages : il suffira
   de remplacer le corps des fonctions par des appels fetch().

   Stockage actuel (phase front) :
   - Comptes / session ......... kiffevent:accounts, kiffevent:session
   - Billets, paiements, clients  kiffevent_admin_state_v2 (MÊME stockage que
     l'espace Admin et l'espace Staff : un billet acheté ici est donc visible
     côté Admin et se scanne côté Staff).
   Format d'un billet (contrat commun Admin / Staff / Client) :
   { number:"KEV-AAAAMMJJ-####", eventTitle, participantName, ticketType,
     price, method, status:"VALID"|"USED"|"REFUNDED", date, time, iso,
     usedAt, usedBy, ownerEmail, eventId, orderNumber }
   ========================================================== */
(function () {
  "use strict";

  const SHARED_KEY = "kiffevent_admin_state_v2";
  const ACCOUNTS_KEY = "kiffevent:accounts";
  const SESSION_KEY = "kiffevent:session";
  const RESET_KEY = "kiffevent:resetCodes";
  const ORDERS_KEY = "kiffevent:orders";
  const FAV_KEY = "kiffevent:favs";
  const PROMO_KEY = "kiffevent:promoCodes";
  const REFUND_KEY = "kiffevent:refundRequests";

  /* ---------- Utilitaires ---------- */
  const pad = n => String(n).padStart(2, "0");
  const read = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (_) { return false; } };
  const norm = s => String(s || "").trim().toLowerCase();
  const fail = (code, message) => { const e = new Error(message); e.code = code; return e; };
  const later = fn => new Promise((res, rej) => setTimeout(() => { try { res(fn()); } catch (e) { rej(e); } }, 0));

  function nowParts() {
    const d = new Date();
    return { iso: d.toISOString(), date: pad(d.getDate()) + "/" + pad(d.getMonth() + 1) + "/" + d.getFullYear(), time: pad(d.getHours()) + ":" + pad(d.getMinutes()) };
  }

  /* ---------- Validation (utilisée aussi par les formulaires) ---------- */
  const Validate = {
    email: v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || "").trim()),
    // Numéro ivoirien : 10 chiffres (07, 05, 01, 27...), avec ou sans +225 / 00225
    phone: v => {
      const d = String(v || "").replace(/[\s.\-()]/g, "").replace(/^(\+|00)225/, "");
      return /^\d{10}$/.test(d);
    },
    phoneClean: v => String(v || "").replace(/[\s.\-()]/g, "").replace(/^(\+|00)225/, ""),
    name: v => String(v || "").trim().length >= 3 && /\s/.test(String(v).trim()),
    password: v => typeof v === "string" && v.length >= 8 && /[A-Za-z]/.test(v) && /\d/.test(v)
  };
  const MESSAGES = {
    email: "Adresse e-mail invalide.",
    phone: "Numéro invalide : 10 chiffres (ex. 07 00 00 00 00).",
    name: "Indiquez votre nom et prénom.",
    password: "8 caractères minimum, avec au moins une lettre et un chiffre."
  };

  /* ---------- Mot de passe (démo front) ---------- */
  async function hash(password, salt) {
    const text = salt + ":" + password;
    if (window.crypto && crypto.subtle && window.isSecureContext) {
      const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
      return "s256:" + Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
    }
    let h = 5381; for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;   // repli hors HTTPS
    return "dj:" + (h >>> 0).toString(16);
  }
  const newSalt = () => Math.random().toString(36).slice(2, 10);

  /* ---------- Stockage partagé avec Admin / Staff ---------- */
  function emptyShared() {
    return { users: [], tickets: [], transactions: [], activityLog: [], scans: { validated: 0, rejected: 0, remaining: 0, total: 0 }, lastScans: [], currentEvent: null, securityAlerts: [] };
  }
  const loadShared = () => Object.assign(emptyShared(), read(SHARED_KEY, {}));
  const saveShared = s => write(SHARED_KEY, s);
  function recount(s) {
    s.scans.total = s.tickets.filter(t => t.status !== "REFUNDED").length;
    s.scans.remaining = s.tickets.filter(t => t.status === "VALID").length;
  }
  function logActivity(s, user, action, details) {
    const p = nowParts();
    s.activityLog.unshift({ user, action, details, device: "Espace client", status: "Succès", date: p.date, time: p.time, iso: p.iso });
    if (s.activityLog.length > 200) s.activityLog.length = 200;
  }
  function upsertSharedUser(s, acc) {
    if (s.users.some(u => norm(u.email) === norm(acc.email))) return;
    const p = nowParts();
    s.users.unshift({ id: "U" + Date.now().toString(36) + Math.floor(Math.random() * 99), name: acc.name, email: acc.email, phone: acc.phone || "", type: "Client", status: "Actif", registered: p.date, iso: p.iso });
  }

  /* ---------- Événements ---------- */
  const EVENT_DURATION_MS = 8 * 3600 * 1000;           // un événement est « terminé » 8 h après son début (à défaut de date de fin)
  function decorate(e) {
    const start = KIFF.startDate(e).getTime();
    const ended = Date.now() > start + EVENT_DURATION_MS;
    return Object.assign({}, e, { startsAt: start, ended, saleOpen: Date.now() < start });
  }

  /* ---------- Session ---------- */
  function currentUser() {
    const s = read(SESSION_KEY, null);
    if (!s || !s.email) return null;
    return s;
  }

  /* ---------- Frais (calculés ici, jamais envoyés par la page) ---------- */
  const METHOD_FEES = { wave: 0, orange: 0, moov: 0, mtn: 0, card: 300, paypal: 500, virement: 0 };
  const Fees = {
    service: st => st > 0 ? (Math.round(st * 0.05 / 500) * 500 || Math.round(st * 0.05)) : 0,
    method: id => METHOD_FEES[id] || 0
  };

  /* ---------- Codes promo (créés par l'organisateur, kiffevent:promoCodes) ---------- */
  function findPromo(code, eventId) {
    const c = String(code || "").trim().toUpperCase();
    if (!c) throw fail("BAD_PROMO", "Saisissez un code promo.");
    const p = read(PROMO_KEY, []).find(x => x.code === c && (!x.eventId || x.eventId === eventId));
    if (!p || p.disabled) throw fail("BAD_PROMO", "Code promo invalide.");
    if (p.expiresAt && Date.now() > new Date(p.expiresAt + "T23:59:59").getTime()) throw fail("BAD_PROMO", "Ce code promo a expiré.");
    if (p.maxUses && (p.uses || 0) >= p.maxUses) throw fail("BAD_PROMO", "Ce code promo n'est plus disponible.");
    return p;
  }

  const API = {
    Validate, MESSAGES, Fees,
    /* ---------- Remboursements, transfert, compte ---------- */
    getMyRefunds() { return later(() => { const me = currentUser(); if (!me) throw fail("AUTH", "Connexion requise."); return read(REFUND_KEY, []).filter(r => norm(r.ownerEmail) === me.email); }); },
    requestRefund({ ticketNumber, reason }) {
      return later(() => {
        const me = currentUser(); if (!me) throw fail("AUTH", "Connexion requise.");
        const t = loadShared().tickets.find(x => x.number === ticketNumber && norm(x.ownerEmail) === me.email);
        if (!t) throw fail("NOT_FOUND", "Billet introuvable.");
        if (t.status !== "VALID") throw fail("NOT_REFUNDABLE", "Ce billet n'est plus remboursable (déjà utilisé ou remboursé).");
        const ev = t.eventId ? KIFF.byId(t.eventId) : null;
        if (ev && !decorate(ev).saleOpen) throw fail("NOT_REFUNDABLE", "L'événement a commencé : le remboursement n'est plus possible.");
        const txt = String(reason || "").trim();
        if (txt.length < 10) throw fail("INVALID_REASON", "Expliquez votre demande en quelques mots (10 caractères minimum).");
        const all = read(REFUND_KEY, []);
        if (all.some(r => r.ticketNumber === ticketNumber && r.status === "PENDING")) throw fail("DUPLICATE", "Une demande est déjà en cours pour ce billet.");
        const req = { id: "RF" + Date.now().toString(36), ticketNumber, eventTitle: t.eventTitle, ownerEmail: me.email, ownerName: me.name, amount: t.price, reason: txt.slice(0, 500), status: "PENDING", createdAt: new Date().toISOString() };
        all.unshift(req); if (!write(REFUND_KEY, all)) throw fail("STORAGE", "Enregistrement impossible.");
        const sh = loadShared(); logActivity(sh, me.name, "Remboursement", "Demande pour le billet " + ticketNumber); saveShared(sh);
        return req;
      });
    },
    // Transfert à un autre compte client existant. NB backend : le QR doit être régénéré pour invalider l'ancien.
    transferTicket({ ticketNumber, toEmail }) {
      return later(() => {
        const me = currentUser(); if (!me) throw fail("AUTH", "Connexion requise.");
        if (!Validate.email(toEmail)) throw fail("INVALID_EMAIL", MESSAGES.email);
        if (norm(toEmail) === me.email) throw fail("INVALID_EMAIL", "Ce billet est déjà à votre nom.");
        const dest = read(ACCOUNTS_KEY, []).find(a => norm(a.email) === norm(toEmail) && (!a.role || a.role === "CLIENT"));
        if (!dest) throw fail("NOT_FOUND", "Aucun compte client avec cette adresse. La personne doit d'abord créer un compte KiffEvent.");
        const sh = loadShared(), t = sh.tickets.find(x => x.number === ticketNumber && norm(x.ownerEmail) === me.email);
        if (!t) throw fail("NOT_FOUND", "Billet introuvable.");
        if (t.status !== "VALID") throw fail("NOT_TRANSFERABLE", "Seul un billet valide peut être transféré.");
        const ev = t.eventId ? KIFF.byId(t.eventId) : null;
        if (ev && !decorate(ev).saleOpen) throw fail("NOT_TRANSFERABLE", "L'événement a commencé : transfert impossible.");
        if (read(REFUND_KEY, []).some(r => r.ticketNumber === ticketNumber && r.status === "PENDING")) throw fail("NOT_TRANSFERABLE", "Une demande de remboursement est en cours pour ce billet.");
        t.ownerEmail = dest.email; t.participantName = dest.name;
        logActivity(sh, me.name, "Transfert", "Billet " + ticketNumber + " transféré à " + dest.name);
        if (!saveShared(sh)) throw fail("STORAGE", "Enregistrement impossible.");
        return { ticketNumber, to: dest.name };
      });
    },
    exportMyData() {
      return later(() => {
        const me = currentUser(); if (!me) throw fail("AUTH", "Connexion requise.");
        const acc = read(ACCOUNTS_KEY, []).find(a => a.id === me.id) || {};
        return { exportedAt: new Date().toISOString(), account: { name: acc.name, email: acc.email, phone: acc.phone, createdAt: acc.createdAt },
          tickets: loadShared().tickets.filter(t => norm(t.ownerEmail) === me.email),
          orders: read(ORDERS_KEY, []).filter(o => o.buyer && norm(o.buyer.email) === me.email),
          favorites: read(FAV_KEY, []), refundRequests: read(REFUND_KEY, []).filter(r => norm(r.ownerEmail) === me.email) };
      });
    },
    // Suppression du compte : refusée tant qu'un billet valide à venir existe. Les transactions sont conservées (obligation comptable), anonymisées.
    async deleteAccount({ password }) {
      const me = currentUser(); if (!me) throw fail("AUTH", "Connexion requise.");
      const accounts = read(ACCOUNTS_KEY, []), acc = accounts.find(a => a.id === me.id);
      if (!acc || acc.passHash !== await hash(password, acc.salt)) throw fail("BAD_CREDENTIALS", "Mot de passe incorrect.");
      const sh = loadShared();
      const live = sh.tickets.filter(t => norm(t.ownerEmail) === me.email && t.status === "VALID" && (!t.eventId || !KIFF.byId(t.eventId) || decorate(KIFF.byId(t.eventId)).saleOpen));
      if (live.length) throw fail("HAS_TICKETS", "Vous avez " + live.length + " billet(s) valide(s) à venir. Utilisez-les, transférez-les ou demandez leur remboursement avant de supprimer le compte.");
      sh.tickets.forEach(t => { if (norm(t.ownerEmail) === me.email) { t.ownerEmail = "supprime@kiffevent.invalid"; t.participantName = "Compte supprimé"; } });
      sh.transactions.forEach(x => { if (sh.tickets.some(t => t.number === x.ticketNumber && t.ownerEmail === "supprime@kiffevent.invalid")) x.participantName = "Compte supprimé"; });
      sh.users = (sh.users || []).filter(u => norm(u.email) !== me.email);
      logActivity(sh, "Compte supprimé", "Compte", "Suppression d'un compte client");
      saveShared(sh);
      write(ACCOUNTS_KEY, accounts.filter(a => a.id !== me.id));
      write(ORDERS_KEY, read(ORDERS_KEY, []).filter(o => !(o.buyer && norm(o.buyer.email) === me.email)));
      try { localStorage.removeItem(SESSION_KEY); localStorage.removeItem(FAV_KEY); } catch (_) {}
    },
    validatePromo(code, eventId) { return later(() => { const p = findPromo(code, eventId); return { code: p.code, pct: p.pct / 100 }; }); },

    /* ===== Événements ===== */
    getEvents() { return later(() => KIFF.events.map(decorate)); },
    getEvent(id) {
      return later(() => {
        const e = KIFF.byId(id);
        if (!e) throw fail("NOT_FOUND", "Événement introuvable.");
        return decorate(e);
      });
    },

    /* ===== Comptes ===== */
    currentUser,
    async register({ name, email, phone, password }) {
      if (!Validate.name(name)) throw fail("INVALID_NAME", MESSAGES.name);
      if (!Validate.email(email)) throw fail("INVALID_EMAIL", MESSAGES.email);
      if (phone && !Validate.phone(phone)) throw fail("INVALID_PHONE", MESSAGES.phone);      // téléphone facultatif à l'inscription
      if (!Validate.password(password)) throw fail("WEAK_PASSWORD", MESSAGES.password);
      const accounts = read(ACCOUNTS_KEY, []);
      if (accounts.some(a => norm(a.email) === norm(email))) throw fail("EMAIL_TAKEN", "Un compte existe déjà avec cette adresse e-mail.");
      const salt = newSalt();
      const acc = { id: "C" + Date.now().toString(36), name: name.trim().replace(/\s+/g, " "), email: norm(email), phone: phone ? Validate.phoneClean(phone) : "", salt, passHash: await hash(password, salt), createdAt: new Date().toISOString() };
      accounts.push(acc); write(ACCOUNTS_KEY, accounts);
      const sh = loadShared(); upsertSharedUser(sh, acc); logActivity(sh, acc.name, "Inscription", "Nouveau compte client : " + acc.name); saveShared(sh);
      write(SESSION_KEY, { id: acc.id, name: acc.name, email: acc.email, phone: acc.phone, at: new Date().toISOString() });
      return currentUser();
    },
    /* Connexion / inscription Google (Google Identity Services). `credential` = jeton d'identité signé par Google.
       ⚠ Ici le jeton est seulement décodé : le BACKEND doit le vérifier (signature, aud, exp) via POST /auth/google. */
    async loginWithGoogle(credential) {
      let c; try { c = JSON.parse(decodeURIComponent(escape(atob(String(credential).split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))))); } catch (_) { throw fail("BAD_TOKEN", "Connexion Google impossible. Réessayez."); }
      const cid = window.KIFF_CONFIG && KIFF_CONFIG.googleClientId;
      if (!cid || c.aud !== cid || !/^(https:\/\/)?accounts\.google\.com$/.test(c.iss || "") || c.exp * 1000 < Date.now()) throw fail("BAD_TOKEN", "Connexion Google refusée (jeton invalide ou expiré).");
      if (!c.email || c.email_verified !== true) throw fail("BAD_TOKEN", "Votre adresse Google n'est pas vérifiée.");
      const accounts = read(ACCOUNTS_KEY, []); let acc = accounts.find(a => norm(a.email) === norm(c.email));
      if (acc && acc.role && acc.role !== "CLIENT") throw fail("BAD_CREDENTIALS", "Cette adresse appartient à un autre type de compte.");
      const sh = loadShared();
      if (!acc) {
        acc = { id: "C" + Date.now().toString(36), name: String(c.name || c.email.split("@")[0]).trim(), email: norm(c.email), phone: "", provider: "google", picture: c.picture || "", createdAt: new Date().toISOString() };
        accounts.push(acc); write(ACCOUNTS_KEY, accounts); upsertSharedUser(sh, acc); logActivity(sh, acc.name, "Inscription", "Nouveau compte client (Google) : " + acc.name); saveShared(sh);
      } else {
        const su = sh.users.find(u => norm(u.email) === acc.email);
        if (su && su.status === "Suspendu") throw fail("SUSPENDED", "Ce compte est suspendu. Contactez le support.");
      }
      write(SESSION_KEY, { id: acc.id, name: acc.name, email: acc.email, phone: acc.phone, at: new Date().toISOString() });
      return currentUser();
    },
    async login({ email, password }) {
      if (!Validate.email(email)) throw fail("INVALID_EMAIL", MESSAGES.email);
      if (!password) throw fail("INVALID_PASSWORD", "Saisissez votre mot de passe.");
      const acc = read(ACCOUNTS_KEY, []).find(a => norm(a.email) === norm(email));
      if (acc && acc.provider === "google" && !acc.passHash) throw fail("USE_GOOGLE", "Ce compte a été créé avec Google. Utilisez « Continuer avec Google ».");
      if (!acc || (acc.role && acc.role !== "CLIENT") || acc.passHash !== await hash(password, acc.salt)) throw fail("BAD_CREDENTIALS", "E-mail ou mot de passe incorrect.");
      const sh = loadShared(); const su = sh.users.find(u => norm(u.email) === acc.email);
      if (su && su.status === "Suspendu") throw fail("SUSPENDED", "Ce compte est suspendu. Contactez le support.");
      write(SESSION_KEY, { id: acc.id, name: acc.name, email: acc.email, phone: acc.phone, at: new Date().toISOString() });
      return currentUser();
    },
    logout() { try { localStorage.removeItem(SESSION_KEY); } catch (_) {} return Promise.resolve(); },

    async updateProfile({ name, phone }) {
      const me = currentUser(); if (!me) throw fail("AUTH", "Connectez-vous pour continuer.");
      if (!Validate.name(name)) throw fail("INVALID_NAME", MESSAGES.name);
      if (phone && !Validate.phone(phone)) throw fail("INVALID_PHONE", MESSAGES.phone);
      const accounts = read(ACCOUNTS_KEY, []); const acc = accounts.find(a => a.id === me.id);
      if (!acc) throw fail("AUTH", "Compte introuvable.");
      acc.name = name.trim().replace(/\s+/g, " "); acc.phone = phone ? Validate.phoneClean(phone) : ""; write(ACCOUNTS_KEY, accounts);
      const sh = loadShared(); const su = sh.users.find(u => norm(u.email) === acc.email); if (su) { su.name = acc.name; su.phone = acc.phone; saveShared(sh); }
      write(SESSION_KEY, Object.assign({}, me, { name: acc.name, phone: acc.phone }));
      return currentUser();
    },
    async changePassword({ current, next }) {
      const me = currentUser(); if (!me) throw fail("AUTH", "Connectez-vous pour continuer.");
      const accounts = read(ACCOUNTS_KEY, []); const acc = accounts.find(a => a.id === me.id);
      if (!acc || acc.passHash !== await hash(current, acc.salt)) throw fail("BAD_CREDENTIALS", "Mot de passe actuel incorrect.");
      if (!Validate.password(next)) throw fail("WEAK_PASSWORD", MESSAGES.password);
      acc.salt = newSalt(); acc.passHash = await hash(next, acc.salt); write(ACCOUNTS_KEY, accounts);
      return true;
    },

    /* Mot de passe oublié — DÉMO : sans serveur e-mail, le code est renvoyé à la page.
       Avec le backend, ce code partira par e-mail/SMS et ne sera jamais renvoyé ici. */
    requestPasswordReset(email) {
      return later(() => {
        if (!Validate.email(email)) throw fail("INVALID_EMAIL", MESSAGES.email);
        const acc = read(ACCOUNTS_KEY, []).find(a => norm(a.email) === norm(email));
        if (!acc || (acc.role && acc.role !== "CLIENT")) return { sent: true, demoCode: null };      // même réponse si le compte n'existe pas
        const code = String(Math.floor(100000 + Math.random() * 900000));
        const codes = read(RESET_KEY, {}); codes[acc.email] = { code, exp: Date.now() + 15 * 60 * 1000 }; write(RESET_KEY, codes);
        return { sent: true, demoCode: code };
      });
    },
    async resetPassword({ email, code, password }) {
      const codes = read(RESET_KEY, {}); const c = codes[norm(email)];
      if (!c || c.code !== String(code).trim() || Date.now() > c.exp) throw fail("BAD_CODE", "Code invalide ou expiré.");
      if (!Validate.password(password)) throw fail("WEAK_PASSWORD", MESSAGES.password);
      const accounts = read(ACCOUNTS_KEY, []); const acc = accounts.find(a => a.email === norm(email));
      if (!acc) throw fail("BAD_CODE", "Code invalide ou expiré.");
      acc.salt = newSalt(); acc.passHash = await hash(password, acc.salt); write(ACCOUNTS_KEY, accounts);
      delete codes[norm(email)]; write(RESET_KEY, codes);
      return true;
    },

    /* ===== Favoris (identifiants d'événements) ===== */
    getFavorites() { return later(() => read(FAV_KEY, []).filter(x => typeof x === "string" && KIFF.byId(x))); },
    toggleFavorite(id) {
      return later(() => {
        const list = read(FAV_KEY, []).filter(x => typeof x === "string");
        const i = list.indexOf(id); if (i >= 0) list.splice(i, 1); else list.push(id);
        write(FAV_KEY, list); return i < 0;
      });
    },

    /* ===== Billets ===== */
    getMyTickets() {
      return later(() => {
        const me = currentUser(); if (!me) throw fail("AUTH", "Connectez-vous pour voir vos billets.");
        return loadShared().tickets.filter(t => norm(t.ownerEmail) === me.email).map(t => {
          const ev = t.eventId ? KIFF.byId(t.eventId) : null;
          return Object.assign({}, t, { event: ev ? decorate(ev) : null, design: window.TicketDesign ? TicketDesign.forTicket(ev, t.designId, ev ? TicketDesign.typeIdByName(ev, t.ticketType) : null) : null });
        });
      });
    },

    /* ===== Commande =====
       Crée un billet par place dans le stockage partagé (donc scannable côté Staff) et
       un paiement par billet (donc visible dans Admin > Finances). */
    createOrder({ eventId, items, buyer, method, promoCode }) {
      return later(() => {
        const me = currentUser(); if (!me) throw fail("AUTH", "Connectez-vous pour finaliser votre commande.");
        const ev = KIFF.byId(eventId);
        if (!ev) throw fail("NOT_FOUND", "Événement introuvable.");
        const dev = decorate(ev);
        if (!dev.saleOpen) throw fail("EVENT_ENDED", "La vente est fermée : l'événement a déjà commencé ou est terminé.");
        const lines = (items || []).filter(i => i.qty > 0);
        if (!lines.length) throw fail("EMPTY", "Aucun billet sélectionné.");
        if (!Validate.name(buyer && buyer.fullName)) throw fail("INVALID_NAME", MESSAGES.name);
        if (!Validate.email(buyer && buyer.email)) throw fail("INVALID_EMAIL", MESSAGES.email);
        if (buyer.phone && !Validate.phone(buyer.phone)) throw fail("INVALID_PHONE", MESSAGES.phone);

        let promoPct = 0, promo = null;
        if (promoCode) { promo = findPromo(promoCode, ev.id); promoPct = promo.pct / 100; }
        const dsId = tt => window.TicketDesign ? TicketDesign.idOf(TicketDesign.pick(ev, tt.id)) : null;   // design figé à l'achat
        const sh = loadShared();
        // Stock : on lit le prix et le stock dans la fiche (jamais depuis le panier envoyé par la page)
        const resolved = lines.map(l => {
          const tt = ev.tickets.find(t => t.id === l.id);
          if (!tt) throw fail("INVALID_TICKET", "Type de billet inconnu.");
          if (l.qty > 10) throw fail("LIMIT", "Maximum 10 billets par type et par commande.");
          if (tt.remaining != null) {
            const sold = sh.tickets.filter(t => t.eventId === ev.id && t.ticketType === tt.name && t.status !== "REFUNDED").length;
            if (sold + l.qty > tt.remaining) throw fail("SOLD_OUT", "Stock insuffisant pour « " + tt.name + " ».");
          }
          return { tt, qty: l.qty };
        });

        const d = new Date(), ymd = d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate());
        let seq = sh.tickets.filter(t => t.number.indexOf("KEV-" + ymd) === 0).length;
        const orderNumber = "KE" + ymd + "-" + Math.floor(1000 + Math.random() * 9000);
        const p = nowParts();
        const methodLabel = ({ wave: "Wave", orange: "Orange Money", mtn: "MTN MoMo", moov: "Moov Money", card: "Carte bancaire", paypal: "Carte bancaire", virement: "Carte bancaire" })[method] || String(method);
        const tickets = [];
        let n = 0;
        resolved.forEach(({ tt, qty }) => {
          for (let i = 0; i < qty; i++) {
            let num; do { num = "KEV-" + ymd + "-" + String(++seq).padStart(4, "0"); } while (sh.tickets.some(t => t.number === num));
            const price = Math.round(tt.price * (1 - promoPct));
            const t = { number: num, eventTitle: ev.title, participantName: buyer.fullName.trim(), ticketType: tt.name, price, method: methodLabel, status: "VALID", date: p.date, time: p.time, iso: p.iso, usedAt: null, usedBy: null, ownerEmail: me.email, eventId: ev.id, orderNumber, designId: dsId(tt) };
            sh.tickets.unshift(t); tickets.push(Object.assign({ name: tt.name, desc: tt.desc, num: ++n }, t));
            if (price > 0) sh.transactions.unshift({ ref: "#" + num, ticketNumber: num, eventTitle: ev.title, participantName: t.participantName, amount: price, method: methodLabel, status: "Réussi", date: p.date, time: p.time, iso: p.iso });
          }
        });
        recount(sh);
        const acc = read(ACCOUNTS_KEY, []).find(a => a.id === me.id);
        if (acc) upsertSharedUser(sh, acc);
        logActivity(sh, me.name, "Billet", tickets.length + " billet(s) achetés pour « " + ev.title + " » (" + orderNumber + ")");
        if (!saveShared(sh)) throw fail("STORAGE", "Impossible d'enregistrer la commande (stockage plein ou bloqué).");

        const subtotal = resolved.reduce((a, r) => a + r.tt.price * r.qty, 0);
        const discount = Math.round(subtotal * promoPct);
        const serviceFee = Fees.service(subtotal), methodFee = Fees.method(method);
        if (promo) { const all = read(PROMO_KEY, []), q = all.find(x => x.code === promo.code && x.eventId === promo.eventId); if (q) { q.uses = (q.uses || 0) + 1; write(PROMO_KEY, all); } }
        const order = {
          orderNumber, eventId: ev.id, title: ev.title, image: ev.image, dateLabel: KIFF.shortDate(ev), time: ev.time, place: ev.place,
          items: resolved.map(r => ({ name: r.tt.name, qty: r.qty, price: r.tt.price })),
          subtotal, discount, serviceFee, methodFee, total: Math.max(0, subtotal - discount + serviceFee + methodFee),
          method: methodLabel, buyer, tickets, at: p.iso
        };
        const orders = read(ORDERS_KEY, []); orders.push(order); write(ORDERS_KEY, orders);
        return order;
      });
    }
  };

  window.ClientAPI = API;
})();
