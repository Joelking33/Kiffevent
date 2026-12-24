import type { Request, Response, NextFunction, RequestHandler } from "express";
import type { Role } from "../generated/prisma/client.js";
import { prisma } from "../db.js";
import { adminMfaRequired, isProd } from "../config.js";
import { sha256, randomToken } from "../lib/crypto.js";
import { AppError } from "../lib/errors.js";

// En production : préfixe __Host- (le navigateur refuse alors tout cookie non-Secure, avec Domain ou hors de "/").
export const COOKIE = isProd ? "__Host-ke_sid" : "ke_sid";
const MAX_SESSIONS = 10;
const TTL_H: Record<Role, number> = { ADMIN: 8, ORGANIZER: 24 * 7, CLIENT: 24 * 30, STAFF: 24 * 14 };

export interface AuthUser { id: string; name: string; email: string; phone: string | null; role: Role; company: string | null; organizerId: string | null; sessionId: string; mfaEnabled: boolean }
declare global { namespace Express { interface Request { user?: AuthUser } } }

export async function createSession(req: Request, res: Response, user: { id: string; role: Role; sessionVersion: number }) {
  const token = randomToken(32);
  const ttl = TTL_H[user.role] * 3600e3;
  await prisma.session.create({ data: { tokenHash: sha256(token), userId: user.id, sessionVersion: user.sessionVersion, expiresAt: new Date(Date.now() + ttl), userAgent: req.get("user-agent")?.slice(0, 200) } });
  const extra = await prisma.session.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, skip: MAX_SESSIONS, select: { id: true } });
  if (extra.length) await prisma.session.deleteMany({ where: { id: { in: extra.map((x) => x.id) } } });
  res.cookie(COOKIE, token, { httpOnly: true, secure: isProd, sameSite: "lax", path: "/", maxAge: ttl });
}
export function clearCookie(res: Response) { res.clearCookie(COOKIE, { httpOnly: true, secure: isProd, sameSite: "lax", path: "/" }); }

/** Charge l'utilisateur depuis le cookie de session (s'il est valide). À chaque requête : compte actif, version de session à jour. */
export const loadUser: RequestHandler = async (req, _res, next) => {
  try {
    const token = req.cookies?.[COOKIE];
    if (typeof token !== "string" || token.length < 20) return next();
    const s = await prisma.session.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
    if (!s) return next();
    const u = s.user;
    if (s.expiresAt < new Date()) { await prisma.session.delete({ where: { id: s.id } }).catch(() => {}); return next(); }
    if (u.status !== "ACTIVE" || u.deletedAt || s.sessionVersion !== u.sessionVersion) return next();
    req.user = { id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role, company: u.company, organizerId: u.organizerId, sessionId: s.id, mfaEnabled: u.mfaEnabled };
    next();
  } catch (e) { next(e); }
};

export const requireAuth: RequestHandler = (req, _res, next) => (req.user ? next() : next(new AppError(401, "AUTH", "Connexion requise.")));
export const requireRole = (...roles: Role[]): RequestHandler => (req, _res, next) => {
  if (!req.user) return next(new AppError(401, "AUTH", "Connexion requise."));
  if (!roles.includes(req.user.role)) return next(new AppError(403, "FORBIDDEN", "Action non autorisée pour ce compte."));
  // Les administrateurs doivent avoir activé la double authentification avant de toucher au moindre outil d'administration.
  if (req.user.role === "ADMIN" && adminMfaRequired() && !req.user.mfaEnabled) return next(new AppError(403, "MFA_SETUP_REQUIRED", "Activez la double authentification pour utiliser l'espace administrateur."));
  next();
};
export const me = (req: Request): AuthUser => { if (!req.user) throw new AppError(401, "AUTH", "Connexion requise."); return req.user; };
