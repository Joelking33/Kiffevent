import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import { isProd } from "../config.js";

export class AppError extends Error {
  constructor(public status: number, public code: string, message: string, public extra?: Record<string, unknown>) {
    super(message);
  }
}
export const notFound = (what = "Ressource introuvable.") => new AppError(404, "NOT_FOUND", what);
export const forbidden = (msg = "Action non autorisée.") => new AppError(403, "FORBIDDEN", msg);
export const badRequest = (code: string, msg: string, extra?: Record<string, unknown>) => new AppError(400, code, msg, extra);
export const conflict = (code: string, msg: string, extra?: Record<string, unknown>) => new AppError(409, code, msg, extra);

/** Enveloppe async : toute erreur remonte au gestionnaire central. */
export const wrap = (fn: (...a: Parameters<RequestHandler>) => Promise<unknown>): RequestHandler => (req, res, next) => {
  fn(req, res, next).catch(next);
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, ...(err.extra ?? {}) } });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({ error: { code: "INVALID_INPUT", message: "Données invalides.", fields: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) } });
    return;
  }
  if (err?.type === "entity.parse.failed") { res.status(400).json({ error: { code: "INVALID_JSON", message: "Corps de requête illisible." } }); return; }
  if (err?.type === "entity.too.large") { res.status(413).json({ error: { code: "TOO_LARGE", message: "Requête trop volumineuse." } }); return; }
  // Erreur inattendue : détail dans les journaux, jamais au client.
  console.error(JSON.stringify({ level: "error", id: (req as any).id, msg: "erreur interne", path: req.path, error: isProd ? String(err?.message ?? err) : String(err?.stack ?? err) }));
  res.status(500).json({ error: { code: "INTERNAL", message: "Une erreur est survenue. Réessayez plus tard.", requestId: (req as any).id } });
};
