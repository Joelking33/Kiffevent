/* ==========================================================
   events-data.js — SOURCE UNIQUE des événements
   ----------------------------------------------------------
   Chaque objet contient les informations renseignées par l'organisateur
   lors de la création de l'événement. La page d'accueil (cartes) et la page
   de détail (evenement.html) lisent ce même fichier.

   Champs obligatoires : title, cat, dateISO (AAAA-MM-JJ), time ("20h00"), place, image
   Tous les autres champs sont optionnels (valeurs par défaut prévues plus bas).
   Optionnel : gallery = [url, url, ...] pour afficher plusieurs photos (sinon une seule).

   ➜ Événements créés par un organisateur : enregistre l'objet dans
     localStorage["kiffevent:createdEvents"] (tableau JSON) — ou remplace cette
     lecture par un appel à ton API. Ils apparaîtront automatiquement
     sur l'accueil et auront leur propre page de détail.
   ========================================================== */
(function () {
  "use strict";

  /* Dates de démonstration relatives à aujourd'hui (les exemples restent « à venir »).
     Un vrai événement fournira sa date AAAA-MM-JJ depuis l'API. */
  function inDays(n) { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }

  const IMG = {
    concert:    "https://images.unsplash.com/photo-1492684223066-81342ee5ff30?auto=format&fit=crop&w=900&q=85",
    sport:      "https://images.unsplash.com/photo-1461896836934-ffe607ba8211?auto=format&fit=crop&w=900&q=85",
    festival:   "https://images.unsplash.com/photo-1506157786151-b8491531f063?auto=format&fit=crop&w=900&q=85",
    conference: "https://images.unsplash.com/photo-1505373877841-8d25f7d46678?auto=format&fit=crop&w=900&q=85",
    theatre:    "https://images.unsplash.com/photo-1503095396549-807759245b35?auto=format&fit=crop&w=900&q=85",
    formation:  "https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=900&q=85",
    afrobeat:   "https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?auto=format&fit=crop&w=900&q=85"
  };

  /* Données d'exemple — à remplacer par les vrais événements */
  const BASE = [
    {
      id: "fally-ipupa-live-abidjan",
      title: "Fally Ipupa Live Abidjan 2026", cat: "Concerts", tag: "EN VEDETTE", tagClass: "purple-tag",
      featured: true, popular: true,
      dateISO: inDays(21), time: "20h00", doors: "18h00",
      place: "Palais de la Culture", city: "Treichville, Abidjan",
      image: IMG.concert,
      gallery: [IMG.concert, IMG.afrobeat, IMG.festival],
      rating: 4.8, reviewsCount: 1200, ratingDist: [80, 14, 4, 1, 1], interested: 128,
      description: [
        "Le King de la Rumba congolaise, Fally Ipupa, revient à Abidjan pour un concert exceptionnel au Palais de la Culture ! Une soirée mémorable avec tous ses plus grands hits et des surprises exclusives.",
        "Les portes ouvrent à 18h00 : profitez de l'ambiance, de la restauration sur place et d'une première partie avec des artistes invités."
      ],
      features: ["Live 100%", "Son & Lumière", "Sécurité assurée", "Restauration", "Parking disponible"],
      audience: "Ouvert à tous. À partir de 12 ans.",
      tickets: [
        { id: "standard", name: "Standard", price: 15000, desc: "Accès à la salle principale", color: "#179be8" },
        { id: "vip",      name: "VIP",      price: 30000, desc: "Accès prioritaire + zone VIP", color: "#f59e0b" },
        { id: "vvip",     name: "VVIP",     price: 50000, desc: "Accès backstage + boisson offerte", color: "#ec4899", badge: "Meilleure expérience", remaining: 8 }
      ],
      organizer: { name: "KP Events", initials: "KP", verified: true, eventsCount: 25, about: "Organisateur d'événements musicaux et culturels à Abidjan." },
      program: [
        { time: "18h00", title: "Ouverture des portes" },
        { time: "19h00", title: "Première partie", desc: "Artistes invités" },
        { time: "20h00", title: "Concert de Fally Ipupa" },
        { time: "22h30", title: "Fin de la soirée" }
      ],
      reviews: [
        { name: "Aminata K.", rating: 5, when: "Édition précédente", text: "Une ambiance incroyable du début à la fin, organisation au top et son impeccable." },
        { name: "Yao B.", rating: 5, when: "Édition précédente", text: "Entrée rapide, personnel accueillant. Je recommande la formule VIP." }
      ]
    },
    {
      id: "finale-championnat-national",
      title: "Finale Championnat National", cat: "Sport", tag: "SPORT", tagClass: "green-tag", popular: true,
      dateISO: inDays(9), time: "16h00", doors: "14h30",
      place: "Palais des Sports", city: "Treichville, Abidjan",
      image: IMG.sport,
      rating: 4.6, reviewsCount: 540, ratingDist: [68, 22, 6, 2, 2], interested: 342,
      description: [
        "La grande finale du championnat national réunit les deux meilleures équipes de la saison dans une ambiance de feu. Venez soutenir vos couleurs en famille ou entre amis.",
        "Animations, musique et espace restauration à l'intérieur du Palais des Sports."
      ],
      features: ["Ambiance supporters", "Restauration", "Sécurité assurée", "Boutique officielle"],
      audience: "Ouvert à tous. Les enfants de moins de 12 ans doivent être accompagnés.",
      tickets: [
        { id: "populaire", name: "Tribune populaire", price: 5000,  desc: "Accès aux gradins", color: "#179be8" },
        { id: "couverte",  name: "Tribune couverte",  price: 10000, desc: "Places assises couvertes", color: "#f59e0b" },
        { id: "loge",      name: "Loge VIP",          price: 25000, desc: "Loge privée + rafraîchissements", color: "#ec4899", badge: "Meilleure vue", remaining: 12 }
      ],
      organizer: { name: "Arena Sports CI", initials: "AS", verified: true, eventsCount: 42, about: "Organisation de compétitions et d'événements sportifs à Abidjan." },
      program: [
        { time: "14h30", title: "Ouverture des portes" },
        { time: "15h30", title: "Animations et présentation des équipes" },
        { time: "16h00", title: "Coup d'envoi de la finale" },
        { time: "18h00", title: "Remise du trophée" }
      ],
      reviews: [
        { name: "Serge A.", rating: 5, when: "Édition précédente", text: "Ambiance électrique, on a vibré jusqu'au dernier moment !" },
        { name: "Mariam T.", rating: 4, when: "Édition précédente", text: "Très bien organisé. Prévoyez d'arriver tôt pour trouver une bonne place." }
      ]
    },
    {
      id: "abidjan-music-festival",
      title: "Abidjan Music Festival", cat: "Festivals", tag: "FESTIVAL", tagClass: "pink-tag", popular: true,
      dateISO: inDays(30), time: "15h00", doors: "13h00",
      place: "Jardin Botanique", city: "Abidjan",
      image: IMG.festival,
      gallery: [IMG.festival, IMG.afrobeat],
      rating: 4.9, reviewsCount: 2300, ratingDist: [88, 9, 2, 1, 0], interested: 860,
      description: [
        "Un après-midi et une soirée de musique en plein air avec les artistes les plus en vue de la scène africaine.",
        "Scène principale, food court, espace enfants et animations : le rendez-vous incontournable de la saison."
      ],
      features: ["Plein air", "Plusieurs scènes", "Food court", "Espace enfants", "Sécurité assurée"],
      audience: "Tout public. Les enfants de moins de 12 ans doivent être accompagnés.",
      tickets: [
        { id: "journee", name: "Pass Journée", price: 10000, desc: "Accès à toutes les scènes", color: "#179be8" },
        { id: "vip",     name: "Pass VIP",     price: 25000, desc: "Zone VIP + bar dédié", color: "#f59e0b" },
        { id: "famille", name: "Pass Famille", price: 30000, desc: "4 entrées (2 adultes + 2 enfants)", color: "#ec4899", badge: "Bon plan" }
      ],
      organizer: { name: "Afro Nights Production", initials: "AN", verified: true, eventsCount: 18, about: "Production de festivals et de soirées musicales en Côte d'Ivoire." },
      program: [
        { time: "13h00", title: "Ouverture des portes" },
        { time: "15h00", title: "Scène découverte", desc: "Talents émergents" },
        { time: "17h30", title: "Têtes d'affiche" },
        { time: "20h00", title: "Grand final" },
        { time: "23h00", title: "Fin du festival" }
      ],
      reviews: [
        { name: "Fatou D.", rating: 5, when: "Édition précédente", text: "Un vrai moment de bonheur en famille. Programmation variée et bien organisée." },
        { name: "Kouamé S.", rating: 5, when: "Édition précédente", text: "Le site est superbe et l'ambiance excellente." }
      ]
    },
    {
      id: "leadership-innovation",
      title: "Leadership & Innovation", cat: "Conférences", tag: "CONFÉRENCE", tagClass: "blue-tag",
      dateISO: inDays(14), time: "09h00", doors: "08h00",
      place: "Sofitel Hôtel Ivoire", city: "Cocody, Abidjan",
      image: IMG.conference,
      rating: 4.7, reviewsCount: 423, ratingDist: [74, 19, 5, 1, 1], interested: 96,
      description: [
        "Une journée pour rencontrer des dirigeants, entrepreneurs et innovateurs qui transforment l'Afrique.",
        "Conférences, tables rondes et ateliers pratiques pour développer votre leadership et votre réseau."
      ],
      features: ["Conférenciers internationaux", "Networking", "Ateliers pratiques", "Déjeuner inclus", "Attestation de participation"],
      audience: "Professionnels, entrepreneurs et étudiants.",
      tickets: [
        { id: "etudiant",    name: "Étudiant",    price: 10000, desc: "Sur présentation d'une carte d'étudiant", color: "#179be8" },
        { id: "participant", name: "Participant", price: 25000, desc: "Conférences et ateliers", color: "#f59e0b" },
        { id: "premium",     name: "Networking",  price: 40000, desc: "Accès complet + déjeuner networking", color: "#ec4899", badge: "Le plus complet" }
      ],
      organizer: { name: "Leadership Forum CI", initials: "LF", verified: true, eventsCount: 12, about: "Forums et conférences dédiés au leadership et à l'entrepreneuriat." },
      program: [
        { time: "08h00", title: "Accueil et café" },
        { time: "09h00", title: "Ouverture officielle" },
        { time: "10h00", title: "Conférence principale" },
        { time: "11h30", title: "Table ronde" },
        { time: "12h30", title: "Déjeuner networking" },
        { time: "14h00", title: "Ateliers pratiques" },
        { time: "16h30", title: "Clôture" }
      ],
      reviews: [
        { name: "Grâce N.", rating: 5, when: "Édition précédente", text: "Des intervenants de qualité et des rencontres très utiles pour mon activité." },
        { name: "Ibrahim C.", rating: 4, when: "Édition précédente", text: "Bon contenu, ateliers intéressants. Le déjeuner networking vaut vraiment le coup." }
      ]
    },
    {
      id: "le-malade-imaginaire",
      title: "Le Malade imaginaire", cat: "Théâtre", tag: "THÉÂTRE", tagClass: "purple-tag",
      dateISO: inDays(6), time: "19h00", doors: "18h00",
      place: "Théâtre National", city: "Abidjan",
      image: IMG.theatre,
      rating: 4.5, reviewsCount: 215, ratingDist: [62, 27, 8, 2, 1], interested: 74,
      description: [
        "La célèbre comédie de Molière, portée sur scène par une troupe abidjanaise. Argan, persuadé d'être malade, rêve de marier sa fille à un médecin.",
        "Une mise en scène pleine d'humour et d'énergie, à partager en famille ou entre amis."
      ],
      features: ["Comédie", "Durée : 2h15", "Tout public", "Bar sur place"],
      audience: "Tout public. À partir de 10 ans.",
      tickets: [
        { id: "balcon",    name: "Balcon",    price: 8000,  desc: "Places au balcon", color: "#179be8" },
        { id: "orchestre", name: "Orchestre", price: 12000, desc: "Meilleure visibilité", color: "#f59e0b" },
        { id: "loge",      name: "Loge",      price: 20000, desc: "Place en loge privée", color: "#ec4899", badge: "Confort premium", remaining: 6 }
      ],
      organizer: { name: "Théâtre & Cie", initials: "TC", verified: false, eventsCount: 9, about: "Troupe de théâtre proposant des classiques et des créations." },
      program: [
        { time: "18h00", title: "Ouverture des portes" },
        { time: "19h00", title: "Début du spectacle" },
        { time: "20h15", title: "Entracte", desc: "15 minutes" },
        { time: "21h15", title: "Fin et saluts des artistes" }
      ],
      reviews: [
        { name: "Awa L.", rating: 5, when: "Édition précédente", text: "On a beaucoup ri ! Les comédiens sont formidables." },
        { name: "Jean-Marc O.", rating: 4, when: "Édition précédente", text: "Très belle soirée, décors soignés." }
      ]
    },
    {
      id: "masterclass-creation-digitale",
      title: "Masterclass Création Digitale", cat: "Formation", tag: "FORMATION", tagClass: "blue-tag",
      dateISO: inDays(17), time: "10h00", doors: "09h30",
      place: "Abidjan Cocody", city: "Abidjan",
      image: IMG.formation,
      rating: 4.6, reviewsCount: 312, ratingDist: [70, 22, 5, 2, 1], interested: 58,
      description: [
        "Une journée de formation intensive pour apprendre à créer des contenus digitaux : design, vidéo et réseaux sociaux.",
        "Des ateliers pratiques animés par des professionnels du secteur. Repartez avec des projets concrets."
      ],
      features: ["Ateliers pratiques", "Support de cours", "Attestation", "Places limitées"],
      audience: "Débutants et créateurs de contenu. Ordinateur portable recommandé.",
      tickets: [
        { id: "standard", name: "Standard",     price: 12000, desc: "Accès à la masterclass", color: "#179be8", remaining: 20 },
        { id: "certifie", name: "Pack certifié", price: 20000, desc: "Masterclass + supports + attestation", color: "#f59e0b", badge: "Recommandé" }
      ],
      organizer: { name: "DigiSkills Academy", initials: "DA", verified: true, eventsCount: 31, about: "Formations pratiques aux métiers du digital." },
      program: [
        { time: "09h30", title: "Accueil des participants" },
        { time: "10h00", title: "Introduction" },
        { time: "11h30", title: "Atelier design" },
        { time: "13h00", title: "Pause déjeuner" },
        { time: "14h00", title: "Atelier création vidéo" },
        { time: "16h00", title: "Remise des attestations" }
      ],
      reviews: [
        { name: "Nadège P.", rating: 5, when: "Édition précédente", text: "Très concret : j'ai appris plus en une journée qu'en plusieurs semaines seule." },
        { name: "Cédric M.", rating: 4, when: "Édition précédente", text: "Formateurs disponibles et supports clairs." }
      ]
    },
    {
      id: "soiree-afrobeat",
      title: "Soirée Afrobeat", cat: "Concerts", tag: "CONCERT", tagClass: "purple-tag",
      dateISO: inDays(11), time: "21h00", doors: "20h00",
      place: "Marcory", city: "Abidjan",
      image: IMG.afrobeat,
      gallery: [IMG.afrobeat, IMG.concert],
      rating: 4.4, reviewsCount: 167, ratingDist: [58, 28, 10, 3, 1], interested: 210,
      description: [
        "Une nuit 100 % afrobeat avec des DJ et des artistes live. Danse, ambiance et cocktails jusqu'au bout de la nuit."
      ],
      features: ["DJ sets", "Live", "Bar & cocktails", "Sécurité assurée"],
      audience: "Réservé aux 18 ans et plus. Pièce d'identité obligatoire.",
      tickets: [
        { id: "entree",  name: "Entrée simple",         price: 7500,  desc: "Accès à la soirée", color: "#179be8" },
        { id: "conso",   name: "Entrée + consommation", price: 10000, desc: "Accès + une boisson offerte", color: "#f59e0b" },
        { id: "carre",   name: "Carré VIP (4 pers.)",   price: 80000, desc: "Table privée + bouteille + service dédié", color: "#ec4899", badge: "Meilleure expérience", remaining: 5, max: 3 }
      ],
      organizer: { name: "Afro Nights Production", initials: "AN", verified: true, eventsCount: 18, about: "Production de festivals et de soirées musicales en Côte d'Ivoire." },
      program: [
        { time: "20h00", title: "Ouverture des portes" },
        { time: "21h00", title: "DJ set d'ouverture" },
        { time: "23h00", title: "Performances live" },
        { time: "01h00", title: "DJ set final" },
        { time: "03h00", title: "Fin de la soirée" }
      ],
      reviews: [
        { name: "Sarah B.", rating: 5, when: "Édition précédente", text: "Playlist parfaite, on n'a pas arrêté de danser." },
        { name: "Landry K.", rating: 4, when: "Édition précédente", text: "Super soirée, un peu d'attente au bar mais l'ambiance était au rendez-vous." }
      ]
    }
  ];

  /* ---------- Outils partagés ---------- */
  const MONTHS_SHORT = ["Janv.", "Févr.", "Mars", "Avr.", "Mai", "Juin", "Juil.", "Août", "Sept.", "Oct.", "Nov.", "Déc."];
  const MONTHS_LONG  = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
  const DAYS_LONG    = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
  const TAGS = {
    "Concerts":    ["CONCERT", "purple-tag"],
    "Sport":       ["SPORT", "green-tag"],
    "Théâtre":     ["THÉÂTRE", "purple-tag"],
    "Conférences": ["CONFÉRENCE", "blue-tag"],
    "Festivals":   ["FESTIVAL", "pink-tag"],
    "Formation":   ["FORMATION", "blue-tag"],
    "Autres":      ["AUTRES", "blue-tag"]
  };
  const pad = n => String(n).padStart(2, "0");
  const fcfa = n => n === 0 ? "Gratuit" : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " FCFA";
  const compact = n => n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, "") + "k" : String(n);
  const slug = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

  function startDate(e) {                               // date + heure de début (heure locale)
    const [y, m, d] = e.dateISO.split("-").map(Number);
    const t = /(\d{1,2})h(\d{2})?/.exec(e.time || "") || [];
    return new Date(y, m - 1, d, +t[1] || 0, +t[2] || 0);
  }
  const longDate  = e => { const d = startDate(e); return `${DAYS_LONG[d.getDay()]} ${d.getDate()} ${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`; };
  const shortDate = e => { const d = startDate(e); return `${DAYS_LONG[d.getDay()]} ${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`; };
  const mapUrl = e => e.mapUrl || "https://www.google.com/maps/search/?api=1&query=" +
    encodeURIComponent([e.place, e.city].filter(Boolean).join(", "));

  /* Complète les champs manquants (utile pour les événements créés avec peu d'informations) */
  function normalize(raw) {
    const e = Object.assign({}, raw);
    const [tag, tagClass] = TAGS[e.cat] || TAGS["Autres"];
    e.id = e.id || slug(e.title);
    e.tag = e.tag || tag;
    e.tagClass = e.tagClass || tagClass;
    const d = startDate(e);
    e.date = e.date || `${pad(d.getDate())} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
    e.tickets = (e.tickets && e.tickets.length) ? e.tickets : [{ id: "standard", name: "Standard", price: 0, desc: "Accès à l'événement", color: "#179be8" }];
    e.price = e.price || fcfa(Math.min.apply(null, e.tickets.map(t => t.price)));   // « à partir de » = billet le moins cher
    e.description = Array.isArray(e.description) ? e.description : (e.description ? [e.description] : []);
    e.features = e.features || [];
    e.program = e.program || [];
    e.reviews = e.reviews || [];
    e.rating = e.rating || 0;
    e.reviewsCount = e.reviewsCount || 0;
    e.interested = e.interested || 0;
    e.policies = e.policies || [
      "Le billet électronique vous est envoyé par e-mail après le paiement.",
      "Présentez le QR code à l'entrée, sur votre téléphone ou imprimé.",
      "Les billets ne sont ni échangeables ni remboursables, sauf en cas d'annulation de l'événement.",
      "Limite de 10 billets par type et par commande."
    ];
    return e;
  }

  let created = [];
  try { created = JSON.parse(localStorage.getItem("kiffevent:createdEvents") || "[]"); } catch (_) {}
  // Seuls les événements publiés ET validés par l'administration sont visibles côté client
  // (un événement sans champ « status » — ancien format — reste visible).
  const visible = e => !e.status || (e.status === "PUBLISHED" && e.reviewStatus === "APPROVED");
  const events = BASE.concat(Array.isArray(created) ? created.filter(visible) : []).map(normalize);

  window.KIFF = {
    events,
    byId: id => events.find(e => e.id === id),
    fcfa, compact, startDate, longDate, shortDate, mapUrl
  };
})();
