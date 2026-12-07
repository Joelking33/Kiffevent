# Espace Client

Espace autonome (même modèle que `admin/`, `staff/`) : HTML dans ce dossier, un CSS par page dans `css/`, un JS par page dans `js/`.

| Page | CSS | JS |
|---|---|---|
| `evenements.html` (liste + filtres) | `client-evenements.css` | `client-evenements.js` |
| `evenement.html` (détail) | `client-evenement.css` | `client-evenement.js` |
| `commande.html` (achat) | `client-commande.css` | `client-commande.js` |
| `connexion.html` | `client-connexion.css` | — |

- `css/base-client.css` : socle commun (copie de la feuille de la page d'accueil).
- `js/client-data.js` : données des événements (détail + commande) ; `js/client-common.js` : en-tête, menu, choix du profil.
- `images/` : visuels de la page liste.
- La **page d'accueil** est à la racine du dépôt (`../index.html`, `../styles.css`, `../script.js`, `../img/`).
- Logo partagé : `../assets/logos/`.

Source de données unique : `js/client-data.js` (`window.KIFF.events`) alimente la liste, la fiche et la commande, avec le même identifiant (`evenement.html?id=...`, `commande.html?id=...`). Les événements créés par un organisateur (`localStorage["kiffevent:createdEvents"]`) apparaissent partout automatiquement.
