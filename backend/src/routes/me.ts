import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { AppError, conflict, wrap } from "../lib/errors.js";
import { optionalPhone, password, personName } from "../lib/validators.js";
import { hashPassword, verifyPassword } from "../lib/password.js";
import { audit } from "../lib/audit.js";
import { me, requireAuth, createSession, clearCookie } from "../middleware/auth.js";
import { publicUser } from "./auth.js";
import { hmac } from "../lib/crypto.js";
import { config, adminMfaRequired } from "../config.js";
import { checkTotp, decryptSecret, encryptSecret, newRecoveryCodes, newTotpSecret, otpauthUrl, normalizeRecovery } from "../lib/mfa.js";

export const recoveryHash = (c: string) => hmac(config.STAFF_CODE_PEPPER, "rec:" + normalizeRecovery(c));

export function meRoutes() {
  const r = Router();
  r.use("/me", requireAuth);

  r.get("/me", wrap(async (req, res) => {
    const u = me(req);
    const full = await prisma.user.findUniqueOrThrow({ where: { id: u.id }, include: { assignments: { select: { eventId: true } } } });
    res.json({ user: { ...publicUser(full), assignedEventIds: full.role === "STAFF" ? full.assignments.map((a) => a.eventId) : undefined } });
  }));

  r.patch("/me", wrap(async (req, res) => {
    const b = z.object({ name: personName.optional(), phone: optionalPhone }).strict().parse(req.body);
    const u = await prisma.user.update({ where: { id: me(req).id }, data: { ...(b.name ? { name: b.name } : {}), ...(b.phone !== undefined ? { phone: b.phone } : {}) } });
    res.json({ user: publicUser(u) });
  }));

  r.post("/me/password", wrap(async (req, res) => {
    const b = z.object({ current: z.string().max(128), next: password }).strict().parse(req.body);
    const u = await prisma.user.findUniqueOrThrow({ where: { id: me(req).id } });
    if (!(await verifyPassword(u.passwordHash, b.current))) throw new AppError(401, "BAD_CREDENTIALS", "Mot de passe actuel incorrect.");
    const updated = await prisma.user.update({ where: { id: u.id }, data: { passwordHash: await hashPassword(b.next), sessionVersion: { increment: 1 } } });
    // Les autres appareils sont déconnectés ; celui-ci reçoit une session neuve.
    clearCookie(res); await createSession(req, res, updated);
    await audit(req, u, "Changement de mot de passe", "");
    res.json({ ok: true });
  }));

  r.delete("/me", wrap(async (req, res) => {
    const b = z.object({ password: z.string().max(128) }).strict().parse(req.body);
    const u = await prisma.user.findUniqueOrThrow({ where: { id: me(req).id } });
    if (u.role === "ADMIN") throw new AppError(403, "FORBIDDEN", "Un compte administrateur ne se supprime pas ici.");
    if (u.passwordHash && !(await verifyPassword(u.passwordHash, b.password))) throw new AppError(401, "BAD_CREDENTIALS", "Mot de passe incorrect.");
    if (await prisma.ticket.count({ where: { ownerId: u.id, status: { in: ["VALID", "PENDING"] } } })) throw conflict("HAS_TICKETS", "Vous avez des billets valides : utilisez-les ou demandez un remboursement avant de supprimer le compte.");
    if (u.role === "ORGANIZER" && (await prisma.event.count({ where: { organizerId: u.id, status: { in: ["PUBLISHED", "SUSPENDED"] } } }))) throw conflict("HAS_EVENTS", "Annulez ou terminez vos événements avant de supprimer le compte.");
    // Anonymisation : on garde les lignes comptables, on retire l'identité.
    await prisma.$transaction([
      prisma.session.deleteMany({ where: { userId: u.id } }),
      prisma.user.update({ where: { id: u.id }, data: { name: "Compte supprimé", email: `supprime-${u.id}@kiffevent.invalid`, phone: null, passwordHash: null, googleSub: null, status: "BANNED", deletedAt: new Date(), sessionVersion: { increment: 1 } } }),
    ]);
    clearCookie(res);
    await audit(req, u, "Suppression de compte", "");
    res.json({ ok: true });
  }));

  // ---- Double authentification (TOTP : Google Authenticator, Authy, Microsoft Authenticator…)
  const needPassword = async (userId: string, pw?: string) => {
    const u = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (u.passwordHash && !(await verifyPassword(u.passwordHash, pw ?? ""))) throw new AppError(401, "BAD_CREDENTIALS", "Mot de passe incorrect.");
    return u;
  };
  r.post("/me/mfa/setup", wrap(async (req, res) => {
    const b = z.object({ password: z.string().max(128).optional() }).strict().parse(req.body ?? {});
    const u = await needPassword(me(req).id, b.password);
    if (u.role === "STAFF") throw new AppError(403, "FORBIDDEN", "Non disponible pour ce compte.");
    if (u.mfaEnabled) throw conflict("MFA_ALREADY", "La double authentification est déjà active.");
    const secret = newTotpSecret();
    await prisma.user.update({ where: { id: u.id }, data: { mfaSecretEnc: encryptSecret(secret), mfaLastStep: null } });
    res.json({ secret, otpauthUrl: otpauthUrl(secret, u.email) }); // le secret n'est montré qu'ici, pour l'ajouter à l'application
  }));
  r.post("/me/mfa/enable", wrap(async (req, res) => {
    const { code } = z.object({ code: z.string().regex(/^\d{6}$/) }).strict().parse(req.body);
    const u = await prisma.user.findUniqueOrThrow({ where: { id: me(req).id } });
    if (u.mfaEnabled || !u.mfaSecretEnc) throw conflict("MFA_STATE", "Lancez d'abord la configuration.");
    const step = checkTotp(decryptSecret(u.mfaSecretEnc), code, null);
    if (step === null) throw new AppError(400, "BAD_CODE", "Code invalide. Vérifiez l'heure de votre téléphone.");
    const codes = newRecoveryCodes();
    await prisma.$transaction([
      prisma.recoveryCode.deleteMany({ where: { userId: u.id } }),
      prisma.recoveryCode.createMany({ data: codes.map((c) => ({ userId: u.id, hash: recoveryHash(c) })) }),
      prisma.user.update({ where: { id: u.id }, data: { mfaEnabled: true, mfaLastStep: step, sessionVersion: { increment: 1 } } }),
    ]);
    const fresh = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    clearCookie(res); await createSession(req, res, fresh); // les autres appareils doivent se reconnecter avec le 2e facteur
    await audit(req, u, "Double authentification activée", "");
    res.json({ ok: true, recoveryCodes: codes }); // affichés UNE seule fois
  }));
  r.post("/me/mfa/disable", wrap(async (req, res) => {
    const b = z.object({ password: z.string().max(128).optional(), code: z.string().regex(/^\d{6}$/) }).strict().parse(req.body);
    const u = await needPassword(me(req).id, b.password);
    if (u.role === "ADMIN" && adminMfaRequired()) throw new AppError(403, "FORBIDDEN", "La double authentification est obligatoire pour les administrateurs.");
    if (!u.mfaEnabled || !u.mfaSecretEnc || checkTotp(decryptSecret(u.mfaSecretEnc), b.code, u.mfaLastStep) === null) throw new AppError(400, "BAD_CODE", "Code invalide.");
    await prisma.$transaction([prisma.recoveryCode.deleteMany({ where: { userId: u.id } }), prisma.user.update({ where: { id: u.id }, data: { mfaEnabled: false, mfaSecretEnc: null, mfaLastStep: null, sessionVersion: { increment: 1 } } })]);
    const fresh = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    clearCookie(res); await createSession(req, res, fresh);
    await audit(req, u, "Double authentification désactivée", "");
    res.json({ ok: true });
  }));

  r.get("/me/export", wrap(async (req, res) => {
    const id = me(req).id;
    const [user, orders, tickets, refunds, favorites] = await Promise.all([
      prisma.user.findUniqueOrThrow({ where: { id }, select: { id: true, name: true, email: true, phone: true, role: true, company: true, createdAt: true } }),
      prisma.order.findMany({ where: { userId: id }, select: { number: true, total: true, status: true, createdAt: true } }),
      prisma.ticket.findMany({ where: { ownerId: id }, select: { number: true, participantName: true, price: true, status: true, eventId: true } }),
      prisma.refundRequest.findMany({ where: { userId: id }, select: { reason: true, status: true, createdAt: true } }),
      prisma.favorite.findMany({ where: { userId: id }, select: { eventId: true } }),
    ]);
    res.setHeader("Content-Disposition", 'attachment; filename="mes-donnees-kiffevent.json"');
    res.json({ exportedAt: new Date().toISOString(), user, orders, tickets, refunds, favorites });
  }));
  return r;
}
