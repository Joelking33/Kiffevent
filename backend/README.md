# KiffEvent — API (backend)

Node 22 · TypeScript · Express · Prisma 7 · PostgreSQL 16 · zod · Argon2id.
Le serveur est **l'autorité** : tout ce que le front vérifie (commission, blocage des fonds, retraits, verrou de 7 jours, scan des billets, 2FA) est refait ici.

## Démarrage local

```bash
cd backend
cp .env.example .env            # puis remplir (voir « Variables »)
npm install                     # lance aussi `prisma generate`
prisma generate
createdb kiffevent              # ou : docker compose up -d db  (depuis la racine)
npx prisma migrate dev          # applique prisma/migrations/0_init sur VOTRE base
npm run seed                    # dev uniquement : admin / organisateur / client (mots de passe aléatoires affichés une fois)
npm run dev                     # http://localhost:4000  →  GET /health, GET /ready
```

Premier administrateur en production : définir `ADMIN_BOOTSTRAP_TOKEN` (long, aléatoire), appeler `POST /admin/bootstrap` (ou l'écran « premier lancement » de l'espace admin), puis **retirer la variable**. La route se ferme d'elle-même dès qu'un admin existe.

> `prisma migrate` n'a pas pu être exécuté dans l'environnement où le code a été écrit (téléchargement des moteurs Prisma bloqué). `prisma/migrations/0_init/migration.sql` a été généré depuis `schema.prisma` et appliqué avec succès sur un PostgreSQL 16 de test ; les 72 tests tournent dessus. **Lancez `prisma migrate dev` une fois chez vous.** Si Prisma signale une différence, ne forcez rien : montrez-moi le message.

## Variables d'environnement (`.env`, jamais dans Git)

