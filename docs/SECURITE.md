# Sécurité de KiffEvent — décisions, état réel et risques restants

Aucune plateforme n'est « totalement sécurisée ». Ce document décrit ce qui est **réellement en place et testé**, ce qui dépend de votre configuration, et ce qui reste à faire. Référentiels : OWASP Top 10, OWASP ASVS (web/API), cheat sheets OWASP.

## 1. Modèle de menace (résumé)
Actifs : argent des ventes et des versements, comptes (surtout admin et organisateurs), données personnelles (noms, e-mails, téléphones, billets), intégrité des billets (un QR = une entrée), disponibilité pendant les ventes.
Adversaires réalistes : acheteur malin (double dépense, sur-vente, billet falsifié), organisateur malveillant (fraude au retrait), curieux authentifié (IDOR), robots (bourrage d'identifiants, spam), compte volé (hameçonnage), fuite de secret (dépôt Git).

## 2. Contrôles en place (avec leur test)
| Risque | Contrôle | Test |
|---|---|---|
| Mots de passe | Argon2id ; liste de mots de passe courants refusés ; verrouillage 5 échecs/15 min ; réponses identiques pour un compte inconnu | `auth.test.ts` |
| Sessions | Cookie HttpOnly, SameSite=Lax, Secure + préfixe `__Host-` en production ; seul le hash est en base ; durée par rôle (admin 8 h) ; déconnexion de tous les appareils à chaque changement de mot de passe/2FA/suspension ; 10 sessions max/compte | `auth`, `security` |
| CSRF | Liste d'origines autorisées sur toute action modifiante + SameSite | `security` |
| 2FA | TOTP, secret chiffré AES-256-GCM, codes de secours hachés, anti-rejeu, **obligatoire admin en production**, code neuf à chaque versement | `security`, `finance` |
| Autorisation | Rôle vérifié côté serveur sur chaque route ; propriété de l'objet vérifiée (404 plutôt que 403 : l'existence n'est pas révélée) | `events`, `orders`, `finance` |
| Injection | Prisma (requêtes paramétrées), zod strict sur body/query/params (champs inconnus refusés), requêtes brutes uniquement avec paramètres liés | partout |
| Prix et montants | Recalculés par le serveur ; le client n'envoie jamais un prix ni un statut | `orders` |
| Sur-vente / double dépense | Verrou de ligne sur les catégories ; réservation 15 min ; 3 commandes en attente max par client | `orders` (8 achats simultanés / 5 places) |
| Paiement | Confirmation uniquement par webhook signé HMAC + horodatage ±5 min + idempotence + montant exact ; paiement tardif jamais confirmé sans place | `orders` |
| Fraude au retrait | Fonds bloqués jusqu'à 8 h après le début ; une demande en attente ; verrou par organisateur ; revérification au versement ; 2FA admin | `finance` |
| Billets | QR signé HMAC, vérifié avant toute réponse ; secret régénéré au transfert ; scan atomique (un seul passage même en simultané) | `orders` |
| Staff | Lien d'événement 128 bits + code personnel (HMAC) ; limiteur par IP+lien ; suspendre/renouveler coupe les sessions | `orders` |
| Fichiers | Images ré-encodées en WebP côté serveur (format lu dans le contenu, métadonnées retirées, taille bornée), URL externes refusées, quota par compte, en-têtes `nosniff` | `events` |
| Injection de formules (CSV) | Cellules commençant par `= + - @` neutralisées | `finance` |
| Abus | Limiteurs de débit (global, auth, staff, commandes, images) clés IPv6 correctes | `security` |
| Fuites | Erreurs génériques + `requestId` ; journaux sans corps/cookie/e-mail ; secrets jamais dans les réponses | `security` |
| Configuration | Refus de démarrer en production avec secrets de dev ou sans SMTP ; `.env` exclus de Git ; Docker non-root ; CI : audit des dépendances, recherche de secrets, tests | CI |
| Dépendances | `npm audit --omit=dev` : 0 vulnérabilité au moment de la livraison (un correctif `effect` forcé par `overrides`) ; Dependabot hebdomadaire | CI |

## 3. Ce qui dépend de VOUS (configuration)
- Secrets neufs et distincts en production ; jamais dans Git ni dans un message ; procédure de rotation dans `backend/README.md`.
- Domaine unique front/API, HTTPS partout, en-têtes HTTP du front (`docs/DEPLOIEMENT.md` §3).
- 2 administrateurs, 2FA, codes de secours hors ligne ; mot de passe admin unique et long.
- `ALLOWED_ORIGINS` exact (pas de `*`, pas de `localhost` en production).
- Sauvegardes **testées**.
- Compte e-mail expéditeur protégé par sa propre 2FA.

## 4. Risques résiduels connus (priorisés)
1. **Haute — prestataire de paiement non branché** : tant qu'il ne l'est pas, aucun argent réel ne doit circuler. Après branchement : tester le webhook en bac à sable (signature, montant, doublon, ordre inversé), puis un paiement réel de faible montant.
2. **Haute — admin = cible n°1** : la 2FA et le code neuf au versement réduisent le risque, ne le suppriment pas (hameçonnage en temps réel possible). Envisager à terme une clé de sécurité (WebAuthn) pour les admins.
3. **Moyenne — limiteur par instance** : suffisant avec 1 instance ; à déplacer vers Redis si plusieurs.
4. **Moyenne — pas de CAPTCHA** sur inscription/connexion : le verrouillage et les limiteurs freinent le bourrage d'identifiants mais pas une attaque distribuée. À ajouter si des abus apparaissent.
5. **Moyenne — images en base** : sûr (ré-encodées) mais lourd à grande échelle ; migrer vers un stockage d'objets.
6. **Faible — énumération à l'inscription** : un e-mail déjà utilisé est signalé (choix d'ergonomie) ; la connexion et le « mot de passe oublié » ne révèlent rien.
7. **Faible — CSP du front en balise `meta`** : couvre les scripts/connexions ; compléter par des en-têtes HTTP (`DEPLOIEMENT.md`). `img-src` autorise encore `https:` : à resserrer vers l'API seule une fois la page d'accueil vérifiée.
8. **Info — journaux d'audit** dans la même base : un attaquant ayant la base peut les modifier. Envoyer les journaux applicatifs vers un service externe si besoin d'une preuve forte.
9. **Non traité — conformité** : obligations ARTCI (loi 2013-450), CGU/confidentialité, durée de conservation, droits d'accès/suppression (export et suppression de compte existent) : à faire valider par un juriste.

