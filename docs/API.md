# KiffEvent — Contrat d'API (front → backend Node/Prisma)

Ce document décrit ce que le front **fait réellement aujourd'hui** (en `localStorage`) et la route REST qui doit le remplacer.
Chaque méthode de `ClientAPI` (`client/js/client-api.js`) et de `SpaceAuth` (`*/js/space-auth.js`) devient un appel `fetch()` ; les pages ne changent pas.
Schéma de base proposé : `docs/schema.prisma`. Valeurs internes en anglais/majuscules, affichage en français (cf. `shared/data-contract.md`).

## 0. Décisions déjà prises par le front
- **Un compte = un seul rôle** (`CLIENT | ORGANIZER | STAFF | ADMIN`), e-mail unique sur toute la plateforme.
- **Le serveur est la seule autorité** pour : prix, stock, frais, promo, statut des billets, validation du scan. Le front actuel recalcule ces valeurs dans `createOrder` pour que le branchement ne change rien.
- Événement visible côté client ⇔ `status = PUBLISHED` **et** `reviewStatus = APPROVED` (validation admin).
- Vente ouverte tant que `now < startsAt` ; événement « terminé » 8 h après le début.
- Frais de service = 5 % du sous-total arrondi à 500 FCFA ; frais de paiement par moyen (carte 300, PayPal 500, mobile money 0). Commission plateforme = 10 % par défaut, réglable par l'admin (0–30 %).
- Un billet = un QR contenant uniquement `ticketNumber` (`KEV-AAAAMMJJ-####`). **À durcir côté backend** : QR signé (HMAC/JWT court) + rotation lors d'un transfert.
- Paiement actuellement **simulé** : le backend crée la commande `PENDING`, appelle l'agrégateur (Wave / Orange / MTN / Moov / carte), puis passe `CONFIRMED` sur webhook signé.

## 1. Authentification
Sessions : cookie `HttpOnly; Secure; SameSite=Lax` (ou JWT court + refresh). Mots de passe : argon2id. Limiter les tentatives (5/15 min/IP+e-mail). Les 3 espaces partagent la même API, le rôle est vérifié par route.

| Front (méthode) | Route | Corps → Réponse | Erreurs (`code`) |
|---|---|---|---|
| `register` (client) | `POST /auth/register` | `{name,email,phone,password}` → `{user}` + session | `INVALID_*`, `WEAK_PASSWORD`, `EMAIL_TAKEN` |
| `login` (3 espaces) | `POST /auth/login` `{role}` | `{email,password}` → `{user}` | `BAD_CREDENTIALS`, `SUSPENDED` |
| `loginWithGoogle` | `POST /auth/google` | `{credential}` (jeton d'identité Google) → `{user}` + session. **Le serveur vérifie la signature (clés publiques Google), `aud` = ton client ID, `iss`, `exp`, `email_verified`.** Crée le compte CLIENT s'il n'existe pas (`provider=google`, sans mot de passe) ; refuse si l'e-mail appartient à un autre rôle. | `BAD_TOKEN`, `SUSPENDED` |
| `logout` | `POST /auth/logout` | — | |
| `currentUser` | `GET /me` | → `{id,name,email,phone,role,organizerId?,company?,assignedEventIds?}` | `AUTH` |
| `updateProfile` | `PATCH /me` | `{name,phone}` | |
| `changePassword` | `POST /me/password` | `{current,next}` | `BAD_CREDENTIALS`, `WEAK_PASSWORD` |
| `requestPasswordReset` | `POST /auth/forgot` | `{email}` → toujours `200` (e-mail avec lien/code 6 chiffres, 15 min). **Plus de code affiché à l'écran.** | |
| `resetPassword` | `POST /auth/reset` | `{email,code,password}` | `BAD_CODE`, `WEAK_PASSWORD` |
| `setupFirstAdmin` | `POST /admin/bootstrap` | refusée dès qu'un ADMIN existe (ou via variable d'environnement / seed) | `FORBIDDEN` |
| `registerOrganizer` | `POST /auth/register-organizer` | `{company,name,email,phone,password}` | |
| `deleteAccount` | `DELETE /me` | `{password}` | `HAS_TICKETS` |
| `exportMyData` | `GET /me/export` | JSON (RGPD / loi ivoirienne 2013-450) | |

