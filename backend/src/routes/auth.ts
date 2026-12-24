import { Router } from "express";
import { z } from "zod";
import { OAuth2Client } from "google-auth-library";
import crypto from "node:crypto";
import { prisma } from "../db.js";
import { config } from "../config.js";
import { AppError, conflict, forbidden, wrap } from "../lib/errors.js";
import { email, optionalPhone, password, personName } from "../lib/validators.js";
import { hashPassword, verifyPassword } from "../lib/password.js";
import { hmac, safeEqual } from "../lib/crypto.js";
import { audit } from "../lib/audit.js";
import { clearCookie, createSession, COOKIE } from "../middleware/auth.js";
import { authLimiter } from "../middleware/security.js";
import type { Notifier } from "../services/notify.js";
import { T } from "../lib/mail-templates.js";
import { adminMfaRequired } from "../config.js";
import { checkTotp, decryptSecret } from "../lib/mfa.js";
import { recoveryHash } from "./me.js";
import { sha256 } from "../lib/crypto.js";
import type { Role } from "../generated/prisma/client.js";

export type GoogleVerifier = (credential: string) => Promise<{ sub: string; email: string; emailVerified: boolean; name: string }>;
const LOCK_AFTER = 5, LOCK_MIN = 15;

export const publicUser = (u: { id: string; name: string; email: string; phone: string | null; role: Role; company: string | null; organizerId: string | null; verified?: boolean; mfaEnabled?: boolean }) =>
  ({ id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role, company: u.company, organizerId: u.organizerId, mfaEnabled: u.mfaEnabled ?? false, mfaSetupRequired: u.role === "ADMIN" && adminMfaRequired() && !u.mfaEnabled });

function defaultGoogleVerifier(): GoogleVerifier {
  return async (credential) => {
    if (!config.GOOGLE_CLIENT_ID) throw new AppError(501, "NOT_CONFIGURED", "Connexion Google non configurée.");
    const client = new OAuth2Client(config.GOOGLE_CLIENT_ID);
    // Vérifie signature (clés publiques Google), audience, expiration et émetteur.
    const ticket = await client.verifyIdToken({ idToken: credential, audience: config.GOOGLE_CLIENT_ID });
    const p = ticket.getPayload();
    if (!p?.sub || !p.email) throw new AppError(401, "BAD_CREDENTIALS", "Jeton Google invalide.");
    return { sub: p.sub, email: p.email.toLowerCase(), emailVerified: p.email_verified === true, name: p.name ?? p.email };
  };
}

