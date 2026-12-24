# Déploiement de KiffEvent

Architecture : **front statique** (HTML/CSS/JS) + **API Node** (Docker) + **PostgreSQL**. Je n'ai pas vérifié les offres et prix actuels des hébergeurs : comparez avant de choisir.

```
https://kiffevent.ci          → front statique (Netlify, Vercel, Cloudflare Pages, GitHub Pages…)
https://api.kiffevent.ci      → API Node (Render, Railway, Fly.io, VPS…) — image Docker `backend/Dockerfile`
base PostgreSQL               → Neon (ou la base managée de l'hébergeur de l'API)
```

## 0. Le domaine est obligatoire (pas seulement « agréable »)
Les sessions utilisent un cookie `SameSite=Lax`, préfixe `__Host-` en production. Pour qu'il soit envoyé à l'API, front et API doivent être sur **le même domaine principal** (`kiffevent.ci` et `api.kiffevent.ci`). Deux adresses fournies par des hébergeurs (`xxx.vercel.app` + `xxx.onrender.com`) sont des « sites » différents : **les connexions ne tiendraient pas**. Achetez donc un domaine avant la mise en ligne publique ; il servira aussi à l'e-mail (SPF/DKIM/DMARC).
Ne contournez pas ce problème en passant le cookie en `SameSite=None` : cela ouvre la porte au CSRF pour une économie de quelques euros.

## 1. Base de données (Neon)
1. Créez un projet (choisissez la région la plus proche d'Abidjan disponible — probablement en Europe ; la latence se verra sur les requêtes, pas sur l'usage).
2. Copiez **deux** adresses : poolée → `DATABASE_URL`, directe → `DIRECT_URL`.
3. Activez la restauration à un instant donné (point-in-time) selon votre offre.
4. Depuis votre machine : `cd backend && npx prisma migrate deploy`.

## 2. API
1. Poussez le dépôt sur GitHub (vérifiez avec `git status` qu'**aucun `.env`** n'est ajouté : le `.gitignore` les exclut).
2. Créez un service « Docker » pointant sur `backend/` (Dockerfile fourni, utilisateur non-root, healthcheck sur `/health`).
3. Variables d'environnement : toutes celles de `backend/.env.example`, avec `NODE_ENV=production`, des **secrets neufs** (jamais ceux du développement), `TRUST_PROXY=1`, `ALLOWED_ORIGINS=https://kiffevent.ci,https://www.kiffevent.ci`, `FRONT_URL`, `PUBLIC_API_URL=https://api.kiffevent.ci`, SMTP (voir `backend/README.md`).
4. Commande de déploiement (« release/pre-deploy ») : `npx prisma migrate deploy`.
5. Domaine personnalisé `api.kiffevent.ci` (HTTPS automatique) ; vérifiez `https://api.kiffevent.ci/ready`.
6. Une seule instance suffit au début. Si vous en lancez plusieurs : la tâche de fond (expiration des réservations) tourne dans chacune — c'est sans danger (opérations idempotentes), mais le limiteur de débit est **par instance** (à déplacer vers Redis avant de monter en charge).
7. Premier administrateur : `ADMIN_BOOTSTRAP_TOKEN` (long, aléatoire) → écran admin « premier lancement » → **supprimez la variable**. Activez la 2FA immédiatement, créez un 2ᵉ admin.

## 3. Front
1. À la racine : `node scripts/set-api-url.mjs https://api.kiffevent.ci` (renseigne l'URL de l'API dans tous les espaces, met à jour la CSP de chaque page et passe l'interface client en `production: true`).
2. Renseignez `googleClientId` (`client/js/client-config.js`, voir `backend/README.md`).
3. Publiez le dossier racine (sans `backend/`, `tests/`, `docs/`) sur l'hébergeur statique, en HTTPS. La caméra du scanner staff exige HTTPS.
4. Ajoutez des en-têtes HTTP à l'hébergeur statique (la CSP des pages est en balise `meta`, ce qui ne couvre pas tout) : `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(self), geolocation=(), microphone=()`, `frame-ancestors 'none'` (dans une CSP en en-tête). Netlify : fichier `_headers` ; Vercel : `vercel.json` ; Cloudflare Pages : `_headers`.

## 4. Avant les premières vraies ventes (liste de contrôle)
- [ ] `https://api…/health` et `/ready` répondent ; `npx prisma migrate status` = à jour.
- [ ] `NODE_ENV=production` ; l'API refuse de démarrer si un secret est celui du développement (testé).
- [ ] `/payments/dev/simulate` répond 404 en production.
- [ ] 2 administrateurs avec 2FA ; codes de secours rangés hors ligne.
- [ ] E-mails reçus dans une vraie boîte (pas en spam) : inscription, code de réinitialisation, billets.
- [ ] Prestataire de paiement branché, **webhook testé en bac à sable**, montant/doublon/signature testés ; contrat lu et questions de `docs/SECURITE.md` §6 posées par écrit.
- [ ] Sauvegarde faite ET restauration essayée sur une base vide.
- [ ] Textes légaux (CGU, confidentialité, remboursements) relus par un juriste ; déclaration/autorisation à vérifier auprès de l'ARTCI (loi n° 2013-450) — je ne donne pas de conseil juridique.
- [ ] Alertes : au minimum, surveillance du `/health` (UptimeRobot ou équivalent) et lecture régulière du journal d'activité admin.
- [ ] Un audit de sécurité (tests actifs sur l'environnement de préproduction) a été fait.