Le téléphone est **facultatif** à l'inscription (demandé à l'achat). Un compte Google sans mot de passe peut en définir un via « mot de passe oublié ». Facebook/Apple : non intégrés (comptes développeur et backend requis).

Validation commune : e-mail RFC simple, téléphone ivoirien **10 chiffres** (`+225`/`00225` toléré, stocké sans préfixe), nom ≥ 3 caractères avec un espace, mot de passe ≥ 8 caractères avec une lettre et un chiffre.

## 2. Événements
| Front | Route | Notes |
|---|---|---|
| `getEvents` | `GET /events?cat=&q=&sort=&page=` | publics : `PUBLISHED`+`APPROVED`. Pagination serveur (la liste front est client-side). |
| `getEvent(id)` | `GET /events/:id` | ajoute `ended`, `saleOpen`, stock restant **par type** |
| (organisateur) | `GET /organizer/events` | ses événements, tous statuts, avec `sold`, `used`, `revenue` |
| création / modif. | `POST /organizer/events`, `PATCH /organizer/events/:id` | voir règles ci-dessous |
| soumettre / dépublier | `POST /organizer/events/:id/submit`, `/unpublish` | `DRAFT → PUBLISHED+PENDING` |
| annuler | `POST /organizer/events/:id/cancel` | transaction : billets `REFUNDED`, paiements `REFUNDED`, remboursements déclenchés côté agrégateur |
| supprimer | `DELETE /organizer/events/:id` | seulement sans billet vendu et non publié |
| modération | `POST /admin/events/:id/approve` · `/reject {reason}` · `/suspend` · `/resume` | `reviewStatus`, `rejectReason`, `reviewedAt`, `reviewedBy` |

Règles organisateur : date/heure future ; ≥ 1 catégorie ; noms de catégories uniques ; prix entier ≥ 0 ; places ≥ 1 ; **places ≥ billets déjà vendus** pour ce type ; une catégorie vendue ne peut pas être supprimée ; un événement avec ventes ne repasse pas en brouillon ; image JPEG/PNG/WebP (≤ 900 px côté front → stockage objet S3/Cloudinary côté serveur, plus de data-URL).

Forme d'un événement (front actuel) :
`{id, title, cat, type, description[], dateISO, time:"20h00", place, city, image, contactEmail, contactPhone, tickets:[{id,name,price,desc,color,remaining}], organizer:{name,initials,verified,eventsCount,about}, status, reviewStatus:"NONE|PENDING|APPROVED|REJECTED", rejectReason, reviewedAt, reviewedBy, organizerId, createdAt, updatedAt}`.
Écarts avec `shared/data-contract.md` à arbitrer : `cat` ↔ `category`, `place/city` ↔ `location`, `dateISO+time` ↔ `startAt`, `tickets[].remaining` = **capacité totale** du type (nom trompeur → `places`), `reviewStatus` à ajouter au contrat.

## 3. Commandes, billets, paiements
| Front | Route | Détail |
|---|---|---|
| `validatePromo` | `POST /events/:id/promo/validate` `{code}` → `{code,pct}` | `BAD_PROMO` (invalide, expiré, épuisé) |
| `createOrder` | `POST /orders` `{eventId,items:[{id,qty}],buyer,method,promoCode}` | **Le serveur recalcule tout** (prix, frais, promo). Transaction DB : verrou stock par type → billets → paiement. Erreurs : `AUTH`, `NOT_FOUND`, `EVENT_ENDED`, `EMPTY`, `INVALID_TICKET`, `LIMIT` (>10/type), `SOLD_OUT`, `INVALID_NAME/EMAIL/PHONE`, `BAD_PROMO`. Réponse : commande + billets. Idempotence : en-tête `Idempotency-Key`. |
| `getMyTickets` | `GET /me/tickets` | + `event` |
| (confirmation) | `GET /orders/:orderNumber` | |
| `transferTicket` | `POST /tickets/:number/transfer` `{toEmail}` | destinataire = compte CLIENT existant ; billet `VALID`, vente encore ouverte, pas de remboursement en cours ; **régénérer le QR** |
| `requestRefund` | `POST /tickets/:number/refund-requests` `{reason ≥10 car.}` | `NOT_REFUNDABLE`, `DUPLICATE` |
| `getMyRefunds` | `GET /me/refund-requests` | |
| admin | `GET /admin/refund-requests`, `POST …/:id/approve`, `/reject {note}` | approve : billet+paiement `REFUNDED` + remboursement agrégateur |
| favoris | `GET/PUT/DELETE /me/favorites/:eventId` | |