export function authRoutes(deps: { notify: Notifier; googleVerify?: GoogleVerifier }) {
  const r = Router();
  const googleVerify = deps.googleVerify ?? defaultGoogleVerifier();
  r.use(authLimiter);

  async function register(req: any, res: any, role: Role, body: { name: string; email: string; phone?: string; password: string; company?: string }) {
    const exists = await prisma.user.findUnique({ where: { email: body.email } });
    if (exists) throw conflict("EMAIL_TAKEN", "Cette adresse e-mail est déjà utilisée.");
    const user = await prisma.user.create({
      data: { name: body.name, email: body.email, phone: body.phone, passwordHash: await hashPassword(body.password), role, company: body.company, lastLoginAt: new Date() },
    });
    await createSession(req, res, user);
    await audit(req, user, role === "ORGANIZER" ? "Inscription organisateur" : "Inscription client", user.email);
    void deps.notify.welcome(user);
    res.status(201).json({ user: publicUser(user) });
  }

  r.post("/auth/register", wrap(async (req, res) => {
    const b = z.object({ name: personName, email, phone: optionalPhone, password }).strict().parse(req.body);
    await register(req, res, "CLIENT", b);
  }));
  r.post("/auth/register-organizer", wrap(async (req, res) => {
    const b = z.object({ company: z.string().trim().min(2).max(80), name: personName, email, phone: optionalPhone, password, firstname: z.string().max(60).optional() }).strict().parse(req.body);
    await register(req, res, "ORGANIZER", b);
  }));

  r.post("/auth/login", wrap(async (req, res) => {
    const b = z.object({ email, password: z.string().max(128), role: z.enum(["CLIENT", "ORGANIZER", "ADMIN"]), otp: z.string().regex(/^\d{6}$/).optional(), recovery: z.string().max(20).optional() }).strict().parse(req.body);
    const u = await prisma.user.findUnique({ where: { email: b.email } });
    const bad = () => new AppError(401, "BAD_CREDENTIALS", "E-mail ou mot de passe incorrect.");
    if (u?.lockedUntil && u.lockedUntil > new Date()) {
      await verifyPassword(null, b.password);
      throw new AppError(429, "LOCKED", "Compte temporairement verrouillé après plusieurs échecs. Réessayez dans quelques minutes.");
    }
    const ok = await verifyPassword(u?.passwordHash, b.password);
    if (!u || !ok || u.role !== b.role || u.deletedAt) {
      if (u && !u.deletedAt) {
        const fails = u.failedLogins + 1;
        await prisma.user.update({ where: { id: u.id }, data: fails >= LOCK_AFTER ? { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MIN * 60_000) } : { failedLogins: fails } });
        await audit(req, u, "Échec de connexion", `rôle demandé ${b.role}`, false);
      }
      throw bad();
    }
    if (u.status !== "ACTIVE") throw new AppError(403, "SUSPENDED", "Ce compte est suspendu. Contactez le support.");
    let lastStep = u.mfaLastStep;
    if (u.mfaEnabled && u.mfaSecretEnc) {
      if (!b.otp && !b.recovery) throw new AppError(401, "MFA_REQUIRED", "Entrez le code de votre application d'authentification.");
      let pass = false;
      if (b.otp) { const step = checkTotp(decryptSecret(u.mfaSecretEnc), b.otp, u.mfaLastStep); if (step !== null) { pass = true; lastStep = step; } }
      else if (b.recovery) { const used = await prisma.recoveryCode.updateMany({ where: { userId: u.id, hash: recoveryHash(b.recovery), usedAt: null }, data: { usedAt: new Date() } }); pass = used.count === 1; }
      if (!pass) {
        const fails = u.failedLogins + 1; // un faux 2e facteur compte comme un échec (verrouillage identique)
        await prisma.user.update({ where: { id: u.id }, data: fails >= LOCK_AFTER ? { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MIN * 60_000) } : { failedLogins: fails } });
        await audit(req, u, "Échec 2e facteur", u.role, false);
        throw new AppError(401, "BAD_CODE", "Code invalide.");
      }
      if (b.recovery) void deps.notify.send(u.email, T.security("Un code de secours vient d'être utilisé pour vous connecter."));
    }
    await prisma.user.update({ where: { id: u.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date(), mfaLastStep: lastStep } });
    await createSession(req, res, u);
    await audit(req, u, "Connexion", u.role);
    res.json({ user: publicUser(u) });
  }));

  r.post("/auth/google", wrap(async (req, res) => {
    const b = z.object({ credential: z.string().min(20).max(4096), role: z.enum(["CLIENT", "ORGANIZER"]).default("CLIENT"), company: z.string().trim().max(80).optional() }).strict().parse(req.body);
    let g;
    try { g = await googleVerify(b.credential); } catch (e) { if (e instanceof AppError) throw e; throw new AppError(401, "BAD_CREDENTIALS", "Jeton Google invalide."); }
    if (!g.emailVerified) throw new AppError(401, "BAD_CREDENTIALS", "Adresse Google non vérifiée.");
    let u = await prisma.user.findFirst({ where: { OR: [{ googleSub: g.sub }, { email: g.email }] } });
    if (u) {
      if (u.role !== b.role) throw conflict("EMAIL_OTHER_ROLE", "Cette adresse est déjà utilisée pour un autre type de compte.");
      if (u.status !== "ACTIVE" || u.deletedAt) throw new AppError(403, "SUSPENDED", "Ce compte est suspendu. Contactez le support.");
      if (!u.googleSub) u = await prisma.user.update({ where: { id: u.id }, data: { googleSub: g.sub } });
    } else {
      u = await prisma.user.create({ data: { name: g.name, email: g.email, googleSub: g.sub, provider: "google", role: b.role, company: b.role === "ORGANIZER" ? b.company ?? g.name : undefined, lastLoginAt: new Date() } });
      await audit(req, u, "Inscription Google", b.role);
    }
    await createSession(req, res, u);
    res.json({ user: publicUser(u) });
  }));

  r.post("/auth/logout", wrap(async (req, res) => {
    const t = req.cookies?.[COOKIE];
    if (typeof t === "string") await prisma.session.deleteMany({ where: { tokenHash: sha256(t) } });
    clearCookie(res);
    res.json({ ok: true });
  }));

  // --- Mot de passe oublié : réponse identique que le compte existe ou non ; code à 6 chiffres, 15 min, 5 essais.
  const codeHash = (e: string, c: string) => hmac(config.STAFF_CODE_PEPPER, `reset:${e}:${c}`);
  r.post("/auth/forgot", wrap(async (req, res) => {
    const b = z.object({ email }).strict().parse(req.body);
    const u = await prisma.user.findUnique({ where: { email: b.email } });
    if (u && !u.deletedAt && u.status === "ACTIVE" && u.role !== "STAFF") {
      // 3 codes par heure et par e-mail (un code a été créé il y a moins d'1 h si expiresAt > maintenant − 45 min)
      const recent = await prisma.passwordReset.count({ where: { email: b.email, expiresAt: { gt: new Date(Date.now() - 45 * 60_000) } } });
      if (recent < 3) {
        const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
        await prisma.passwordReset.create({ data: { email: b.email, codeHash: codeHash(b.email, code), expiresAt: new Date(Date.now() + 15 * 60_000) } });
        await deps.notify.send(b.email, T.resetCode(code));
      }
    }
    res.json({ ok: true });
  }));
  r.post("/auth/reset", wrap(async (req, res) => {
    const b = z.object({ email, code: z.string().regex(/^\d{6}$/), password }).strict().parse(req.body);
    const bad = new AppError(400, "BAD_CODE", "Code invalide ou expiré.");
    const pr = await prisma.passwordReset.findFirst({ where: { email: b.email, usedAt: null, expiresAt: { gt: new Date() } }, orderBy: { expiresAt: "desc" } });
    // Plafond d'essais cumulé sur TOUS les codes récents de cet e-mail (sinon : 5 essais × chaque nouveau code demandé).
    const tried = await prisma.passwordReset.aggregate({ where: { email: b.email, expiresAt: { gt: new Date(Date.now() - 45 * 60_000) } }, _sum: { attempts: true } });
    if (!pr || pr.attempts >= 5 || (tried._sum.attempts ?? 0) >= 8) throw bad;
    if (!safeEqual(pr.codeHash, codeHash(b.email, b.code))) {
      await prisma.passwordReset.update({ where: { id: pr.id }, data: { attempts: { increment: 1 } } });
      throw bad;
    }
    const u = await prisma.user.findUnique({ where: { email: b.email } });
    if (!u) throw bad;
    await prisma.$transaction([
      prisma.passwordReset.updateMany({ where: { email: b.email, usedAt: null }, data: { usedAt: new Date() } }),
      prisma.user.update({ where: { id: u.id }, data: { passwordHash: await hashPassword(b.password), sessionVersion: { increment: 1 }, failedLogins: 0, lockedUntil: null } }),
    ]);
    await audit(req, u, "Mot de passe réinitialisé", u.email);
    res.json({ ok: true });
  }));

  // --- Premier administrateur : fermé sans jeton d'environnement, et dès qu'un admin existe.
  r.post("/admin/bootstrap", wrap(async (req, res) => {
    const b = z.object({ token: z.string().min(1).max(200), name: personName, email, phone: optionalPhone, password }).strict().parse(req.body);
    const expected = config.ADMIN_BOOTSTRAP_TOKEN;
    if (!expected || !safeEqual(sha256(b.token), sha256(expected))) throw forbidden();
    const admin = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(42)`;
      if (await tx.user.count({ where: { role: "ADMIN" } })) throw forbidden();
      return tx.user.create({ data: { name: b.name, email: b.email, phone: b.phone, passwordHash: await hashPassword(b.password), role: "ADMIN", verified: true } });
    });
    await audit(req, admin, "Création du premier administrateur", admin.email);
    res.status(201).json({ user: publicUser(admin) });
  }));

  return r;
}
