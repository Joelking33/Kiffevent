/* ==========================================================
   commande.js — parcours de commande (commande.html)
   Lit le panier transmis par la page événement (sessionStorage),
   fait avancer les 4 étapes et simule un paiement (100% front-end).
   ========================================================== */
(async function () {
  "use strict";
  await ClientAPI.ready();
  const API_MODE = KiffAPI.isApi();

  /* ---------- Outils ---------- */
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ico = (n, cls = "") => `<svg class="c-i ${cls}" aria-hidden="true"><use href="#c-${n}"/></svg>`;
  const fcfa = KIFF.fcfa;
  const pad = n => String(n).padStart(2, "0");
  const root = $("#coRoot");

  /* ---------- QR code réel (numéro de billet KEV-..., lisible par le scanner Staff) ---------- */
  const qrSvg = (text, size) => ClientUI.qrSvg(text, size);

  /* ---------- Moyens de paiement ---------- */
  const METHODS = [
    { id: "wave", name: "Wave", tag: "instant", fee: 0, color: "#0bb7d4", kind: "wave" },
    { id: "orange", name: "Orange Money", tag: "instant", fee: 0, color: "#f26522", glyph: "OM" },
    { id: "moov", name: "Moov Money", tag: "instant", fee: 0, color: "#0a4fa0", glyph: "MM" },
    { id: "card", name: "Carte bancaire", tag: "secure", fee: 300, color: "#2c3142", kind: "card" },
    { id: "mtn", name: "MTN Mobile Money", tag: "instant", fee: 0, color: "#ffcc08", textColor: "#171323", glyph: "MTN" }
  ];
  const MORE_METHODS = [
    { id: "paypal", name: "PayPal", tag: "secure", fee: 500, color: "#003087", glyph: "PP" },
    { id: "virement", name: "Virement bancaire", tag: "secure", fee: 0, color: "#495164", glyph: "VB" }
  ];
  // En mode API seuls les moyens connus du serveur sont proposés (PayPal / virement : pas de support côté API).
  const ALL_METHODS = API_MODE ? METHODS.slice() : METHODS.concat(MORE_METHODS);

  /* ---------- Panier transmis par la page événement ---------- */
  const qId = new URLSearchParams(location.search).get("id");
  const me = ClientAPI.currentUser();
  if (!me) { location.replace("connexion.html?next=" + encodeURIComponent("commande.html" + location.search)); return; }
  let cart = null;
  try { cart = JSON.parse(sessionStorage.getItem("kiffevent:checkout") || "null"); } catch (_) {}

  const SKEY = "kiffevent:checkoutState";
  function loadPersisted() {
    // On ne garde l'état enregistré que si aucun NOUVEAU panier n'a été transmis pour un autre événement
    // (le panier « cart » est vidé après le paiement : dans ce cas l'état enregistré reste valable).
    try {
      const s = JSON.parse(sessionStorage.getItem(SKEY) || "null");
      if (s && (!cart || s.eventId === cart.eventId)) return s;
    } catch (_) {}
    return null;
  }

  const state = loadPersisted() || {
    eventId: cart ? cart.eventId : qId,
    step: 1,
    items: cart ? cart.items.map(t => Object.assign({}, t)) : [],
    buyer: { fullName: me.name, email: me.email, phone: me.phone || "" },
    accept: false,
    method: "wave",
    moreOpen: false,
    promo: "", promoPct: 0, promoMsg: "", promoPending: false,
    order: null
  };
  if (API_MODE && !ALL_METHODS.some(m => m.id === state.method)) state.method = "wave";

  function persist() {
    try { sessionStorage.setItem(SKEY, JSON.stringify(state)); } catch (_) {}
  }

  /* ---------- Calculs ---------- */
  function subtotal() { return state.items.reduce((s, t) => s + t.qty * t.price, 0); }
  function serviceFee() { return ClientAPI.Fees.service(subtotal()); }
  function methodFee() { const m = ALL_METHODS.find(x => x.id === state.method); return m ? m.fee : 0; }
  function discount() { return Math.round(subtotal() * state.promoPct); }
  function grandTotal() { return Math.max(0, subtotal() - discount() + serviceFee() + methodFee()); }
  function itemCount() { return state.items.filter(t => t.qty > 0).length; }

  /* ==========================================================
     En-tête : panier, profil
     ========================================================== */
  const cartBadge = $("#coCartBadge");
  function updateHeader() {
    const n = state.order ? state.order.items.length : itemCount();
    cartBadge.hidden = n === 0;
    cartBadge.textContent = n;
  }

  $("#coBell").addEventListener("click", () => window.showToast("Aucune nouvelle notification"));
  $("#coCart").addEventListener("click", () => {
    const box = $(".co-summary, .co-conf-summary");
    if (box) { box.scrollIntoView({ behavior: "smooth", block: "center" }); box.classList.add("co-flash"); setTimeout(() => box.classList.remove("co-flash"), 2000); }
    else window.showToast("Votre panier est vide.");
  });

  $("#coAv").textContent = ClientUI.initials(me.name);
  $("#coName").textContent = me.name.split(" ")[0];
  $("#coLogout").addEventListener("click", async e => { e.preventDefault(); await ClientAPI.logout(); try { sessionStorage.removeItem("kiffevent:checkoutState"); } catch (_) {} location.href = "connexion.html"; });
  const profileBtn = $("#coProfileBtn"), profileMenu = $("#coMenu");
  function closeProfileMenu() { profileMenu.hidden = true; profileBtn.setAttribute("aria-expanded", "false"); }
  profileBtn.addEventListener("click", e => {
    e.stopPropagation();
    const open = profileMenu.hidden;
    profileMenu.hidden = !open;
    profileBtn.setAttribute("aria-expanded", String(open));
  });
  document.addEventListener("click", e => { if (!e.target.closest(".co-profile")) closeProfileMenu(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeProfileMenu(); });
  $$("[data-soon]", profileMenu).forEach(a => a.addEventListener("click", e => { e.preventDefault(); window.showToast(a.dataset.soon); closeProfileMenu(); }));

  $("#coBack").addEventListener("click", () => {
    if (state.step === 1 || state.order) { location.href = state.eventId ? "evenement.html?id=" + encodeURIComponent(state.eventId) : "../index.html"; }
    else { state.step--; persist(); render(); }
  });

  /* ==========================================================
     Squelette commun (fil d’Ariane + étapes)
     ========================================================== */
  const STEP_LABELS = ["Billets", "Informations", "Paiement", "Confirmation"];
  const STEP_TITLES = {
    1: ["Vos billets", "Vérifiez le détail de votre commande avant de continuer."],
    2: ["Vos informations", "Ces informations serviront à l’envoi de vos billets."],
    3: ["Paiement sécurisé", "Choisissez votre moyen de paiement pour finaliser votre commande."]
  };

  function stepsHTML(current) {
    return `
      <div class="co-steps">
        ${STEP_LABELS.map((label, i) => {
          const n = i + 1, cls = n < current ? "is-done" : n === current ? "is-current" : "";
          const line = i < STEP_LABELS.length - 1 ? `<span class="co-line ${n < current ? "is-done" : ""}"></span>` : "";
          return `<div class="co-step ${cls}"><b>${n}</b><span>${label}</span></div>${line}`;
        }).join("")}
      </div>`;
  }

  function crumbsHTML(currentLabel) {
    return `
      <nav class="co-crumbs" aria-label="Fil d’Ariane">
        <a href="../index.html">Accueil</a><i>›</i>
        <a href="../index.html#evenements">Événements</a><i>›</i>
        <a href="evenement.html?id=${encodeURIComponent(state.eventId)}">${esc((cart && cart.title) || (state.order && state.order.title) || "Événement")}</a><i>›</i>
        <span aria-current="page">${esc(currentLabel)}</span>
      </nav>`;
  }

  function evMiniHTML(d) {
    return `
      <div class="co-ev-mini">
        <img src="${esc(d.image)}" alt="">
        <div>
          <strong>${esc(d.title)}</strong>
          <p>${ico("calendar")}<span>${esc(d.dateLabel)} • ${esc(d.time)}</span></p>
          <p>${ico("pin")}<span>${esc(d.place)}</span></p>
        </div>
      </div>`;
  }

  /* ==========================================================
     Étape 1 — Billets
     ========================================================== */
  function billetsHTML() {
    return `
      <h2 class="co-h2">${STEP_TITLES[1][0]}</h2>
      <p class="co-sub">${STEP_TITLES[1][1]}</p>
      <ul class="co-tk-list">
        ${state.items.map(t => `
          <li class="co-tk" data-id="${esc(t.id)}" style="--tk:${esc(t.color || "#179be8")}">
            <div class="co-tk-info">
              <strong>${esc(t.name)}</strong>
              <p>${esc(t.desc || "")}</p>
              <span class="co-tk-unit">${fcfa(t.price)} / billet</span>
            </div>
            <div class="co-qty" role="group" aria-label="Quantité : ${esc(t.name)}">
              <button type="button" data-act="dec" aria-label="Retirer un billet ${esc(t.name)}" ${t.qty <= 0 ? "disabled" : ""}>−</button>
              <output>${t.qty}</output>
              <button type="button" data-act="inc" aria-label="Ajouter un billet ${esc(t.name)}" ${t.qty >= 10 ? "disabled" : ""}>+</button>
            </div>
            <span class="co-tk-amount">${fcfa(t.qty * t.price)}</span>
          </li>`).join("")}
      </ul>
      <a class="co-add-link" href="evenement.html?id=${encodeURIComponent(state.eventId)}">${ico("plus")}Ajouter un autre type de billet</a>
      <div class="co-actions-row">
        <button class="co-btn-outline" type="button" data-prev>${ico("arrow-l")}Retour à l’événement</button>
        <button class="co-next" type="button" data-next ${itemCount() === 0 ? "disabled" : ""}>Continuer${ico("chev-r")}</button>
      </div>`;
  }

  function bindBillets() {
    $(".co-tk-list").addEventListener("click", e => {
      const btn = e.target.closest("[data-act]");
      if (!btn || btn.disabled) return;
      const t = state.items.find(x => x.id === btn.closest(".co-tk").dataset.id);
      t.qty = Math.max(0, Math.min(10, t.qty + (btn.dataset.act === "inc" ? 1 : -1)));
      persist(); render();
    });
  }

  /* ==========================================================
     Étape 2 — Informations
     ========================================================== */
  function informationsHTML() {
    const b = state.buyer;
    return `
      <h2 class="co-h2">${STEP_TITLES[2][0]}</h2>
      <p class="co-sub">${STEP_TITLES[2][1]}</p>
      <form class="co-form" id="infoForm" novalidate>
        <div class="co-field">
          <label for="fFullName">Nom complet</label>
          <input id="fFullName" name="fullName" type="text" autocomplete="name" value="${esc(b.fullName)}">
          <p class="co-error" id="errName"></p>
        </div>
        <div class="co-row2">
          <div class="co-field">
            <label for="fEmail">Adresse e-mail</label>
            <input id="fEmail" name="email" type="email" autocomplete="email" value="${esc(b.email)}">
            <small>Vos billets seront envoyés à cette adresse.</small>
            <p class="co-error" id="errEmail"></p>
          </div>
          <div class="co-field">
            <label for="fPhone">Téléphone</label>
            <input id="fPhone" name="phone" type="tel" autocomplete="tel" placeholder="07 00 00 00 00" value="${esc(b.phone)}">
            <p class="co-error" id="errPhone"></p>
          </div>
        </div>
        <label class="co-check">
          <input type="checkbox" id="fAccept" ${state.accept ? "checked" : ""}>
          <span>J’accepte les <a href="cgu.html" target="_blank" rel="noopener">Conditions générales</a> et la <a href="confidentialite.html" target="_blank" rel="noopener">Politique de confidentialité</a>.</span>
        </label>
        <p class="co-error" id="errAccept"></p>
      </form>
      <div class="co-actions-row">
        <button class="co-btn-outline" type="button" data-prev>${ico("arrow-l")}Retour</button>
        <button class="co-next" type="button" data-next>Continuer${ico("chev-r")}</button>
      </div>`;
  }

  function bindInformations() {
    $$("[data-soon]", root).forEach(a => a.addEventListener("click", e => { e.preventDefault(); window.showToast(a.dataset.soon); }));
  }

  function validateInformations() {
    const name = $("#fFullName").value.trim(), email = $("#fEmail").value.trim(), phone = $("#fPhone").value.trim(), accept = $("#fAccept").checked;
    let ok = true;
    $("#errName").textContent = ""; $("#errEmail").textContent = ""; $("#errPhone").textContent = ""; $("#errAccept").textContent = "";
    if (!name) { $("#errName").textContent = "Merci d’indiquer votre nom complet."; ok = false; }
    if (!ClientAPI.Validate.email(email)) { $("#errEmail").textContent = "Adresse e-mail invalide."; ok = false; }
    if (phone && !ClientAPI.Validate.phone(phone)) { $("#errPhone").textContent = ClientAPI.MESSAGES.phone; ok = false; }
    if (!accept) { $("#errAccept").textContent = "Merci d’accepter les conditions pour continuer."; ok = false; }
    if (ok) state.buyer = { fullName: name, email, phone };
    else window.showToast("Merci de corriger les champs en rouge.");
    return ok;
  }

  /* ==========================================================
     Étape 3 — Paiement
     ========================================================== */
  /* Logos officiels : à déposer dans assets/payments/ (voir README de ce dossier). S'ils manquent, on affiche le repli (pastille + initiales). */
  const PM_LOGOS = { wave: ["wave"], orange: ["orange-money"], moov: ["moov-money"], mtn: ["mtn-momo"], card: ["visa", "mastercard"], paypal: ["paypal"] };
  function pmFallbackHTML(m) {
    if (m.kind === "wave") return `<span class="co-pm-logo" style="background:${m.color}">${ico("wave")}</span>`;
    if (m.kind === "card") return `<span class="co-pm-logo" style="background:${m.color}">${ico("card")}</span>`;
    return `<span class="co-pm-logo" style="background:${m.color};color:${m.textColor || "#fff"}">${esc(m.glyph)}</span>`;
  }
  function pmLogoHTML(m) {
    const files = PM_LOGOS[m.id];
    if (!files) return pmFallbackHTML(m);
    const imgs = files.map(f => `<img class="co-pm-img" src="../assets/payments/${f}.svg" data-alt="../assets/payments/${f}.png,../assets/payments/${f}.jpg" alt="" loading="lazy" decoding="async">`).join("");
    return `<span class="co-pm-logo co-pm-logo-img${files.length > 1 ? " multi" : ""}" data-fallback="${m.id}" aria-hidden="true">${imgs}</span>`;
  }
  // .svg absent -> essai du .png -> repli (pastille). Écouteur en capture : les erreurs d'image ne remontent pas.
  document.addEventListener("error", e => {
    const img = e.target; if (!img || !img.classList || !img.classList.contains("co-pm-img")) return;
    if (img.dataset.alt) { const l = img.dataset.alt.split(","); const n = l.shift(); img.dataset.alt = l.join(","); img.src = n; return; }
    const box = img.closest(".co-pm-logo-img"); if (!box) return;
    img.remove();
    if (!box.querySelector(".co-pm-img")) { const m = ALL_METHODS.find(x => x.id === box.dataset.fallback); if (m) box.outerHTML = pmFallbackHTML(m); }
  }, true);
  function pmRow(m) {
    const tagLabel = m.tag === "instant" ? "Instantané" : "Sécurisé";
    return `
      <label class="co-pm">
        <input type="radio" name="pm" value="${m.id}" ${state.method === m.id ? "checked" : ""}>
        <span class="co-pm-box">
          ${pmLogoHTML(m)}
          <span class="co-pm-info">
            <strong>${esc(m.name)}</strong>
            <span class="co-pm-sub">${tagLabel} • ${m.fee ? fcfa(m.fee) : "0 FCFA"}</span>
          </span>
          <span class="co-pm-meta">
            <span class="co-pm-tag ${m.tag}">${tagLabel}</span>
            <span class="co-pm-fee">Frais : ${m.fee ? fcfa(m.fee) : "0 FCFA"}</span>
          </span>
          <span class="co-pm-radio">${ico("check")}</span>
        </span>
      </label>`;
  }

  function paiementHTML() {
    return `
      <h2 class="co-h2">Choisir un moyen de paiement</h2>
      <p class="co-sub">Toutes les transactions sont sécurisées et cryptées.</p>
      <div class="co-pm-list">
        ${METHODS.map(pmRow).join("")}
        ${API_MODE ? "" : `<button class="co-more-toggle" type="button" id="moreToggle" aria-expanded="${state.moreOpen}">
          <span class="co-pm-logo">${ico("dots")}</span>
          <span class="co-pm-info"><strong>Autres moyens</strong><span class="co-pm-sub" style="display:block">PayPal, virement bancaire, etc.</span></span>
          <svg class="c-i co-chev"><use href="#c-chev-r"/></svg>
        </button>
        <div class="co-pm-more ${state.moreOpen ? "open" : ""}" id="moreBox">
          <div class="co-pm-list">${MORE_METHODS.map(pmRow).join("")}</div>
        </div>`}
      </div>
      <ul class="co-trust">
        <li>${ico("shield")}<strong>Paiement sécurisé</strong><span>Transactions cryptées SSL 256 bits</span></li>
        <li>${ico("check-c")}<strong>Confirmation immédiate</strong><span>Vos billets sont envoyés instantanément</span></li>
        <li>${ico("headset")}<strong>Support 24/7</strong><span>Notre équipe est là pour vous aider</span></li>
        <li>${ico("refresh")}<strong>Remboursement facile</strong><span>Annulation gratuite jusqu’à 48h avant l’événement</span></li>
      </ul>`;
  }

  function bindPaiement() {
    $$('input[name="pm"]', root).forEach(r => r.addEventListener("change", () => { state.method = r.value; persist(); renderSummary(); }));
    const toggle = $("#moreToggle"), box = $("#moreBox");
    if (!toggle) return;
    toggle.addEventListener("click", () => {
      state.moreOpen = !state.moreOpen; persist();
      toggle.setAttribute("aria-expanded", String(state.moreOpen));
      box.classList.toggle("open", state.moreOpen);
    });
  }

  /* ---------- Récapitulatif (étapes 1 à 3) ---------- */
  function summaryHTML() {
    const st = subtotal(), fee = serviceFee(), mfee = methodFee(), disc = discount(), total = grandTotal();
    const showPromo = state.step === 3;
    return `
      <aside class="co-summary" id="coSummary" aria-label="Récapitulatif de commande">
        <h2>Récapitulatif de commande</h2>
        ${evMiniHTML(cart)}
        <ul class="co-lines">
          ${state.items.filter(t => t.qty > 0).map(t => `<li><span>${esc(t.name)} × ${t.qty}</span><strong>${fcfa(t.qty * t.price)}</strong></li>`).join("") || `<li><span>Aucun billet sélectionné</span></li>`}
        </ul>
        <div class="co-fee-row"><span class="co-fee-label">Frais de service${ico("info")}</span><span>${fcfa(fee)}</span></div>
        ${disc ? `<div class="co-fee-row"><span class="co-fee-label">Code promo (${esc(state.promo.toUpperCase())})</span><span>− ${fcfa(disc)}</span></div>` : ""}
        ${mfee ? `<div class="co-fee-row"><span class="co-fee-label">Frais de paiement</span><span>${fcfa(mfee)}</span></div>` : ""}
        <div class="co-grand"><span>Total ${state.step === 3 ? "à payer" : ""}</span><strong>${fcfa(total)}</strong></div>

        ${showPromo ? `
        <div class="co-promo">
          <input type="text" id="promoInput" placeholder="Vous avez un code promo ?" value="${esc(state.promo)}">
          <button type="button" id="promoApply">Appliquer</button>
        </div>
        ${state.promoMsg ? `<p class="co-promo-note ${state.promoPct || state.promoPending ? "ok" : "bad"}">${esc(state.promoMsg)}</p>` : ""}
        <div class="co-secure-note">${ico("shield")}<span>Paiement 100% sécurisé. Vos données sont protégées par un cryptage SSL 256 bits.</span></div>
        <button class="co-pay-btn" type="button" id="payBtn" ${itemCount() === 0 ? "disabled" : ""}>${ico("lock")}Payer ${fcfa(total)}</button>
        <p class="co-pay-note">${ico("lock")}En cliquant sur « Payer », vous acceptez nos <a href="cgu.html" target="_blank" rel="noopener">Conditions générales</a> et <a href="confidentialite.html" target="_blank" rel="noopener">Politique de confidentialité</a>.</p>
        ` : ""}
      </aside>`;
  }

  function bindSummary() {
    $$("[data-soon]", root).forEach(a => { if (!a.__bound) { a.__bound = true; a.addEventListener("click", e => { e.preventDefault(); window.showToast(a.dataset.soon); }); } });
    const promoBtn = $("#promoApply");
    if (promoBtn) promoBtn.addEventListener("click", applyPromo);
    const promoInput = $("#promoInput");
    if (promoInput) promoInput.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); applyPromo(); } });
    const payBtn = $("#payBtn");
    if (payBtn) payBtn.addEventListener("click", submitOrder);
  }

  async function applyPromo() {
    const code = $("#promoInput").value.trim();
    state.promo = code;
    if (!code) { state.promoMsg = ""; state.promoPct = 0; state.promoPending = false; }
    else {
      try {
        const r = await ClientAPI.validatePromo(code, state.eventId);
        state.promoPending = !!r.deferred; state.promoPct = r.pct;
        state.promoMsg = r.deferred ? "Code enregistré : le serveur vérifie le code et calcule la remise à la validation de la commande." : `Code appliqué : −${Math.round(r.pct * 100)}% sur vos billets.`;
      }
      catch (err) { state.promoPct = 0; state.promoPending = false; state.promoMsg = err.message || "Code promo invalide."; }
    }
    persist(); renderSummary();
  }

  function renderSummary() {
    const el = $("#coSummary");
    if (!el) return;
    el.outerHTML = summaryHTML();
    bindSummary();
  }

  /* ==========================================================
     Soumission de la commande (démo, sans paiement réel)
     ========================================================== */
  // Données d'affichage de l'événement (issues de la fiche) jointes à la commande renvoyée par le serveur ; les montants restent ceux du serveur.
  function orderContext() {
    return { eventId: state.eventId, title: cart ? cart.title : "", image: cart ? cart.image : "", dateLabel: cart ? cart.dateLabel : "", time: cart ? cart.time : "", place: cart ? cart.place : "",
      items: state.items.filter(t => t.qty > 0).map(t => ({ name: t.name, qty: t.qty, price: t.price })) };
  }
  async function submitOrder() {
    if (itemCount() === 0) { window.showToast("Choisissez au moins un billet."); return; }
    const payBtn = $("#payBtn");
    if (payBtn) { payBtn.disabled = true; payBtn.innerHTML = ico("lock") + "Paiement en cours…"; }
    try {
      // Paiement simulé (aucun opérateur branché). Le prix et le stock sont revérifiés par l'API.
      const order = await ClientAPI.createOrder({
        eventId: state.eventId,
        items: state.items.map(t => ({ id: t.id, qty: t.qty })),
        buyer: state.buyer, method: state.method, promoCode: state.promoPct || state.promoPending ? state.promo : ""
      });
      try { sessionStorage.removeItem("kiffevent:checkout"); } catch (_) {}
      if (API_MODE) Object.assign(order, orderContext());
      state.order = order; state.step = 4; persist(); render();
      window.showToast(order.status === "PENDING" ? "Commande enregistrée : en attente de paiement." : "Commande confirmée. Merci pour votre confiance !");
    } catch (err) {
      if (err.code === "AUTH" || err.status === 401) { location.href = "connexion.html?next=" + encodeURIComponent("commande.html?id=" + state.eventId); return; }
      if (err.code === "BAD_PROMO" || err.code === "PROMO_INVALID" || err.code === "PROMO_EXHAUSTED") { state.promo = ""; state.promoPct = 0; state.promoPending = false; state.promoMsg = err.message; persist(); window.showToast(err.message); render(); if (payBtn) payBtn.disabled = false; return; }
      if (/^INVALID_(NAME|EMAIL|PHONE)$/.test(err.code)) { window.showToast(err.message); state.step = 2; persist(); render(); return; }
      location.href = "paiement-echoue.html?id=" + encodeURIComponent(state.eventId) + "&reason=" + encodeURIComponent(err.code || "UNKNOWN");
    }
  }

  /* ==========================================================
     Étape 4 — Confirmation
     ========================================================== */
  function confettiHTML() {
    const colors = ["#179be8", "#f26522", "#1ea06b", "#f5c518", "#e83e8c", "#731cf0"];
    let out = "";
    for (let i = 0; i < 16; i++) {
      const left = 4 + (i * 6.2) % 96, top = 6 + (i * 37) % 60, rot = (i * 53) % 360, c = colors[i % colors.length];
      out += `<span style="left:${left}%;top:${top}%;transform:rotate(${rot}deg);background:${c}"></span>`;
    }
    return out;
  }

  /* Commande créée mais pas encore payée (mode API) : le prestataire de paiement n'est pas branché. */
  function pendingHTML(o) {
    const until = o.expiresAt ? new Date(o.expiresAt) : null;
    return `
      <div class="co-conf-hero">
        <div class="co-check-circle">${ico("lock")}</div>
        <h1>Commande en attente de paiement</h1>
        <p>Commande n° <b>${esc(o.orderNumber)}</b>${until ? ` — vos billets sont réservés jusqu’à ${pad(until.getHours())}h${pad(until.getMinutes())}.` : "."}</p>
      </div>
      <div class="co-card co-sent" id="payBox"><div><strong>Vérification du paiement en ligne…</strong></div></div>`;
  }
  async function bindPending() {
    const o = state.order, box = $("#payBox"); if (!box) return;
    const soon = () => { box.innerHTML = ""; const d = document.createElement("div"); const st = document.createElement("strong"); st.textContent = "Le paiement en ligne sera bientôt disponible."; d.appendChild(st); box.appendChild(d); };
    let can = false;
    try { can = await ClientAPI.canSimulatePayment(); } catch (_) {}
    if (!can) { soon(); return; }
    box.innerHTML = "";
    const d = document.createElement("div"), st = document.createElement("strong"), sp = document.createElement("span");
    st.textContent = "Paiement de test (développement)"; sp.textContent = "Aucun prestataire de paiement n’est encore branché : simulez le résultat.";
    d.appendChild(st); d.appendChild(sp); box.appendChild(d);
    const mk = (label, cls, outcome) => { const b = document.createElement("button"); b.type = "button"; b.className = cls; b.textContent = label; b.addEventListener("click", () => simulate(outcome, box)); box.appendChild(b); return b; };
    mk("Simuler un paiement réussi", "co-btn-outline", "success"); mk("Simuler un échec", "co-btn-outline", "failed");
    async function simulate(outcome, host) {
      $$("button", host).forEach(b => { b.disabled = true; });
      try {
        await ClientAPI.simulatePayment(o.orderNumber, outcome);
        if (outcome === "failed") { location.href = "paiement-echoue.html?id=" + encodeURIComponent(state.eventId) + "&reason=DECLINED"; return; }
        const fresh = await ClientAPI.getOrder(o.orderNumber);
        if (fresh.status !== "CONFIRMED") { window.showToast("Le paiement n’a pas été confirmé."); $$("button", host).forEach(b => { b.disabled = false; }); return; }
        state.order = Object.assign({}, o, fresh, { buyer: o.buyer }); persist(); render();
        window.showToast("Commande confirmée. Merci pour votre confiance !");
      } catch (err) {
        if (err.code === "PAYMENT_UNAVAILABLE") { soon(); return; }
        window.showToast(err.message); $$("button", host).forEach(b => { b.disabled = false; });
      }
    }
  }

  function confirmationHTML() {
    const o = state.order, pending = o.status === "PENDING";
    return `
      <div class="co-conf">
        <div class="co-conf-main">
          ${pending ? pendingHTML(o) : `<div class="co-conf-hero">
            <div class="co-confetti" aria-hidden="true">${confettiHTML()}</div>
            <div class="co-check-circle">${ico("check")}</div>
            <h1>Commande confirmée&nbsp;!</h1>
            <p>Merci pour votre confiance.</p>
          </div>`}

          ${pending ? "" : `<div class="co-card co-sent">
            <span class="co-sent-ic">${ico("mail")}</span>
            <div><strong>Billets disponibles dans votre compte</strong><span>${esc(o.buyer.email)}</span></div>
            <span class="co-pill">Prêt</span>
          </div>`}

          <p class="co-sub co-next-title" style="margin:22px 0 0;font-weight:700;color:var(--text)">Que se passe-t-il ensuite ?</p>
          <div class="co-steps3">
            <div class="st"><b>${ico("ticket")}</b><strong>Billets envoyés</strong><span>Vos billets électroniques sont disponibles dans la page « Mes billets » de votre compte.</span></div>
            <span class="arrow">${ico("chev-r")}</span>
            <div class="st"><b>${ico("scan")}</b><strong>Présentez votre billet</strong><span>Le jour de l’événement, présentez le QR code à l’entrée pour accéder à l’événement.</span></div>
            <span class="arrow">${ico("chev-r")}</span>
            <div class="st"><b>${ico("calendar")}</b><strong>Profitez de l’événement</strong><span>Vivez une expérience incroyable et partagez vos meilleurs moments&nbsp;!</span></div>
          </div>

          <div class="co-conf-actions">
            <button class="co-btn-outline" type="button" id="seeTickets">${ico("ticket")}Voir mes billets</button>
            <a class="co-home-btn" href="../index.html" id="goHome">${ico("home")}Retourner à l’accueil</a>
          </div>

          <div class="co-card co-help">
            <p><strong>Besoin d’aide&nbsp;?</strong><br>Notre équipe est disponible pour vous accompagner.</p>
            <a class="co-btn-outline" href="aide.html">${ico("headset")}Contacter le support</a>
          </div>
        </div>

        <aside class="co-conf-summary co-summary" id="coSummary" aria-label="Récapitulatif de commande">
          <div class="co-order-top">
            <h2>Récapitulatif de commande</h2>
            <span class="co-order-num">Commande #${esc(o.orderNumber)}</span>
          </div>
          ${evMiniHTML(o)}
          <ul class="co-lines co-conf-lines" id="confLines">
            ${o.items.map(t => `<li><span>${esc(t.name)} × ${t.qty}</span><strong>${fcfa(t.qty * t.price)}</strong></li>`).join("")}
          </ul>
          <div class="co-conf-total"><span>Total ${pending ? "à payer" : "payé"}</span><strong>${fcfa(o.total)}</strong></div>

          <div class="co-tickets" id="confTickets">
            <div class="co-tickets-head"><h3>Vos billets</h3><span>${o.tickets.length} billet${o.tickets.length > 1 ? "s" : ""}</span></div>
            <ul class="co-ticket-list">
              ${o.tickets.map(t => `
                <li>
                  <span class="qr">${t.qr || !API_MODE ? qrSvg(t.qr || t.number, 52) : ""}</span>
                  <span class="co-tk-num"><b>${esc((t.name || "").toUpperCase())}</b><strong>${esc(t.desc || "")}</strong></span>
                  <span class="co-tk-badge">${esc(t.number)}</span>
                </li>`).join("")}
            </ul>
            ${pending ? "" : `<button class="co-dl-btn" type="button" id="dlTickets">${ico("download")}Télécharger tous les billets (PDF)</button>`}
          </div>
        </aside>
      </div>`;
  }

  function bindConfirmation() {
    const o = state.order;
    $$("[data-soon]", root).forEach(a => a.addEventListener("click", () => window.showToast(a.dataset.soon)));

    $("#seeTickets").addEventListener("click", () => { location.href = "mes-billets.html"; });

    $("#goHome").addEventListener("click", () => { try { sessionStorage.removeItem(SKEY); } catch (_) {} });

    if (o.status === "PENDING") bindPending();
    const dl = $("#dlTickets"); if (dl) dl.addEventListener("click", () => {
      const w = window.open("", "_blank");
      if (!w) { window.showToast("Autorisez les fenêtres pop-up pour télécharger vos billets."); return; }
      const kev = API_MODE ? {} : (KIFF.byId(o.eventId) || {});
      const rows = o.tickets.map(t => '<div class="pt">' + TicketDesign.html({
        design: API_MODE ? t.design : TicketDesign.forTicket(kev, t.designId, TicketDesign.typeIdByName(kev, t.name)),
        event: { title: o.title, dateISO: kev.dateISO, dateLabel: o.dateLabel, time: o.time, place: o.place, organizer: kev.organizer && kev.organizer.name, type: kev.type },
        ticket: { typeName: t.name, participant: t.participantName, number: t.number, price: t.price }, qr: qrSvg(t.qr || t.number, 200) }) + "</div>").join("");
      const css = new URL("css/base-client.css", location.href).href;
      w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Billets — ${esc(o.title)}</title>
        <link rel="stylesheet" href="${css}">
        <style>
          body{font-family:Arial,Helvetica,sans-serif;color:#101326;margin:24px;background:#fff}
          h1{font-size:18px;margin:0 0 4px}
          .meta{color:#666;font-size:12px;margin-bottom:22px}
          .pt{margin-bottom:22px;page-break-inside:avoid}
          @media print{ body{margin:10px} }
        </style></head><body>
        <h1>${esc(o.title)}</h1>
        <div class="meta">${esc(o.dateLabel)} • ${esc(o.time)} — ${esc(o.place)}</div>
        ${rows}
        <script>window.onload=()=>setTimeout(()=>window.print(),200)</script>
        </body></html>`);
      w.document.close();
    });
  }

  /* ==========================================================
     Rendu principal
     ========================================================== */
  function emptyStateHTML() {
    const back = state.eventId ? `evenement.html?id=${encodeURIComponent(state.eventId)}` : "../index.html#evenements";
    return `
      <section class="co-empty">
        <h1>Aucun billet sélectionné</h1>
        <p>Choisissez d’abord vos billets sur la page de l’événement pour lancer votre commande.</p>
        <a class="co-pay-btn" href="${back}">${ico("ticket")}Choisir mes billets</a>
      </section>`;
  }

  function render() {
    updateHeader();

    if (state.step === 4 && state.order) {
      document.title = "Confirmation — KiffEvent";
      root.innerHTML = `${crumbsHTML("Confirmation")}${confirmationHTML()}`;
      bindConfirmation();
      window.scrollTo({ top: 0, behavior: "auto" });
      return;
    }
    if (!cart) { document.title = "Commande — KiffEvent"; root.innerHTML = emptyStateHTML(); return; }

    document.title = `${STEP_LABELS[state.step - 1]} — Paiement — KiffEvent`;
    const bodies = { 1: billetsHTML, 2: informationsHTML, 3: paiementHTML };
    root.innerHTML = `
      ${crumbsHTML(STEP_LABELS[state.step - 1])}
      <div class="co-head">
        <h1>${ico("lock")}${STEP_TITLES[state.step][0]}</h1>
        <p>${STEP_TITLES[state.step][1]}</p>
        ${stepsHTML(state.step)}
      </div>
      <div class="co-body">
        <section class="co-main">${bodies[state.step]()}</section>
        ${summaryHTML()}
      </div>`;

    if (state.step === 1) bindBillets();
    if (state.step === 2) bindInformations();
    if (state.step === 3) bindPaiement();
    bindSummary();

    $$("[data-next]", root).forEach(b => b.addEventListener("click", () => {
      if (state.step === 1 && itemCount() === 0) { window.showToast("Choisissez au moins un billet."); return; }
      if (state.step === 2 && !validateInformations()) return;
      state.step++; persist(); render(); window.scrollTo({ top: 0, behavior: "auto" });
    }));
    $$("[data-prev]", root).forEach(b => b.addEventListener("click", () => {
      if (state.step === 1) { location.href = "evenement.html?id=" + encodeURIComponent(state.eventId); return; }
      state.step--; persist(); render(); window.scrollTo({ top: 0, behavior: "auto" });
    }));
  }

  render();
})();
