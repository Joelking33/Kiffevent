# Espace Client

Espace autonome (même modèle que `admin/`, `staff/`) : HTML dans ce dossier, un CSS par page dans `css/`, un JS par page dans `js/`.

| Page | CSS | JS |
|---|---|---|
| `evenements.html` (liste, filtres, favoris) | `client-evenements.css` | `client-evenements.js` |
| `evenement.html` (détail) | `client-evenement.css` | `client-evenement.js` |
| `commande.html` (achat, QR réels) | `client-commande.css` | `client-commande.js` |
| `connexion.html`, `inscription.html`, `mot-de-passe-oublie.html` | `client-auth.css` | `client-connexion.js`, `client-inscription.js`, `client-mot-de-passe-oublie.js` |
| `mes-billets.html` (QR, téléchargement PNG, statuts) | `client-mes-billets.css` | `client-mes-billets.js` |
| `profil.html`, `favoris.html` | `client-profil.css`, `client-favoris.css` | `client-profil.js`, `client-favoris.js` |
| `paiement-echoue.html`, `404.html` | `client-statut.css` | `client-paiement-echoue.js` |
| `cgu.html`, `confidentialite.html`, `remboursement.html`, `aide.html` | `client-legal.css` | `client-aide.js` |

## Couches communes
- `js/client-data.js` : source unique des événements (`window.KIFF.events`), dates relatives à aujourd'hui (démo).
- `js/client-api.js` : `window.ClientAPI` (toutes les fonctions renvoient une Promise). **C'est le seul fichier à remplacer par des `fetch()` quand le backend Node/Prisma existera.**
- `js/client-ui.js` : `window.ClientUI` (toasts, états chargement/vide/erreur, session, QR, dialogues).
- `js/vendor/qrcode-generator.js` : génération de QR (MIT).
- `css/base-client.css` : socle + composants partagés.

## Fonctions client (toutes via `ClientAPI`)
Comptes (inscription, connexion, mot de passe oublié, profil, suppression, export des données), favoris, achat avec codes promo (créés par l'organisateur) et frais calculés par l'API, billets avec QR réel, transfert à un autre compte, demande de remboursement (traitée par l'admin), fichier agenda `.ics`, information stockage local, états chargement/vide/erreur.

## Contrat billet (partagé avec Admin et Staff)
Clé `localStorage["kiffevent_admin_state_v2"]`. Billet : `{number:"KEV-AAAAMMJJ-####", eventTitle, participantName, ticketType, price, method, status:"VALID"|"USED"|"REFUNDED", date, time, iso, usedAt, usedBy, ownerEmail, eventId, orderNumber}`. Le QR contient le numéro du billet ; le scanner Staff le valide.

## Clés de stockage client
`kiffevent:accounts` (tous rôles, champ `role`), `:session`, `:resetCodes`, `:orders`, `:favs`, `:createdEvents` (écrit par l'organisateur), `:promoCodes`, `:refundRequests`, `:settings` (commission), `:supportMessages`, `:notice`. Sessions des autres espaces : `:session:admin|staff|organizer`.

## Mode démo (à remplacer par le backend)
- Paiement simulé (aucun opérateur branché).
- Code de réinitialisation du mot de passe affiché à l'écran (pas de serveur mail).
- Mots de passe hachés côté navigateur (démo uniquement).
- Textes légaux génériques : à faire valider par un juriste.
- Vente ouverte jusqu'au début de l'événement ; événement « terminé » 8 h après le début.

## Voir aussi
- `docs/API.md` : routes REST qui remplaceront chaque méthode, règles métier, sécurité serveur.
- `docs/schema.prisma` : schéma PostgreSQL proposé.
- `tests/e2e.js` : test de bout en bout (Playwright) — voir l'en-tête du fichier pour le lancer.
