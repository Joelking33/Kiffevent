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
| `GET/POST/PATCH /organizer/staff` | création `{name,phone,email,password,assignedEventIds,staffRole}` ; `PATCH` : `status ACTIVE/DISABLED`, affectations, nouveau mot de passe |
| `GET/POST/DELETE /organizer/promo-codes` | `{code[A-Z0-9_-]{3,20}, pct 1–90, eventId, maxUses?, expiresAt?}` ; `uses` incrémenté à la commande |
| `GET /organizer/notifications` | ventes, validations/refus d'événement |

## 6. Admin
| Route | Détail |
|---|---|
| `GET /admin/dashboard`, `/admin/users`, `/admin/tickets`, `/admin/transactions` | + exports CSV |
| `PATCH /admin/users/:id` `{status}` | suspension/bannissement (bloque aussi la connexion Organisateur/Staff) |
| `GET/PUT /admin/settings` | `commissionRate` (0–0,3) |
| `GET /admin/payouts`, `POST /admin/payouts` `{organizerId}` | solde = ventes réussies × (1 − commission) − versements déjà faits ; **enregistre** un virement (le virement réel est hors plateforme) |
| `GET /admin/activity-log` | `{user,action,details,device,status,iso}` — écrit par **tous** les rôles |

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