| Variable | Rôle |
|---|---|
| `NODE_ENV` | `production` en ligne (active : refus des secrets de dev, cookie `__Host-`, 2FA admin obligatoire, e-mail SMTP, pas de simulation de paiement) |
| `PORT` | port de l'API (défaut 4000) |
| `DATABASE_URL` | connexion PostgreSQL de l'application (avec Neon : adresse **poolée**) |
| `DIRECT_URL` | connexion **directe** (sans pooler), utilisée par `prisma migrate` (avec Neon : adresse « unpooled ») |
| `ALLOWED_ORIGINS` | origines du front autorisées (CORS + contrôle CSRF), séparées par des virgules, **sans** `*` |
| `FRONT_URL`, `PUBLIC_API_URL` | adresses publiques (liens dans les e-mails, URL des images) |
| `QR_SECRET`, `STAFF_CODE_PEPPER`, `PAYMENT_WEBHOOK_SECRET`, `MFA_ENC_KEY` | secrets, **≥ 32 caractères aléatoires chacun, tous différents** : `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `ADMIN_BOOTSTRAP_TOKEN` | création du 1er admin (à retirer ensuite) |
| `GOOGLE_CLIENT_ID` | connexion Google (identifiant public OAuth) |
| `MAIL_TRANSPORT`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | e-mail (voir ci-dessous) |
| `TRUST_PROXY` | nombre de proxys devant l'API (1 sur Render/Railway/Fly) : sans cela, le limiteur voit l'IP du proxy |
| `ADMIN_MFA_REQUIRED` | `1`/`0` (défaut : `1` en production) |

En production le serveur **refuse de démarrer** avec les secrets de développement ou sans SMTP configuré.
**Si un secret fuite** (Git, capture d'écran, message) : le changer immédiatement. `QR_SECRET` changé = tous les QR existants deviennent invalides (prévoir une fenêtre sans événement) ; `MFA_ENC_KEY` changé = les 2FA doivent être refaites ; `STAFF_CODE_PEPPER` changé = tous les codes staff à renouveler.

## E-mail (confirmations, codes de réinitialisation, alertes)

L'API envoie : bienvenue, code de réinitialisation (15 min), billets confirmés, retrait versé/refusé, remboursement accepté/refusé, événement approuvé/refusé/annulé, alerte lors de l'usage d'un code de secours 2FA. Les gabarits sont dans `src/lib/mail-templates.ts` (français, sans image distante ni script ; toutes les valeurs sont échappées). Un échec d'envoi n'interrompt jamais une commande ou un retrait (il est journalisé).

En développement : `MAIL_TRANSPORT=console` (défaut hors production) — les e-mails s'affichent dans le terminal.

### Option A — Gmail (le plus rapide pour démarrer)
**Je ne peux pas créer le compte Gmail à votre place** (création de compte = action personnelle, avec vérification par téléphone). Voici ce qu'il faut faire, puis coller 3 valeurs dans `.env` :
1. Créez le compte Gmail (vérifiez l'orthographe exacte de l'adresse : le projet s'appelle *KiffEvent*).
2. Activez la **validation en deux étapes** sur ce compte (obligatoire pour l'étape suivante).
3. Créez un **mot de passe d'application** (rubrique « Mots de passe des applications » de la page Sécurité du compte Google ; 16 caractères). Le mot de passe normal du compte ne marche pas et ne doit jamais être mis dans le `.env`.
4. `.env` :
```
MAIL_TRANSPORT=smtp
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=0
SMTP_USER=votre.adresse@gmail.com
SMTP_PASS=le-mot-de-passe-d-application
MAIL_FROM=KiffEvent <votre.adresse@gmail.com>
```
Limites de Gmail : `MAIL_FROM` doit être **la même adresse Gmail** (sinon les messages partent en spam ou sont refusés), le volume d'envoi quotidien est limité (de l'ordre de quelques centaines de messages par jour — à vérifier chez Google), et la délivrabilité est moyenne. C'est suffisant pour tester et pour un lancement très modeste.

### Option B — service d'envoi + votre propre domaine (recommandé dès les vraies ventes)
Brevo, Resend, Mailjet… (je n'ai pas vérifié leurs offres gratuites actuelles). Principe : vous achetez un domaine (ex. `kiffevent.ci`), le service vous donne des enregistrements DNS à ajouter (**SPF, DKIM**, et vous ajoutez un **DMARC**) pour prouver que vos e-mails sont authentiques ; puis `SMTP_HOST/PORT/USER/PASS` fournis par le service et `MAIL_FROM=KiffEvent <no-reply@kiffevent.ci>`. Aucun changement de code.

## Connexion Google
1. https://console.cloud.google.com → créer un projet → « APIs et services » → « Écran de consentement OAuth » (type externe) → renseigner le nom de l'app, l'e-mail d'assistance.
2. « Identifiants » → « Créer des identifiants » → **ID client OAuth**, type **Application Web**. *Origines JavaScript autorisées* = l'adresse du front (`http://localhost:5500` en test, `https://votre-site` en production). (Les intitulés peuvent évoluer chez Google.)
3. Copiez l'**ID client** (il est public, ce n'est pas un secret) : dans `backend/.env` → `GOOGLE_CLIENT_ID`, et dans le front → `googleClientId` de `client/js/client-config.js` (et `organisateur/js/…` si l'écran le lit). Le serveur vérifie lui-même le jeton Google (signature, audience, e-mail vérifié) : le front ne décide de rien.
4. Tant que l'application est en mode « test » chez Google, seuls les comptes ajoutés comme testeurs peuvent se connecter ; il faut la publier pour le public.

## Double authentification (2FA)
- TOTP (Google Authenticator, Microsoft Authenticator, Authy…). Secret chiffré en base (AES-256-GCM, clé `MFA_ENC_KEY`), 8 codes de secours à usage unique (stockés hachés), rejeu d'un même code refusé.
- **Obligatoire pour les administrateurs en production** : sans 2FA activée, toutes les routes `/admin/*` répondent `403 MFA_SETUP_REQUIRED` (l'écran d'activation est proposé à la connexion). Chaque **versement** à un organisateur exige en plus un code **neuf**.
- Facultative pour les organisateurs (profil → double authentification) et les clients (via l'API ; pas d'écran client pour l'instant).
- Perte du téléphone : code de secours. Plus de code de secours et plus de téléphone : un autre administrateur ne peut pas réinitialiser la 2FA d'un admin (volontaire) → intervention directe en base par vous (`UPDATE "User" SET "mfaEnabled"=false, "mfaSecretEnc"=NULL WHERE email=…`) après vérification de l'identité de la personne. **Gardez au moins 2 administrateurs.**

## Tests
```bash
createdb kiff_test && export TEST_DATABASE_URL=postgresql://USER@localhost:5432/kiff_test
npm test           # 72 tests : comptes, 2FA, événements, images, designs, commandes, webhook, scan, finances, sécurité
npm run typecheck
```
La base de test est **recréée à chaque lancement** : ne jamais la faire pointer vers une vraie base (le script refuse tout nom qui ne finit pas par `_test`).

## Brancher le prestataire de paiement
Tout est prêt dans `src/services/payments.ts` : implémenter `PaymentProvider.initiate` (appel serveur → prestataire, clé secrète **uniquement côté serveur**), adapter `WebhookBody`/`verifySignature` au format du prestataire, retirer `mockProvider` de `src/routes/orders.ts`. La confirmation d'un paiement ne vient **jamais** du navigateur : seulement du webhook signé (montant exact, rejeu et doublons vérifiés). `/payments/dev/simulate` n'existe pas en production. Avec GeniusPay : voir les points à clarifier par écrit (entité contractante, détention des fonds, retraits, remboursements) avant de signer.

## Opérations
- Journal : une ligne JSON par requête (`id`, méthode, chemin sans paramètres, statut, durée, utilisateur) ; jamais de corps, cookie, e-mail ni code. L'en-tête `X-Request-Id` permet de retrouver une erreur signalée par un utilisateur.
- Tâche de fond (chaque minute) : libère les réservations non payées après 15 min, purge sessions expirées, codes de réinitialisation et anciens webhooks.
- Sauvegarde : `npm run db:backup` (pg_dump) en plus de la restauration à un instant donné de votre hébergeur de base. **Testez une restauration** avant d'en avoir besoin.
- Probes : `/health` (le processus répond), `/ready` (la base répond).

## Limites connues
- Le prestataire de paiement n'est pas branché (paiement simulé hors production) ; le remboursement réel auprès du prestataire reste à faire (statuts déjà gérés en base).
- Pas encore de liste admin des billets/commandes/paiements ni de séries de ventes par jour (les écrans correspondants affichent « indisponible »), ni d'historique des scans, ni de favoris/avis côté serveur.
- Pas de stockage d'objets : les images sont ré-encodées en WebP et stockées en base (≤ 300 par organisateur). À migrer vers un stockage de fichiers si le volume grandit.
- Brute-force des codes staff : limité par le limiteur (10 essais / 15 min par IP+lien) et par le secret du lien ; pas une garantie absolue.
- Un audit de sécurité complet sur l'environnement déployé (tests actifs, dépendances, configuration d'hébergement) reste à faire avant les premières vraies ventes. Voir `docs/SECURITE.md`.
