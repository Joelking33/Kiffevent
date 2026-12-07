const DISPLAY_TITLES = {
  "fally-ipupa-live-abidjan": "Fally Ipupa Live Abidjan 2024",
  "finale-championnat-national": "Finale Championnat National",
  "abidjan-music-festival": "Abidjan Music Festival",
  "leadership-innovation": "Leadership & Innovation",
  "le-malade-imaginaire": "Le Malade imaginaire",
  "masterclass-creation-digitale": "Masterclass Création Digitale",
  "soiree-afrobeat": "Soirée Afrobeat"
};

const events = KIFF.events.map(e => ({
  ...e,
  displayTitle: DISPLAY_TITLES[e.id] || e.title,
  tag: e.tag || ({ Concerts: "CONCERT", Sport: "SPORT", Festivals: "FESTIVAL", Conférences: "CONFÉRENCE", Théâtre: "THÉÂTRE", Formation: "FORMATION" }[e.cat] || "AUTRE"),
  tagClass: e.tagClass || "purple-tag",
  date: e.date,
  place: e.place,
  price: KIFF.fcfa(e.tickets[0].price),
  image: e.image
}));

const grid = document.getElementById("eventsGrid");
const toast = document.getElementById("toast");
const modal = document.getElementById("modal");
const modalTitle = document.getElementById("modalTitle");
let activeCategory = "all";
let search = "";
let page = 0;

function showToast(message){
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(window.__toast);
  window.__toast = setTimeout(()=>toast.classList.remove("show"),2200);
}

function filteredEvents(){
  return events.filter(e => {
    const categoryOk = activeCategory === "all" || e.cat === activeCategory;
    const text = `${e.title} ${e.cat} ${e.place}`.toLowerCase();
    return categoryOk && text.includes(search.toLowerCase());
  });
}

function renderEvents(){
  const list = filteredEvents();
  if(!list.length){
    grid.innerHTML = `<div style="grid-column:1/-1;padding:35px;text-align:center;color:#777;font-size:13px">Aucun événement trouvé.</div>`;
    return;
  }
  grid.innerHTML = list.map((e,i)=>`
    <article class="event-card" data-event-url="client/evenement.html?id=${encodeURIComponent(e.id)}" tabindex="0" role="link" aria-label="Voir les détails de ${e.displayTitle}">
      <div class="event-image" style="background-image:url('${e.image}')">
        <span class="tag ${e.tagClass}">${e.tag}</span>
      </div>
      <div class="event-info">
        <h3 title="${e.displayTitle}">${e.displayTitle}</h3>
        <p>▣ &nbsp;${e.date} • ${e.time}</p>
        <p>⌖ &nbsp;${e.place}</p>
        <div class="price-row">
          <span class="price">${e.price}</span>
          <button class="heart" aria-label="Ajouter aux favoris" data-title="${e.title}">♡</button>
        </div>
      </div>
    </article>
  `).join("");

  grid.querySelectorAll(".heart").forEach(btn=>{
    btn.addEventListener("click", event => {
      event.stopPropagation();
      btn.textContent = btn.textContent === "♡" ? "♥" : "♡";
      showToast(btn.textContent === "♥" ? "Événement ajouté aux favoris" : "Retiré des favoris");
    });
  });

  grid.querySelectorAll(".event-card").forEach(card => {
    const openDetails = () => { window.location.href = card.dataset.eventUrl; };
    card.addEventListener("click", openDetails);
    card.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openDetails();
      }
    });
  });
}

document.getElementById("searchForm").addEventListener("submit", e=>{
  e.preventDefault();
  search = document.getElementById("searchInput").value.trim();
  renderEvents();
  document.getElementById("evenements").scrollIntoView({behavior:"smooth"});
  showToast(search ? `Recherche : ${search}` : "Affichage de tous les événements");
});

document.querySelectorAll(".category").forEach(btn=>{
  btn.addEventListener("click",()=>{
    document.querySelectorAll(".category").forEach(x=>x.classList.remove("active"));
    btn.classList.add("active");
    activeCategory = btn.dataset.category;
    renderEvents();
    document.getElementById("evenements").scrollIntoView({behavior:"smooth",block:"start"});
  });
});

document.querySelectorAll(".filter-btn").forEach(btn=>{
  btn.addEventListener("click",()=>{
    const type = btn.dataset.filter;
    showToast(type === "location" ? "Filtre Lieu ouvert" : type === "date" ? "Filtre Date ouvert" : "Filtre Catégorie ouvert");
  });
});

document.getElementById("seeAll").addEventListener("click",()=>{
  activeCategory = "all";
  search = "";
  document.getElementById("searchInput").value = "";
  document.querySelectorAll(".category").forEach(x=>x.classList.remove("active"));
  document.querySelector(".category").classList.add("active");
  renderEvents();
  showToast("Tous les événements sont affichés");
});

document.getElementById("prevBtn").addEventListener("click",()=>{
  const cards = grid.querySelectorAll(".event-card");
  if(cards.length) grid.scrollBy({left:-cards[0].getBoundingClientRect().width-17,behavior:"smooth"});
});
document.getElementById("nextBtn").addEventListener("click",()=>{
  const cards = grid.querySelectorAll(".event-card");
  if(cards.length) grid.scrollBy({left:cards[0].getBoundingClientRect().width+17,behavior:"smooth"});
});