Numéro de billet : `KEV-AAAAMMJJ-####` (séquence **par jour, en base**, jamais `count+1` côté client). Numéro de commande : `KE` + date + 4 chiffres aléatoires (unique).
Billet : `{number,eventId,eventTitle,participantName,ticketType,price,method,status:"VALID|USED|REFUNDED",ownerEmail,orderNumber,usedAt,usedBy,iso}`.
Transaction : `{ref,ticketNumber,amount,method,status:"Réussi|Remboursé"}` → en base `SUCCESS|REFUNDED|FAILED|PENDING` (affichage traduit).

## 4. Staff (contrôle d'accès)
| Front | Route | Détail |
|---|---|---|
| `validateScannedTicket` | `POST /staff/scan` `{code,eventId?}` | résultats : `VALID` (marque `USED`, `usedAt`, `usedBy`), `ALREADY_USED`, `NOT_FOUND`, `REFUNDED`, `WRONG_EVENT` (billet d'un événement non affecté au staff). **Opération atomique** (UPDATE conditionnel) pour éviter la double validation sur deux portes. Journal + compteurs `validated/rejected/remaining/total`. |
| compte désactivé / affectations | vérifiés à chaque scan (`SpaceAuth.refresh`) | le backend les lit en base |
| hors connexion (à faire) | file locale + synchronisation | non fait côté front |

## 5. Organisateur
| Route | Détail |
|---|---|
| `GET /organizer/dashboard` | événements, places dispo, billets vendus, revenus, événements à venir, ventes récentes, courbe 7/30/90 j |
| `GET /organizer/payments` + `/export.csv` | transactions de ses événements ; **CSV : neutraliser `= + - @` en début de cellule** (déjà fait côté front) |
| `GET/POST/PATCH /organizer/staff` | création `{name,phone?,assignedEventIds,staffRole}` (ni e-mail ni mot de passe) ; `PATCH` : `status ACTIVE/DISABLED`, affectations |
| `GET /organizer/events/:id/staff-link` · `POST …/staff-link/renew` | lien de scan **par événement** (`…/staff/acces.html?e=TOKEN`), partageable à toute l'équipe ; jeton aléatoire 128 bits. Le renouveler invalide l'ancien lien pour les nouvelles connexions. Le lien seul ne donne aucun accès. |
| `POST /organizer/staff/:id/code` | génère l'**identifiant personnel** du membre (8 caractères, ex. `K7MQ-2XPA`), renvoyé **une seule fois**, stocké haché (Argon2/bcrypt). Un nouveau code incrémente `sessionVersion` : tous les appareils du membre sont déconnectés. |
| `GET /staff/link/:token` | infos publiques de l'événement du lien (titre, date, lieu) ou 404. |
| `POST /staff/access` `{token, code}` | vérifie lien actif + identifiant + compte actif + **membre affecté à l'événement du lien** ; ouvre une session longue durée (cookie httpOnly). Erreurs : `BAD_LINK`, `BAD_CODE`, `NOT_ASSIGNED`, `SUSPENDED`, `LOCKED`. **Limitation de débit serveur obligatoire** (5 essais puis blocage 60 s par lien et par IP) ; comme l'identifiant n'est pas lié à un e-mail, la recherche se fait parmi les membres de l'organisateur du lien. Chaque requête staff recontrôle `sessionVersion` et l'état du compte. |
| `POST /auth/google` | `{credential}` (jeton d'identité Google) → `{user}` + session. **Le serveur vérifie la signature (clés publiques Google), `aud` = ton client ID, `iss`, `exp`, `email_verified`.** Crée le compte CLIENT s'il n'existe pas (`provider=google`, sans mot de passe) ; refuse si l'e-mail appartient à un autre rôle. | `BAD_TOKEN`, `SUSPENDED` |
| `logout` | `POST /auth/logout` | — | |
| `currentUser` | `GET /me` | → `{id,name,email,phone,role,organizerId?,company?,assignedEventIds?}` | `AUTH` |
| `updateProfile` | `PATCH /me` | `{name,phone}` | |
| `changePassword` | `POST /me/password` | `{current,next}` | `BAD_CREDENTIALS`, `WEAK_PASSWORD` |
| `requestPasswordReset` | `POST /auth/forgot` | `{email}` → toujours `200` (e-mail avec lien/code 6 chiffres, 15 min). **Plus de code affiché à l'écran.** | |
| `resetPassword` | `POST /auth/reset` | `{email,code,password}` | `BAD_CODE`, `WEAK_PASSWORD` |
| `setupFirstAdmin` | `POST /admin/bootstrap` | refusée dès qu'un ADMIN existe (ou via variable d'environnement / seed) | `FORBIDDEN` |
| `registerOrganizer` | `POST /auth/register-organizer` | `{company,name,email,phone,password}` | |
| `deleteAccount` | `DELETE /me` | `{password}` | `HAS_TICKETS` |
| `exportMyData` | `GET /me/export` | JSON (RGPD / loi ivoirienne 2013-450) | |

Le téléphone est **facultatif** à l'inscription (demandé à l'achat). Un compte Google sans mot de passe peut en définir un via « mot de passe oublié ». Facebook/Apple : non intégrés (comptes développeur et backend requis).

