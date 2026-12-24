import type { RequestHandler } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { allowedOrigins, config } from "../config.js";
import { AppError } from "../lib/errors.js";

/** Protection CSRF : cookie SameSite=Lax + refus des requêtes modifiantes dont l'en-tête Origin n'est pas dans la liste. */
export const originCheck: RequestHandler = (req, _res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  if (req.path.startsWith("/payments/webhook")) return next(); // appelé par le prestataire, authentifié par signature
  const origin = req.get("origin");
  if (origin && !allowedOrigins.includes(origin)) return next(new AppError(403, "BAD_ORIGIN", "Origine non autorisée."));
  if (!origin && req.get("sec-fetch-site") === "cross-site") return next(new AppError(403, "BAD_ORIGIN", "Origine non autorisée."));
  next();
};

const off = config.RATE_LIMIT_DISABLED === "1";
const make = (windowMs: number, limit: number, code = "RATE_LIMITED") =>
  rateLimit({
    windowMs, limit, standardHeaders: "draft-7", legacyHeaders: false, skip: () => off,
    handler: (_req, res) => { res.status(429).json({ error: { code, message: "Trop de tentatives. Réessayez dans quelques minutes." } }); },
  });
export const globalLimiter = make(60_000, 300);
export const authLimiter = make(15 * 60_000, 30);
export const staffAccessLimiter = rateLimit({
  windowMs: 15 * 60_000, limit: 10, standardHeaders: "draft-7", legacyHeaders: false, skip: () => off,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip ?? "")}|${String(req.body?.token ?? "").slice(0, 40)}`,
  handler: (_req, res) => { res.status(429).json({ error: { code: "LOCKED", message: "Trop d'essais. Réessayez dans 15 minutes." } }); },
});
export const orderLimiter = make(60_000, 20);
