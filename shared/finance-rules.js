/* ============================================================================
   KiffEvent — règles financières partagées (organisateur + admin)
   ----------------------------------------------------------------------------
   1. Commission plateforme : 10 % par défaut (réglable par l'admin, 0–30 %), prélevée sur chaque
      billet payé. L'organisateur reçoit 90 %.
   2. Retrait : l'argent d'un événement n'est retirable qu'une fois l'événement TERMINÉ
      (fin = début + 8 h). Avant, il est « bloqué » (affiché, mais non retirable).
   3. Un événement annulé / suspendu ne génère aucun solde retirable.
   4. Modification d'un événement publié : après une modification, une nouvelle modification
      n'est possible que 7 jours plus tard.
   ⚠ Ce module tourne dans le navigateur (maquette) : il sert à l'affichage et au test du parcours.
   En production, TOUTES ces règles doivent être ré-appliquées côté serveur (voir docs/API.md,
   section « Retraits »). Rien de ce qui est vérifié ici ne protège de l'argent réel.
   ============================================================================ */
(function (g) {
  "use strict";
  var EK = "kiffevent:createdEvents", SK = "kiffevent_admin_state_v2", ST = "kiffevent:settings", WK = "kiffevent:withdrawals";
  var MIN_WITHDRAW = 5000, LOCK_DAYS = 7, END_AFTER_H = 8, MAX_PENDING = 1;
  var METHODS = ["Wave", "Orange Money", "MTN MoMo", "Moov Money"];

  function rd(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } }
  function wr(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (_) { return false; } }
  function rate() { var v = Number((rd(ST, {}) || {}).commissionRate); return v >= 0 && v <= 0.3 ? v : 0.10; }
  function startMs(ev) {
    var p = String(ev.dateISO || "").split("-"), t = /(\d{1,2})h(\d{2})?/.exec(ev.time || "") || [];
    return new Date(+p[0], +p[1] - 1, +p[2], +t[1] || 0, +t[2] || 0).getTime();
  }
  function isEnded(ev) { return Date.now() > startMs(ev) + END_AFTER_H * 3600e3; }
  function endsAt(ev) { return new Date(startMs(ev) + END_AFTER_H * 3600e3); }
  function dead(ev) { return ev.status === "CANCELLED" || ev.status === "SUSPENDED"; }
  function rid(p) { var a = new Uint32Array(2); (g.crypto || {}).getRandomValues ? g.crypto.getRandomValues(a) : (a[0] = Date.now(), a[1] = Math.random() * 4e9); return p + a[0].toString(36) + a[1].toString(36); }

  /* Grand livre d'un organisateur : par événement, puis totaux */
  function ledger(orgId) {
    var r = rate(), evs = rd(EK, []).filter(function (e) { return e.organizerId === orgId; });
    var st = rd(SK, {}), tickets = st.tickets || [], txs = st.transactions || [], payouts = st.payouts || [];
    var evOf = {}; tickets.forEach(function (t) { evOf[t.number] = t.eventId; });
    var gross = {}; evs.forEach(function (e) { gross[e.id] = 0; });
    txs.forEach(function (x) { var id = evOf[x.ticketNumber]; if (x.status === "Réussi" && id in gross) gross[id] += Number(x.amount) || 0; });
    var rows = evs.map(function (e) {
      var g0 = gross[e.id], com = Math.round(g0 * r), net = g0 - com, ended = isEnded(e), d = dead(e);
      return { id: e.id, title: e.title, dateISO: e.dateISO, time: e.time, gross: g0, commission: com, net: net, ended: ended, dead: d,
        state: d ? "annule" : (ended ? "disponible" : "bloque"), availableAt: endsAt(e) };
    });
    var released = 0, blocked = 0, grossAll = 0, comAll = 0;
    rows.forEach(function (x) { grossAll += x.gross; comAll += x.commission; if (x.dead) return; if (x.ended) released += x.net; else blocked += x.net; });
    var paid = payouts.filter(function (p) { return p.organizerId === orgId; }).reduce(function (n, p) { return n + (Number(p.amount) || 0); }, 0);
    var wds = withdrawals(orgId), pending = wds.filter(function (w) { return w.status === "PENDING"; }).reduce(function (n, w) { return n + w.amount; }, 0);
    return { rate: r, rows: rows, gross: grossAll, commission: comAll, released: released, blocked: blocked, paid: paid, pending: pending,
      available: Math.max(0, released - paid - pending), withdrawals: wds };
  }
  function withdrawals(orgId) {
    return rd(WK, []).filter(function (w) { return !orgId || w.organizerId === orgId; }).sort(function (a, b) { return String(b.requestedAt).localeCompare(String(a.requestedAt)); });
  }

  /* Demande de retrait (validation stricte ; le serveur devra refaire les mêmes contrôles) */
  function requestWithdrawal(org, amount, method, phone) {
    amount = Number(amount);
    if (!org || !org.id) return { ok: false, error: "Session invalide." };
    if (!Number.isInteger(amount) || amount <= 0) return { ok: false, error: "Montant invalide (nombre entier en FCFA)." };
    if (amount < MIN_WITHDRAW) return { ok: false, error: "Le retrait minimum est de " + MIN_WITHDRAW.toLocaleString("fr-FR").replace(/ | /g, " ") + " FCFA." };
    if (METHODS.indexOf(method) < 0) return { ok: false, error: "Choisissez un moyen de retrait valide." };
    var p = String(phone || "").replace(/[\s.\-()]/g, "").replace(/^(\+|00)225/, "");
    if (!/^0[157]\d{8}$/.test(p)) return { ok: false, error: "Numéro Mobile Money invalide : 10 chiffres commençant par 01, 05 ou 07." };
    var L = ledger(org.id);
    if (L.withdrawals.filter(function (w) { return w.status === "PENDING"; }).length >= MAX_PENDING) return { ok: false, error: "Une demande de retrait est déjà en cours de traitement." };
    if (amount > L.available) return { ok: false, error: L.available > 0 ? "Montant supérieur à votre solde disponible." : "Aucun solde disponible : l'argent des événements non terminés reste bloqué." };
    var all = rd(WK, []), w = { id: rid("WD"), organizerId: org.id, organizerName: org.name || "", amount: amount, method: method, phone: p, status: "PENDING", requestedAt: new Date().toISOString() };
    all.push(w);
    if (!wr(WK, all)) return { ok: false, error: "Enregistrement impossible (stockage plein)." };
    return { ok: true, withdrawal: w };
  }

  /* Modification d'un événement déjà publié : 1 modification, puis 7 jours d'attente */
  function editLock(ev) {
    if (!ev || ev.reviewStatus !== "APPROVED" || !ev.lastModifiedAt) return { locked: false };
    var until = new Date(ev.lastModifiedAt).getTime() + LOCK_DAYS * 864e5;
    if (!(until > Date.now())) return { locked: false };
    return { locked: true, until: new Date(until), days: Math.ceil((until - Date.now()) / 864e5) };
  }
  function editLockMessage(ev) {
    var l = editLock(ev); if (!l.locked) return "";
    return "Cet événement a été modifié récemment. Une nouvelle modification sera possible dans " + l.days + " jour" + (l.days > 1 ? "s" : "") + " (le " + l.until.toLocaleDateString("fr-FR") + ").";
  }

  g.KiffFinance = { MIN_WITHDRAW: MIN_WITHDRAW, LOCK_DAYS: LOCK_DAYS, METHODS: METHODS, WITHDRAWALS_KEY: WK, rate: rate, isEnded: isEnded, endsAt: endsAt,
    ledger: ledger, withdrawals: withdrawals, requestWithdrawal: requestWithdrawal, editLock: editLock, editLockMessage: editLockMessage, _rid: rid };
})(window);