Validation commune : e-mail RFC simple, téléphone ivoirien **10 chiffres** (`+225`/`00225` toléré, stocké sans préfixe), nom ≥ 3 caractères avec un espace, mot de passe ≥ 8 caractères avec une lettre et un chiffre.

## 2. Événements
| Front | Route | Notes |
|---|---|---|
| `getEvents` | `GET /events?cat=&q=&sort=&page=` | publics : `PUBLISHED`+`APPROVED`. Pagination serveur (la liste front est client-side). |
| `getEvent(id)` | `GET /events/:id` | ajoute `ended`, `saleOpen`, stock restant **par type** |
| (organisateur) | `GET /organizer/events` | ses événements, tous statuts, avec `sold`, `used`, `revenue` |
| création / modif. | `POST /organizer/events`, `PATCH /organizer/events/:id` | voir règles ci-dessous |
| soumettre / dépublier | `POST /organizer/events/:id/submit`, `/unpublish` | `DRAFT → PUBLISHED+PENDING` |
| annuler | `POST /organizer/events/:id/cancel` | transaction : billets `REFUNDED`, paiements `REFUNDED`, remboursements déclenchés côté agrégateur |
| supprimer | `DELETE /organizer/events/:id` | seulement sans billet vendu et non publié |
| modération | `POST /admin/events/:id/approve` · `/reject {reason}` · `/suspend` · `/resume` | `reviewStatus`, `rejectReason`, `reviewedAt`, `reviewedBy` |

Règles organisateur : date/heure future ; ≥ 1 catégorie ; noms de catégories uniques ; prix entier ≥ 0 ; places ≥ 1 ; **places ≥ billets déjà vendus** pour ce type ; une catégorie vendue ne peut pas être supprimée ; un événement avec ventes ne repasse pas en brouillon ; image JPEG/PNG/WebP (≤ 900 px côté front → stockage objet S3/Cloudinary côté serveur, plus de data-URL).

