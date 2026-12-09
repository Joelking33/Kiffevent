/* mes-billets.html — billets de l'utilisateur connecté (même stockage que l'Admin et le Staff) */
(function () {
  "use strict";
  const U = ClientUI, esc = U.esc, list = document.getElementById("mbList");
  if (!U.requireAuth()) return;
  let tickets = [], refunds = [], filter = "all";

  function view(t) {                                        // état affiché
    if (t.status === "VALID" && t.event && t.event.ended) return { key: "EXPIRED", label: "Expiré" };
    return { VALID: { key: "VALID", label: "Valide" }, USED: { key: "USED", label: "Utilisé" + (t.usedAt ? " à " + t.usedAt : "") }, REFUNDED: { key: "REFUNDED", label: "Remboursé" } }[t.status] || { key: "VALID", label: t.status };
  }

  function render() {
    if (!tickets.length) {
      U.state.empty(list, "ticket", "Aucun billet pour le moment", "Vos billets apparaîtront ici dès votre première commande.", '<a class="u-btn" href="evenements.html">Découvrir les événements</a>');
      return;
    }
    const shown = tickets.filter(t => filter === "all" || t.status === filter);
    if (!shown.length) { U.state.empty(list, "search", "Aucun billet dans cette catégorie", "", ""); return; }
    list.innerHTML = '<div class="mb-list">' + shown.map(t => {
      const v = view(t), ev = t.event;
      return '<article class="mb-card"' + (t.design ? ' style="border-left:5px solid ' + esc(t.design.color) + '"' : "") + '><div class="mb-img" style="' + (ev && ev.image ? "background-image:url('" + esc(ev.image) + "')" : "") + '" aria-hidden="true"></div><div class="mb-body">' +
        '<div class="mb-top"><h2>' + esc(t.eventTitle) + '</h2><span class="mb-badge ' + v.key + '">' + esc(v.label) + "</span></div>" +
        (ev ? '<div class="mb-meta">' + U.icon("calendar") + "<span>" + esc(KIFF.shortDate(ev)) + " • " + esc(ev.time) + "</span></div>" +
          '<div class="mb-meta">' + U.icon("pin") + "<span>" + esc(ev.place) + "</span></div>" : "") +
        '<div class="mb-meta">' + U.icon("ticket") + "<span>" + esc(t.ticketType) + " — " + esc(t.participantName) + "</span></div>" +
        '<div class="mb-num">' + esc(t.number) + "</div>" +
        '<div class="mb-actions"><button class="u-btn" type="button" data-qr="' + esc(t.number) + '"' + (t.status === "REFUNDED" ? " disabled" : "") + ">" + U.icon("qr") + "Afficher le QR code</button>" +
        (ev ? '<a class="u-btn ghost" href="evenement.html?id=' + encodeURIComponent(ev.id) + '">Voir l\'événement</a>' : "") + "</div>" + extraActions(t, v) + "</div></article>";
    }).join("") + "</div>";
    list.querySelectorAll("[data-ics]").forEach(b => b.addEventListener("click", () => { const t = tickets.find(x => x.number === b.dataset.ics); if (t && t.event) U.downloadIcs(t.event, t); }));
    list.querySelectorAll("[data-transfer]").forEach(b => b.addEventListener("click", () => openTransfer(b.dataset.transfer)));
    list.querySelectorAll("[data-refund]").forEach(b => b.addEventListener("click", () => openRefund(b.dataset.refund)));
    list.querySelectorAll("[data-qr]").forEach(b => b.addEventListener("click", () => openQR(b.dataset.qr)));
  }

  function extraActions(t, v) {
    const ev = t.event, pend = refunds.find(r => r.ticketNumber === t.number && r.status === "PENDING"), done = refunds.find(r => r.ticketNumber === t.number && r.status === "REJECTED");
    let h = "";
    if (ev && t.status !== "REFUNDED") h += '<button class="u-btn ghost" type="button" data-ics="' + esc(t.number) + '">' + U.icon("calendar") + "Ajouter à l'agenda</button>";
    if (t.status === "VALID" && v.key === "VALID" && ev && ev.saleOpen && !pend) h += '<button class="u-btn ghost" type="button" data-transfer="' + esc(t.number) + '">Transférer</button><button class="u-btn ghost" type="button" data-refund="' + esc(t.number) + '">Demander un remboursement</button>';
    const note = pend ? '<p class="mb-note">Demande de remboursement en cours d\'examen.</p>' : done ? '<p class="mb-note">Demande de remboursement refusée' + (done.decisionNote ? " : " + esc(done.decisionNote) : ".") + "</p>" : "";
    return (h ? '<div class="mb-actions mb-actions2">' + h + "</div>" : "") + note;
  }

  function openTransfer(number) {
    const t = tickets.find(x => x.number === number); if (!t) return;
    const d = U.openDialog('<div class="mb-dialog"><h2>Transférer le billet</h2><p class="mb-sub">' + esc(t.eventTitle) + " — " + esc(t.ticketType) + '</p><form id="trForm" novalidate><div class="u-field"><label for="trEmail">E-mail du compte KiffEvent du destinataire</label><input id="trEmail" type="email" autocomplete="off"><span class="u-err" id="trErr" role="alert"></span></div><p class="mb-note">Le billet passera à son nom. Vous ne pourrez plus l\'utiliser.</p><button class="u-btn" type="submit">Transférer</button></form></div>');
    d.el.querySelector("#trForm").addEventListener("submit", async e => {
      e.preventDefault(); const btn = e.target.querySelector("button"), err = d.el.querySelector("#trErr"); err.textContent = ""; btn.disabled = true;
      try { const r = await ClientAPI.transferTicket({ ticketNumber: number, toEmail: d.el.querySelector("#trEmail").value }); d.close(); U.toast("Billet transféré à " + r.to + "."); load(); }
      catch (x) { err.textContent = x.message; btn.disabled = false; }
    });
  }

  function openRefund(number) {
    const t = tickets.find(x => x.number === number); if (!t) return;
    const d = U.openDialog('<div class="mb-dialog"><h2>Demande de remboursement</h2><p class="mb-sub">' + esc(t.eventTitle) + " — " + esc(t.ticketType) + '</p><form id="rfForm" novalidate><div class="u-field"><label for="rfReason">Motif</label><textarea id="rfReason" maxlength="500"></textarea><span class="u-err" id="rfErr" role="alert"></span></div><p class="mb-note">Votre demande est examinée par KiffEvent. Si elle est acceptée, le billet est annulé et remboursé sur votre moyen de paiement. Voir la <a href="remboursement.html">politique de remboursement</a>.</p><button class="u-btn" type="submit">Envoyer la demande</button></form></div>');
    d.el.querySelector("#rfForm").addEventListener("submit", async e => {
      e.preventDefault(); const btn = e.target.querySelector("button"), err = d.el.querySelector("#rfErr"); err.textContent = ""; btn.disabled = true;
      try { await ClientAPI.requestRefund({ ticketNumber: number, reason: d.el.querySelector("#rfReason").value }); d.close(); U.toast("Demande envoyée."); load(); }
      catch (x) { err.textContent = x.message; btn.disabled = false; }
    });
  }

  function ticketHtml(t) {
    const ev = t.event || {};
    return TicketDesign.html({ design: t.design, status: t.status,
      event: { title: t.eventTitle, dateISO: ev.dateISO, time: ev.time, place: ev.place, organizer: ev.organizer && ev.organizer.name, type: ev.type },
      ticket: { typeName: t.ticketType, participant: t.participantName, number: t.number, price: t.price }, qr: U.qrSvg(t.number, 200) });
  }
  function openQR(number) {
    const t = tickets.find(x => x.number === number); if (!t) return;
    const d = U.openDialog('<div class="mb-dialog mb-ticket"><h2>Mon billet</h2>' + ticketHtml(t) + '<div class="mb-tk-actions"><button class="u-btn" type="button" id="mbPrint">' + U.icon("download") + 'Enregistrer en PDF / imprimer</button><button class="u-btn ghost" type="button" id="mbDl">' + U.icon("qr") + "Télécharger le QR code (PNG)</button></div></div>");
    d.el.classList.add("u-dialog-wide");
    d.el.querySelector("#mbPrint").addEventListener("click", () => { document.body.classList.add("print-ticket"); window.print(); setTimeout(() => document.body.classList.remove("print-ticket"), 500); });
    d.el.querySelector("#mbDl").addEventListener("click", () => { const cv = document.createElement("canvas"); U.qrCanvas(cv, t.number, 520); const a = document.createElement("a"); a.href = cv.toDataURL("image/png"); a.download = t.number + ".png"; document.body.appendChild(a); a.click(); a.remove(); });
  }

  async function load() {
    U.state.loading(list, "Chargement de vos billets…");
    try { [tickets, refunds] = await Promise.all([ClientAPI.getMyTickets(), ClientAPI.getMyRefunds()]); render(); }
    catch (e) { U.state.error(list, e.message, load); }
  }

  document.getElementById("mbTabs").addEventListener("click", e => {
    const b = e.target.closest("button[data-f]"); if (!b) return;
    filter = b.dataset.f;
    document.querySelectorAll("#mbTabs button").forEach(x => { const on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-selected", String(on)); });
    render();
  });
  // Le Staff peut scanner dans un autre onglet : on actualise quand l'onglet redevient actif
  window.addEventListener("storage", e => { if (e.key === "kiffevent_admin_state_v2") load(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
  load();
})();
