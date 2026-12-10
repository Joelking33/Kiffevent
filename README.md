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

Données de démonstration en `localStorage` (voir `shared/data-contract.md` et `docs/API.md`). La caméra du scanner exige HTTPS ou localhost.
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