Forme d'un événement (front actuel) :
`{id, title, cat, type, description[], dateISO, time:"20h00", place, city, image, contactEmail, contactPhone, tickets:[{id,name,price,desc,color,remaining}], organizer:{name,initials,verified,eventsCount,about}, status, reviewStatus:"NONE|PENDING|APPROVED|REJECTED", rejectReason, reviewedAt, reviewedBy, organizerId, createdAt, updatedAt}`.
Écarts avec `shared/data-contract.md` à arbitrer : `cat` ↔ `category`, `place/city` ↔ `location`, `dateISO+time` ↔ `startAt`, `tickets[].remaining` = **capacité totale** du type (nom trompeur → `places`), `reviewStatus` à ajouter au contrat.

## 3. Commandes, billets, paiements
| Front | Route | Détail |
|---|---|---|
| `validatePromo` | `POST /events/:id/promo/validate` `{code}` → `{code,pct}` | `BAD_PROMO` (invalide, expiré, épuisé) |
| `createOrder` | `POST /orders` `{eventId,items:[{id,qty}],buyer,method,promoCode}` | **Le serveur recalcule tout** (prix, frais, promo). Transaction DB : verrou stock par type → billets → paiement. Erreurs : `AUTH`, `NOT_FOUND`, `EVENT_ENDED`, `EMPTY`, `INVALID_TICKET`, `LIMIT` (>10/type), `SOLD_OUT`, `INVALID_NAME/EMAIL/PHONE`, `BAD_PROMO`. Réponse : commande + billets. Idempotence : en-tête `Idempotency-Key`. |
| `getMyTickets` | `GET /me/tickets` | + `event` |
| (confirmation) | `GET /orders/:orderNumber` | |
| `transferTicket` | `POST /tickets/:number/transfer` `{toEmail}` | destinataire = compte CLIENT existant ; billet `VALID`, vente encore ouverte, pas de remboursement en cours ; **régénérer le QR** |
| `requestRefund` | `POST /tickets/:number/refund-requests` `{reason ≥10 car.}` | `NOT_REFUNDABLE`, `DUPLICATE` |
| `getMyRefunds` | `GET /me/refund-requests` | |
| admin | `GET /admin/refund-requests`, `POST …/:id/approve`, `/reject {note}` | approve : billet+paiement `REFUNDED` + remboursement agrégateur |
| favoris | `GET/PUT/DELETE /me/favorites/:eventId` | |

Numéro de billet : `KEV-AAAAMMJJ-####` (séquence **par jour, en base**, jamais `count+1` côté client). Numéro de commande : `KE` + date + 4 chiffres aléatoires (unique).
Billet : `{number,eventId,eventTitle,participantName,ticketType,price,method,status:"VALID|USED|REFUNDED",ownerEmail,orderNumber,usedAt,usedBy,iso}`.
Transaction : `{ref,ticketNumber,amount,method,status:"Réussi|Remboursé"}` → en base `SUCCESS|REFUNDED|FAILED|PENDING` (affichage traduit).