## 5. Surveillance et incident
- À lire régulièrement : journal d'activité (espace admin), journaux de l'API (`level:"error"`, 401/403 répétés, `Webhook paiement : montant différent`, `Paiement tardif à rembourser`).
- Alerte e-mail déjà envoyée à l'utilisateur quand un code de secours 2FA est utilisé.
- **Incident (secret fuité, compte admin compromis, fraude)** : 1) contenir : suspendre le compte (déconnecte aussitôt), couper les versements ; 2) changer les secrets concernés (voir `backend/README.md`) ; 3) conserver les journaux ; 4) corriger la cause ; 5) prévenir les personnes touchées et vérifier l'obligation de notification (ARTCI) ; 6) noter ce qui change.

## 6. Questions à poser par écrit au prestataire de paiement avant de signer
Entité contractante ; qui détient les fonds entre l'encaissement et le versement ; autorisation d'encaisser pour des organisateurs tiers puis de reverser ; montant minimum et délais de retrait ; plafonds ; blocages de fonds (cas, durée) ; remboursements (méthode, délai) ; frais exacts (commission, opérateur, retrait) ; format et signature du webhook de la version utilisée (V1/V3) ; documents exigés pour la production.

## 7. Ce qui n'a PAS été fait / vérifié
Test d'intrusion actif sur un environnement déployé ; audit du code du prestataire de paiement (non branché) ; test de charge ; revue juridique ; test de restauration de sauvegarde sur votre infrastructure ; connexion Google réelle (bouton branché, non testé avec un vrai identifiant client).