function openModal(title){
  modalTitle.textContent = title;
  modal.classList.add("open");
}
document.getElementById("loginBtn").addEventListener("click",()=>{ window.location.href = "client/connexion.html"; });
document.getElementById("modalClose").addEventListener("click",()=>modal.classList.remove("open"));
modal.addEventListener("click",e=>{if(e.target===modal) modal.classList.remove("open")});

document.querySelectorAll(".main-nav a").forEach(a=>{
  a.addEventListener("click",()=>{
    document.querySelectorAll(".main-nav a").forEach(x=>x.classList.remove("active"));
    a.classList.add("active");
  });
});

/* ==========================================================
   Menu mobile (le bouton « S'inscrire » doit rester accessible sur téléphone)
   ========================================================== */
const navbar = document.querySelector(".navbar");
const menuBtn = document.getElementById("menuBtn");
function closeMenu(){
  navbar.classList.remove("menu-open");
  menuBtn.setAttribute("aria-expanded","false");
  menuBtn.textContent = "☰";
}
menuBtn.addEventListener("click",()=>{
  const open = navbar.classList.toggle("menu-open");
  menuBtn.setAttribute("aria-expanded",String(open));
  menuBtn.textContent = open ? "✕" : "☰";
});
document.querySelectorAll(".main-nav a").forEach(a=>a.addEventListener("click",closeMenu));
document.getElementById("loginBtn").addEventListener("click",closeMenu);
window.matchMedia("(min-width:761px)").addEventListener("change",e=>{ if(e.matches) closeMenu(); });

/* ==========================================================
   Menu « Client / Organisateur » — s'ouvre avec le bouton « S'inscrire »
   ========================================================== */
// Pages vers lesquelles envoyer chaque profil après « Continuer ».
// Laisse vide pour ouvrir le formulaire « Créer un compte » existant. Exemple : client:"client.html"
const ROUTES = { client:"client/connexion.html", organisateur:"organisateur/index.html" };

const signupBtn = document.getElementById("signupBtn");
const roleModal = document.getElementById("roleModal");
const roleForm = document.getElementById("roleForm");
const roleContinue = document.getElementById("roleContinue");
const roleHint = document.getElementById("roleHint");

const selectedRole = () => roleForm.querySelector('input[name="role"]:checked');

function syncRole(){
  const choice = selectedRole();
  roleContinue.disabled = !choice;                     // « Continuer » actif seulement si un choix est fait
  roleHint.textContent = choice
    ? "Vous pourrez modifier ce choix à tout moment."
    : "Sélectionnez une option pour continuer.";
}

function openRoleModal(){
  closeMenu();
  roleForm.reset();
  syncRole();
  roleModal.classList.add("open");
  document.body.classList.add("no-scroll");
  roleForm.querySelector("input").focus();
}

function closeRoleModal(restoreFocus = true){
  roleModal.classList.remove("open");
  document.body.classList.remove("no-scroll");
  if(restoreFocus) (signupBtn.offsetParent ? signupBtn : menuBtn).focus();
}

signupBtn.addEventListener("click", openRoleModal);
document.getElementById("roleClose").addEventListener("click",()=>closeRoleModal());
roleModal.addEventListener("click",e=>{ if(e.target === roleModal) closeRoleModal(); });
roleForm.addEventListener("change", syncRole);

roleForm.addEventListener("submit",e=>{
  e.preventDefault();
  const choice = selectedRole();
  if(!choice){ roleHint.textContent = "Veuillez choisir une option avant de continuer."; return; }

  try{ localStorage.setItem("kiffevent:role", choice.value); }catch(_){}   // mémorise le profil

  const url = ROUTES[choice.value];
  if(url){
    window.location.href = url + (url.includes("?") ? "&" : "?") + "role=" + encodeURIComponent(choice.value);
    return;
  }
  closeRoleModal(false);
  openModal(choice.value === "client" ? "Créer un compte client" : "Créer un compte organisateur");
});

// Clavier : Échap ferme, Tab reste dans la fenêtre ouverte
document.addEventListener("keydown",e=>{
  if(e.key === "Escape"){
    if(roleModal.classList.contains("open")) closeRoleModal();
    modal.classList.remove("open");
    closeMenu();
    return;
  }
  if(e.key === "Tab" && roleModal.classList.contains("open")){
    const stops = [document.getElementById("roleClose"), selectedRole() || roleForm.querySelector("input")];
    if(!roleContinue.disabled) stops.push(roleContinue);
    const i = stops.indexOf(document.activeElement);
    if(!e.shiftKey && i === stops.length-1){ e.preventDefault(); stops[0].focus(); }
    else if(e.shiftKey && i <= 0){ e.preventDefault(); stops[stops.length-1].focus(); }
  }
});

renderEvents();
// Arrivée depuis une autre page via « S'inscrire » : ouvre le choix du profil
if(location.hash === "#inscription"){ document.getElementById("signupBtn").click(); }