## 4. Staff (contrôle d'accès)
| Front | Route | Détail |
|---|---|---|
| `validateScannedTicket` | `POST /staff/scan` `{code,eventId?}` | résultats : `VALID` (marque `USED`, `usedAt`, `usedBy`), `ALREADY_USED`, `NOT_FOUND`, `REFUNDED`, `WRONG_EVENT` (billet d'un événement non affecté au staff). **Opération atomique** (UPDATE conditionnel) pour éviter la double validation sur deux portes. Journal + compteurs `validated/rejected/remaining/total`. |
| compte désactivé / affectations | vérifiés à chaque scan (`SpaceAuth.refresh`) | le backend les lit en base |
| hors connexion (à faire) | file locale + synchronisation | non fait côté front |

## 5. Organisateur
| Route | Détail |
|---|---|
| `GET /organizer/dashboard` | événements, places dispo, billets vendus, revenus, événements à venir, ventes récentes, courbe 7/30/90 j |
| `GET /organizer/payments` + `/export.csv` | transactions de ses événements ; **CSV : neutraliser `= + - @` en début de cellule** (déjà fait côté front) |
| `GET/POST/PATCH /organizer/staff` | création `{name,phone?,assignedEventIds,staffRole}` (ni e-mail ni mot de passe) ; `PATCH` : `status ACTIVE/DISABLED`, affectations |
| `POST /organizer/staff/:id/invite` | génère un lien `…/staff/acces.html?t=TOKEN` : jeton aléatoire 256 bits stocké **haché**, valable 72 h, **usage unique**. Un nouvel appel invalide l'ancien lien et révoque l'appareil déjà activé (incrément de `sessionVersion`). |
| `POST /staff/redeem` `{token}` | échange le jeton contre une session longue durée liée à l'appareil (cookie httpOnly ou jeton d'appareil). Erreurs : `BAD_INVITE`, `USED_INVITE`, `EXPIRED_INVITE`, `SUSPENDED`. Chaque requête staff vérifie que `sessionVersion` correspond et que le compte est actif ; le scan reste limité aux événements affectés. |
| `POST /auth/google` `{credential}` | Connexion/inscription Google, **client et organisateur** : le serveur vérifie la signature, `aud`, `iss`, `exp` et `email_verified` du jeton ; crée le compte (rôle selon l'espace d'origine) ou ouvre la session ; refuse une adresse déjà liée à un autre rôle. |
| Inscription organisateur | `POST /auth/register-organizer` `{company,name,email,password,firstname?,phone?}` : le prénom et le téléphone sont facultatifs. |
| `GET/POST/DELETE /organizer/promo-codes` | `{code[A-Z0-9_-]{3,20}, pct 1–90, eventId, maxUses?, expiresAt?}` ; `uses` incrémenté à la commande |
| `GET /organizer/notifications` | ventes, validations/refus d'événement |

## 6. Admin
| Route | Détail |
|---|---|
| `GET /admin/dashboard`, `/admin/users`, `/admin/tickets`, `/admin/transactions` | + exports CSV |
| `PATCH /admin/users/:id` `{status}` | suspension/bannissement (bloque aussi la connexion Organisateur/Staff) |
| `GET/PUT /admin/settings` | `commissionRate` (0–0,3) |
| `GET /admin/payouts` | par organisateur : ventes, commission, solde **retirable** (événements terminés), solde **bloqué** (événements à venir), versé, en cours |
| `GET /admin/withdrawals`, `POST /admin/withdrawals/:id/pay`, `POST /admin/withdrawals/:id/reject` | demandes de retrait ; `pay` **enregistre** un versement (le virement réel est hors plateforme) |
| `GET /admin/activity-log` | `{user,action,details,device,status,iso}` — écrit par **tous** les rôles |

### Retraits et modification d'un événement (règles métier, à appliquer côté serveur)
- **Commission** : `commissionRate` (10 % par défaut) prélevée sur chaque billet payé ; l'organisateur reçoit le net. Calcul par événement : `net = ventes réussies − round(ventes × taux)`.
- **Retrait bloqué jusqu'à la fin de l'événement** : seul le net des événements **terminés** (début + 8 h) et ni annulés ni suspendus est retirable. Le reste est « bloqué ».
- `POST /organizer/withdrawals` `{amount, method, phone}` : montant entier ≥ 5 000 FCFA ≤ solde retirable (calculé **par le serveur**, jamais fourni par le client) ; `method` ∈ Wave / Orange Money / MTN MoMo / Moov Money ; numéro `0[157]XXXXXXXX` ; une seule demande `PENDING` à la fois ; transaction SQL avec verrou sur le solde (pas de double retrait) ; journal d'audit ; notification à l'admin.
- `GET /organizer/wallet` : `{available, blocked, pending, paid, events:[{id, gross, commission, net, state}]}` + `GET /organizer/withdrawals`.
- **Modification d'un événement publié** (`PATCH /organizer/events/:id`) : si `reviewStatus = APPROVED` et `lastModifiedAt` < 7 jours → `409 EDIT_LOCKED {until}`. `lastModifiedAt` n'est mis à jour que si un champ a réellement changé, et est écrit uniquement par le serveur. Un changement de date/lieu avec billets vendus doit notifier les acheteurs.
- Sécurité : le moyen de paiement du retrait ne doit pas être modifiable sans ré-authentification ; limiter le débit des demandes ; l'admin ne peut pas valider une demande supérieure au solde retirable recalculé au moment de la validation.

