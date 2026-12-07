/* ==========================================================
   commande.js — parcours de commande (commande.html)
   Lit le panier transmis par la page événement (sessionStorage),
   fait avancer les 4 étapes et simule un paiement (100% front-end).
   ========================================================== */
(function () {
  "use strict";

  /* ---------- Outils ---------- */
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ico = (n, cls = "") => `<svg class="c-i ${cls}" aria-hidden="true"><use href="#c-${n}"/></svg>`;
  const fcfa = KIFF.fcfa;
  const pad = n => String(n).padStart(2, "0");
  const root = $("#coRoot");

  /* ---------- QR décoratif (démo) : motif déterministe, pas un vrai code scannable ---------- */
  function mulberry32(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function qrSvg(seed, size) {
    const n = 9, rnd = mulberry32(seed);
    const corner = (x, y) => (x < 3 && y < 3) || (x < 3 && y >= n - 3) || (x >= n - 3 && y < 3);
    let cells = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let on;
      if (corner(x, y)) { const lx = x % 3, ly = y % 3; on = !(lx === 1 && ly === 1); }
      else on = rnd() > 0.55;
      if (on) cells += `<rect x="${x}" y="${y}" width="1" height="1"/>`;
    }
    return `<svg viewBox="0 0 ${n} ${n}" width="${size}" height="${size}" role="img" aria-label="Code QR du billet"><rect width="${n}" height="${n}" fill="#fff"/><g fill="#171323">${cells}</g></svg>`;
  }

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
  const ALL_METHODS = METHODS.concat(MORE_METHODS);
  const PROMO_CODES = { KIFF10: 0.10 };

  /* ---------- Panier transmis par la page événement ---------- */
  const qId = new URLSearchParams(location.search).get("id");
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
    buyer: { fullName: "Joel King", email: "joel.king@example.com", phone: "" },
    accept: false,
    method: "wave",
    moreOpen: false,
    promo: "", promoPct: 0, promoMsg: "",
    order: null
  };

  function persist() {
    try { sessionStorage.setItem(SKEY, JSON.stringify(state)); } catch (_) {}
  }

  /* ---------- Calculs ---------- */
  function subtotal() { return state.items.reduce((s, t) => s + t.qty * t.price, 0); }
  function serviceFee() { const st = subtotal(); return st > 0 ? Math.round(st * 0.05 / 500) * 500 || Math.round(st * 0.05) : 0; }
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
          <span>J’accepte les <a href="#" data-soon="Les conditions générales seront bientôt disponibles.">Conditions générales</a> et la <a href="#" data-soon="La politique de confidentialité sera bientôt disponible.">Politique de confidentialité</a>.</span>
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
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { $("#errEmail").textContent = "Adresse e-mail invalide."; ok = false; }
    if (phone && phone.replace(/\D/g, "").length < 8) { $("#errPhone").textContent = "Numéro de téléphone invalide."; ok = false; }
    if (!accept) { $("#errAccept").textContent = "Merci d’accepter les conditions pour continuer."; ok = false; }
    if (ok) state.buyer = { fullName: name, email, phone };
    else window.showToast("Merci de corriger les champs en rouge.");
    return ok;
  }

  /* ==========================================================
     Étape 3 — Paiement
     ========================================================== */
  function pmLogoHTML(m) {
    if (m.kind === "wave") return `<span class="co-pm-logo" style="background:${m.color}">${ico("wave")}</span>`;
    if (m.kind === "card") return `<span class="co-pm-logo" style="background:${m.color}">${ico("card")}</span>`;
    return `<span class="co-pm-logo" style="background:${m.color};color:${m.textColor || "#fff"}">${esc(m.glyph)}</span>`;
  }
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
        <button class="co-more-toggle" type="button" id="moreToggle" aria-expanded="${state.moreOpen}">
          <span class="co-pm-logo">${ico("dots")}</span>
          <span class="co-pm-info"><strong>Autres moyens</strong><span class="co-pm-sub" style="display:block">PayPal, virement bancaire, etc.</span></span>
          <svg class="c-i co-chev"><use href="#c-chev-r"/></svg>
        </button>
        <div class="co-pm-more ${state.moreOpen ? "open" : ""}" id="moreBox">
          <div class="co-pm-list">${MORE_METHODS.map(pmRow).join("")}</div>
        </div>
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
        ${state.promoMsg ? `<p class="co-promo-note ${state.promoPct ? "ok" : "bad"}">${esc(state.promoMsg)}</p>` : ""}
        <div class="co-secure-note">${ico("shield")}<span>Paiement 100% sécurisé. Vos données sont protégées par un cryptage SSL 256 bits.</span></div>
        <button class="co-pay-btn" type="button" id="payBtn" ${itemCount() === 0 ? "disabled" : ""}>${ico("lock")}Payer ${fcfa(total)}</button>
        <p class="co-pay-note">${ico("lock")}En cliquant sur « Payer », vous acceptez nos <a href="#" data-soon="Les conditions générales seront bientôt disponibles.">Conditions générales</a> et <a href="#" data-soon="La politique de confidentialité sera bientôt disponible.">Politique de confidentialité</a>.</p>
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

  function applyPromo() {
    const code = $("#promoInput").value.trim();
    state.promo = code;
    if (!code) { state.promoMsg = ""; state.promoPct = 0; }
    else if (PROMO_CODES[code.toUpperCase()]) { state.promoPct = PROMO_CODES[code.toUpperCase()]; state.promoMsg = `Code appliqué : −${Math.round(state.promoPct * 100)}% sur vos billets.`; }
    else { state.promoPct = 0; state.promoMsg = "Code promo invalide."; }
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
  function submitOrder() {
    if (itemCount() === 0) { window.showToast("Choisissez au moins un billet."); return; }
    const payBtn = $("#payBtn");
    if (payBtn) { payBtn.disabled = true; payBtn.innerHTML = ico("lock") + "Paiement en cours…"; }

    setTimeout(() => {
      const d = new Date();
      const orderNumber = `KE${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${Math.floor(1000 + Math.random() * 9000)}`;
      const method = ALL_METHODS.find(m => m.id === state.method);
      let n = 0;
      const flat = [];
      state.items.filter(t => t.qty > 0).forEach(t => { for (let i = 0; i < t.qty; i++) flat.push({ name: t.name, desc: t.desc, num: ++n }); });

      const order = {
        orderNumber, eventId: state.eventId, title: cart.title, image: cart.image,
        dateLabel: cart.dateLabel, time: cart.time, place: cart.place,
        items: state.items.filter(t => t.qty > 0).map(t => ({ name: t.name, qty: t.qty, price: t.price })),
        subtotal: subtotal(), discount: discount(), serviceFee: serviceFee(), methodFee: methodFee(),
        total: grandTotal(), method: method ? method.name : state.method,
        buyer: state.buyer, tickets: flat, at: new Date().toISOString()
      };

      try {
        const orders = JSON.parse(localStorage.getItem("kiffevent:orders") || "[]");
        orders.push(order);
        localStorage.setItem("kiffevent:orders", JSON.stringify(orders));
      } catch (_) {}
      try { sessionStorage.removeItem("kiffevent:checkout"); } catch (_) {}

      state.order = order; state.step = 4; persist(); render();
      window.showToast("Commande confirmée. Merci pour votre confiance !");
    }, 700);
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

  function confirmationHTML() {
    const o = state.order;
    return `
      <div class="co-conf">
        <div class="co-conf-main">
          <div class="co-conf-hero">
            <div class="co-confetti" aria-hidden="true">${confettiHTML()}</div>
            <div class="co-check-circle">${ico("check")}</div>
            <h1>Commande confirmée&nbsp;!</h1>
            <p>Merci pour votre confiance 🎉</p>
          </div>

          <div class="co-card co-sent">
            <span class="co-sent-ic">${ico("mail")}</span>
            <div><strong>Confirmation envoyée</strong><span>${esc(o.buyer.email)}</span></div>
            <span class="co-pill">Envoyé ✓</span>
          </div>

          <p class="co-sub co-next-title" style="margin:22px 0 0;font-weight:700;color:var(--text)">Que se passe-t-il ensuite ?</p>
          <div class="co-steps3">
            <div class="st"><b>${ico("ticket")}</b><strong>Billets envoyés</strong><span>Vos billets électroniques vous sont envoyés par e-mail et disponibles dans votre compte.</span></div>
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
            <button class="co-btn-outline" type="button" data-soon="Le support sera bientôt disponible.">${ico("headset")}Contacter le support</button>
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
          <div class="co-conf-total"><span>Total payé</span><strong>${fcfa(o.total)}</strong></div>

          <div class="co-tickets" id="confTickets">
            <div class="co-tickets-head"><h3>Vos billets</h3><span>${o.tickets.length} billet${o.tickets.length > 1 ? "s" : ""}</span></div>
            <ul class="co-ticket-list">
              ${o.tickets.map(t => `
                <li>
                  <span class="qr">${qrSvg(t.num * 97 + o.orderNumber.length, 44)}</span>
                  <span class="co-tk-num"><b>${esc((t.name || "").toUpperCase())}</b><strong>${esc(t.desc || "")}</strong></span>
                  <span class="co-tk-badge">BILLET #${t.num}</span>
                </li>`).join("")}
            </ul>
            <button class="co-dl-btn" type="button" id="dlTickets">${ico("download")}Télécharger tous les billets (PDF)</button>
          </div>
        </aside>
      </div>`;
  }

  function bindConfirmation() {
    const o = state.order;
    $$("[data-soon]", root).forEach(a => a.addEventListener("click", () => window.showToast(a.dataset.soon)));

    $("#seeTickets").addEventListener("click", () => {
      const box = $("#confTickets");
      if (window.matchMedia("(max-width:760px)").matches) {
        box.classList.toggle("force");
        $("#confLines").classList.toggle("force");
      }
      box.scrollIntoView({ behavior: "smooth", block: "center" });
      box.classList.add("co-flash"); setTimeout(() => box.classList.remove("co-flash"), 2000);
    });

    $("#goHome").addEventListener("click", () => { try { sessionStorage.removeItem(SKEY); } catch (_) {} });

    $("#dlTickets").addEventListener("click", () => {
      const w = window.open("", "_blank");
      if (!w) { window.showToast("Autorisez les fenêtres pop-up pour télécharger vos billets."); return; }
      const rows = o.tickets.map(t => `
        <div class="pt">
          <div class="pt-info"><b>${esc((t.name || "").toUpperCase())}</b><p>${esc(t.desc || "")}</p><span>Billet #${t.num} — Commande ${esc(o.orderNumber)}</span></div>
          <div class="pt-qr">${qrSvg(t.num * 97 + o.orderNumber.length, 96)}</div>
        </div>`).join("");
      w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Billets — ${esc(o.title)}</title>
        <style>
          body{font-family:Arial,Helvetica,sans-serif;color:#101326;margin:24px}
          h1{font-size:18px;margin:0 0 4px}
          .meta{color:#666;font-size:12px;margin-bottom:22px}
          .pt{display:flex;align-items:center;justify-content:space-between;gap:16px;border:1px solid #ddd;border-radius:10px;padding:14px 16px;margin-bottom:14px;page-break-inside:avoid}
          .pt-info b{display:block;font-size:13px;letter-spacing:.04em}
          .pt-info p{margin:4px 0;color:#444;font-size:12px}
          .pt-info span{color:#888;font-size:11px}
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
