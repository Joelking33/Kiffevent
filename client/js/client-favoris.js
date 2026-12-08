/* favoris.html — événements favoris (les favoris restent consultables sans compte) */
(function () {
  "use strict";
  const U = ClientUI, esc = U.esc, box = document.getElementById("fvList");
  async function load() {
    U.state.loading(box, "Chargement de vos favoris…");
    try {
      const [favs, events] = await Promise.all([ClientAPI.getFavorites(), ClientAPI.getEvents()]);
      const items = events.filter(e => favs.indexOf(e.id) >= 0);
      if (!items.length) { U.state.empty(box, "heart", "Aucun favori pour le moment", "Touchez le cœur d'un événement pour le retrouver ici.", '<a class="u-btn" href="evenements.html">Découvrir les événements</a>'); return; }
      box.innerHTML = '<div class="fv-grid">' + items.map(e => {
        const min = Math.min.apply(null, e.tickets.map(t => t.price));
        return '<article class="fv-card"><div class="fv-img" style="background-image:url(\'' + esc(e.image) + '\')" aria-hidden="true"></div><div class="fv-body">' +
          (e.ended ? '<span class="fv-ended">Terminé</span>' : "") +
          '<h2><a href="evenement.html?id=' + encodeURIComponent(e.id) + '">' + esc(e.title) + "</a></h2>" +
          '<div class="fv-meta">' + U.icon("calendar") + "<span>" + esc(KIFF.shortDate(e)) + " • " + esc(e.time) + "</span></div>" +
          '<div class="fv-meta">' + U.icon("pin") + "<span>" + esc(e.place) + "</span></div>" +
          '<div class="fv-price">' + (min === 0 ? "Gratuit" : "À partir de " + KIFF.fcfa(min)) + "</div></div>" +
          '<button class="fv-rm" type="button" data-id="' + esc(e.id) + '" aria-label="Retirer des favoris : ' + esc(e.title) + '">' + U.icon("heart") + "</button></article>";
      }).join("") + "</div>";
      box.querySelectorAll(".fv-rm").forEach(b => b.addEventListener("click", async () => { await ClientAPI.toggleFavorite(b.dataset.id); U.toast("Retiré des favoris."); load(); }));
    } catch (e) { U.state.error(box, e.message, load); }
  }
  load();
})();