## 7. Support
`POST /support/messages` `{name,email,subject,message}` (page Aide) → file de tickets support + accusé par e-mail.

## 8. Sécurité à implémenter côté serveur (non réalisable en front)
1. Toute vérification de rôle/propriété (un client ne lit que ses billets ; un organisateur que ses événements ; un staff que ses événements affectés).
2. QR signé + anti-rejeu ; limitation de débit sur `/staff/scan`, `/auth/*`, `/orders`.
3. Échappement/validation de toutes les entrées (le front échappe l'affichage, mais ne protège pas l'API).
4. Webhooks de paiement signés + réconciliation ; aucun montant accepté depuis le client.
5. Journal d'audit immuable ; sauvegardes ; suppression de compte = anonymisation, conservation comptable des paiements (10 ans).
6. CORS restreint, CSP, HTTPS obligatoire (la caméra du scanner exige déjà HTTPS).

## 9. Correspondance `localStorage` → tables
| Clé | Table(s) |
|---|---|
| `kiffevent:accounts` | `User` (+ `OrganizerProfile`, `StaffAssignment`) |
| `kiffevent:session[:admin|:staff|:organizer]` | sessions serveur |
| `kiffevent_admin_state_v2` (`tickets`,`transactions`,`users`,`activityLog`,`payouts`,`scans`,`lastScans`) | `Ticket`, `Payment`, `User`, `ActivityLog`, `Payout`, compteurs calculés |
| `kiffevent:createdEvents` | `Event`, `TicketType` |
| `kiffevent:orders` | `Order`, `OrderItem` |
| `kiffevent:favs` | `Favorite` |
| `kiffevent:promoCodes` | `PromoCode` |
| `kiffevent:refundRequests` | `RefundRequest` |
| `kiffevent:resetCodes` | `PasswordReset` |
| `kiffevent:settings` | `Setting` |
| `kiffevent:supportMessages` | `SupportMessage` |
| `kiffevent:notice`, `kiffevent:checkout*` | restent côté navigateur |


## Design des billets (personnalisation)
Le billet affiché (Mes billets, PDF) est généré par le front à partir d'un **design** `{color, pattern, label, showPrice, image, imageTint, stubMode, stubImage}` (`imageTint` : `none` = photo seule sans couleur, `dark` = voile sombre, `color` = teinte ; `stubMode` : `photo` = talon QR sur la même photo, `color` = couleur unie, `image2` = autre photo `stubImage`) ; sans réglage, le design KiffEvent par défaut s'applique.

