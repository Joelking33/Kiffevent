/* Configuration publique du client (aucun secret ici).
   googleClientId : identifiant client OAuth « Application Web » créé sur https://console.cloud.google.com/apis/credentials
   (Origines JavaScript autorisées : l'adresse du site, ex. http://localhost:8781 en test).
   Vide = le bouton « Continuer avec Google » explique qu'il n'est pas encore configuré. */
/* Fusionné dans l'objet créé par config.js (ne pas l'écraser : MODE et API_BASE y sont définis).
   production : mettre true au déploiement pour ne jamais proposer la simulation de paiement. */
window.KIFF_CONFIG = Object.assign(window.KIFF_CONFIG || {}, { googleClientId: "", production: false });
