# KiffEvent — front

Billetterie événementielle (HTML/CSS/JS sans framework). Chaque espace est isolé dans son dossier (`css/`, `js/`).

| Espace | Dossier | Connexion |
|---|---|---|
| Accueil | racine (`index.html`) | — |
| Client | `client/` | `client/connexion.html` |
| Organisateur | `organisateur/` | `organisateur/connexion.html` (création de compte libre) |
| Staff | `staff/` | accès par **lien d'événement** (commun à l'équipe) + **identifiant personnel** remis par l'organisateur (`staff/acces.html?e=…`) |
| Admin | `admin/` | `admin/connexion.html` (le tout premier lancement crée l'administrateur) |

Circuit : l'organisateur crée un événement → l'admin le valide → il apparaît côté client → le client achète (billets + QR) → le staff affecté scanne → l'organisateur voit ventes et paiements → l'admin gère remboursements et versements.

## Deux modes de fonctionnement

- **Mode API (réel)** : le front parle au backend (`backend/`, PostgreSQL). Comptes, événements, billets, QR, scan, finances : tout est vérifié par le serveur. C'est le mode par défaut sur `localhost` (API attendue sur `http://localhost:4000`) et en production (URL fixée par `node scripts/set-api-url.mjs https://api.votredomaine.ci`).
- **Mode démo** : ancien fonctionnement 100 % navigateur (`localStorage`), utilisé par les tests front et les maquettes. Pour le forcer : `localStorage.setItem("kiffevent:apiBase", "demo")` dans la console du navigateur ; pour le quitter : `localStorage.removeItem("kiffevent:apiBase")`.

**Démarrer tout en local** : voir `backend/README.md` (base PostgreSQL + `npm run dev`), puis `python3 -m http.server 5500` à la racine et ouvrir http://localhost:5500/ (ajoutez `http://localhost:5500` à `ALLOWED_ORIGINS` dans `backend/.env`). Chaque espace charge `js/config.js` et `js/api.js` : ces deux fichiers sont des **copies** de `shared/config.src.js` et `shared/api.src.js` — modifiez la source puis lancez `node scripts/sync-api.mjs` (la CI vérifie la synchro).

Déploiement, sécurité, e-mail : `docs/DEPLOIEMENT.md`, `docs/SECURITE.md`, `backend/README.md`.

Données de démonstration (mode démo) en `localStorage` (voir `shared/data-contract.md` et `docs/API.md`). La caméra du scanner exige HTTPS ou localhost.
Lancer en local : `python3 -m http.server 8781` à la racine, puis http://localhost:8781/ . Tests : `tests/e2e.js`.

Limites connues du mode démo : paiement simulé, mot de passe oublié affiché à l'écran, mots de passe hachés dans le navigateur, textes légaux génériques à faire valider, sécurité réelle = backend.

## Tester rapidement
1. `python3 -m http.server 8781` à la racine du dépôt, puis ouvrir http://localhost:8781/tests/donnees-test.html
2. Cliquer « Créer les comptes et l'événement de test » (identifiants affichés sur la page). « Tout effacer » remet le navigateur à zéro.
3. Parcours conseillé : client (achat avec le code `TEST10`) → Mes billets (QR) → Staff (scanner) → Organisateur (ventes) → Admin (remboursements, versements).
Pour tester le scanner avec un autre appareil, il faut HTTPS (la caméra est refusée en HTTP hors localhost).

## Billets personnalisables
Organisateur → Événements & billetterie → « Personnaliser les billets » : couleur, motif, étiquette, prix affiché, image de fond ; un design pour tous les types ou un par type (Standard, VIP…). Sans réglage, le design KiffEvent par défaut s'applique. Le design est figé à l'achat (« Appliquer aux billets déjà vendus » pour le changer). Le rendu est dans `window.TicketDesign` (`client/js/client-ui.js` et `organisateur/js/script.js`, même code) ; le billet s'adapte au mobile (version verticale) et s'imprime / s'enregistre en PDF. Avec une photo : choix **sans couleur** (photo seule), voile sombre ou teinte ; le talon QR reprend la photo, ou une couleur, ou une autre photo. Tests : `node tests/billets-design.js`, `node tests/billets-photo.js`.

## Logos de paiement
La page de paiement client affiche les logos fournis dans `assets/payments/` (svg, png ou jpg ; voir le README du dossier). Sans fichier, une pastille de secours s'affiche. Le billet se télécharge en PNG complet (carte entière, QR inclus) depuis « Mes billets ».

## Connexion Google (client)
Renseigner `googleClientId` dans `client/js/client-config.js` (identifiant OAuth « Application Web » créé sur console.cloud.google.com ; origines JavaScript autorisées = adresse du site, ex. `http://localhost:8781`). Sans identifiant, le bouton affiche un message d'explication. Le jeton Google n'est que décodé dans le front : le backend devra le vérifier (`docs/API.md`).

## Page d'accueil (design « Le billet en vedette »)

- Fichiers : `index.html`, `styles.css`, `script.js` (un seul de chaque). Données : `client/js/client-data.js`.
- Animations : GSAP + ScrollTrigger, copiés en local dans `assets/vendor/` (aucun CDN, fonctionne hors ligne). Pas d'animation de progression. Désactivées si l'utilisateur demande « réduire les animations » ; la page reste lisible sans GSAP.
- Mobile : l'en-tête n'a que le logo et le bouton menu ; « Connexion » et « S'inscrire » sont dans le menu hamburger.
- Avis : tableau `REVIEWS` de `script.js`, défilement automatique (GSAP, pause au survol). Les 5 avis actuels sont des DONNÉES DE TEST à remplacer par de vrais avis avant la mise en ligne ; photos dans `assets/avis/`.
- Les billets de l'accueil sont des gabarits fixes (même rendu que le billet du site), pas le module TicketDesign.
- Filtres : catégories (re-clic = retirer), puces Tout / Ce week-end / Gratuit / Ce mois-ci, villes (re-clic = retirer).
- Villes : affiches `assets/cities/<ville>.svg` (créées pour KiffEvent). Remplaçables par des photos : changer l'extension dans `script.js` (`CITIES`).
- Section organisateurs : l'éditeur de billet est interactif (couleur, motif, photo, par type de billet) et le lien staff se copie.

## Finances, retraits et sécurité (v. maquette)

- Commission de 10 % sur chaque billet (réglable par l'admin). Les règles sont dans `shared/finance-rules.js` (organisateur et admin).
- L'organisateur voit son solde disponible / bloqué / en cours / versé et clique sur **Effectuer un retrait**. L'argent d'un événement reste bloqué jusqu'à la fin de l'événement. L'admin valide les demandes (page Finances) et marque le versement.
- Un événement publié modifié ne peut plus être modifié pendant 7 jours.
- Sécurité : en-tête CSP (balise meta) sur toutes les pages, échappement des données affichées, aucun secret dans le code. Tout ce qui est vérifié dans le navigateur doit être refait côté serveur (voir `docs/API.md`, « Retraits »).