| Route | Rôle |
|---|---|
| `GET /organizer/events/:id/ticket-design` | `{mode: "ALL"\|"PER_TYPE", all, byType: {ticketTypeId: design}}` |
| `PUT /organizer/events/:id/ticket-design` | enregistre le réglage. **Le serveur valide** : couleur `#rrggbb` (assombrie si contraste avec le blanc < 4.5), motif dans la liste, étiquette ≤ 28 caractères, images (principale et talon) JPEG/PNG/WebP ≤ 2 Mo chacune, `imageTint` ∈ none|dark|color, `stubMode` ∈ photo|color|image2 (upload objet, pas de data-URL). Ne repasse pas l'événement en modération. Crée une nouvelle ligne `TicketDesign` et archive l'ancienne (`isCurrent=false`). |
| `POST /organizer/events/:id/ticket-design/apply-to-sold` | rattache les billets déjà vendus (hors remboursés) au design courant de leur type. Journalisé. |
| `GET /tickets/mine` | chaque billet renvoie `design` (celui mémorisé à l'achat) en plus de ses champs. |

Règle : à l'achat, `Ticket.designId` = design courant du type d'événement ; il ne change plus ensuite, sauf `apply-to-sold`. Les e-mails et PDF générés côté serveur doivent utiliser le même design (rendu HTML identique à `window.TicketDesign.html`).


---

## 10. Routes réellement implémentées (backend/)

Erreurs : `{ "error": { "code", "message", ... } }`. Session : cookie `ke_sid`. Les actions modifiantes exigent un en-tête `Origin` autorisé.

**Comptes** — `POST /auth/register`, `/auth/register-organizer`, `/auth/login` (`role`), `/auth/google`, `/auth/logout`, `/auth/forgot`, `/auth/reset`, `POST /admin/bootstrap` ; `GET|PATCH /me`, `POST /me/password`, `DELETE /me`, `GET /me/export`.

**Public** — `GET /events` (`cat, q, city, sort, page, limit`), `GET /events/:id` (avec `remaining` par catégorie).

**Organisateur** — `GET|POST /organizer/events`, `PATCH|DELETE /organizer/events/:id` (`409 EDIT_LOCKED {until}`, `PLACES_TOO_LOW`, `TYPE_HAS_SALES`), `POST …/submit|unpublish|cancel`, `POST …/staff-link`, `GET|POST|PATCH|DELETE /organizer/staff[/:id]`, `POST /organizer/staff/:id/reset-code`, `GET|POST|DELETE /organizer/events/:id/promo-codes`, `GET /organizer/finance`, `POST /organizer/withdrawals`, `GET /organizer/payments`, `GET /organizer/payments.csv`.

**Client** — `POST /orders`, `GET /orders/:number`, `GET /me/orders`, `GET /me/tickets`, `GET /tickets/:id`, `POST /tickets/:id/transfer`, `POST /tickets/:id/refund-request`.

**Paiement** — `POST /payments/webhook` (en-têtes `X-KE-Timestamp`, `X-KE-Signature` = HMAC-SHA256 hex de `"<timestamp>." + corps brut`, tolérance 5 min, `eventId` idempotent), `POST /payments/dev/simulate` (hors production).

**Staff** — `POST /staff/access {token, code}`, `GET /staff/events`, `POST /staff/scan {eventId, qr}` → `{result:"OK"}` ou `{result:"REFUSED", code: INVALID | WRONG_EVENT | ALREADY_USED | NOT_VALID | EVENT_CLOSED}`.

**Admin** — `GET /admin/events`, `POST /admin/events/:id/approve|reject|suspend|resume`, `GET /admin/withdrawals`, `POST /admin/withdrawals/:id/pay|reject`, `GET /admin/finance`, `GET|PUT /admin/settings` (commission 0–30 %, ventes futures), `GET /admin/refunds`, `POST /admin/refunds/:id/approve|reject`, `GET /admin/users`, `PATCH /admin/users/:id`, `GET /admin/activity`.

**Ajouts (sécurité, images, designs)**
- Double authentification : `POST /me/mfa/setup {password}` → `{secret, otpauthUrl}` ; `POST /me/mfa/enable {code}` → `{recoveryCodes[8]}` (affichés une seule fois) ; `POST /me/mfa/disable {password, code}`. Connexion : `POST /auth/login {…, otp}` ou `{…, recovery}` ; sans code → `401 MFA_REQUIRED`. Un administrateur sans 2FA reçoit `403 MFA_SETUP_REQUIRED` sur `/admin/*` (production). `POST /admin/withdrawals/:id/pay {otp}` exige un code neuf si la 2FA est active (`401 OTP_REQUIRED`).
- Images : `POST /uploads/image` (corps brut `image/jpeg|png|webp`, 3 Mo max) → `{url}` ; `GET /images/:id`. Les champs image des événements et des designs acceptent aussi une *data URL* (convertie côté serveur) ; toute URL externe est refusée.
- Design des billets : `GET|PUT /organizer/events/:id/design` — `{mode:"ALL"|"PER_TYPE", all, byType:{ticketTypeId: design}}`, design = `{color, pattern, label, showPrice, image, imageTint, stubMode, stubImage}`. Chaque `PUT` crée une nouvelle version ; les billets déjà vendus gardent l'ancienne.
- `GET /me/tickets` et `GET /orders/:number` renvoient `design` (figé à l'achat) et `qr` (uniquement pour un billet `VALID`).
- `GET /health`, `GET /ready` (vérifie la base).
