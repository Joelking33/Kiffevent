import crypto from "node:crypto";
import type { RequestHandler } from "express";
import { isTest } from "../config.js";

/** Identifiant de requête + journal JSON d'une ligne par requête. Jamais de corps, de cookie, de paramètre d'URL ni d'e-mail. */
export const requestLog: RequestHandler = (req, res, next) => {
  const id = crypto.randomUUID();
  const t0 = process.hrtime.bigint();
  res.setHeader("X-Request-Id", id);
  (req as any).id = id;
  res.on("finish", () => {
    if (isTest || req.path === "/health" || req.path === "/ready") return;
    console.log(JSON.stringify({ level: res.statusCode >= 500 ? "error" : "info", id, method: req.method, path: req.path.replace(/[a-z0-9]{20,}/gi, ":id"), status: res.statusCode, ms: Math.round(Number(process.hrtime.bigint() - t0) / 1e6), user: req.user?.id }));
  });
  next();
};
export const noStore: RequestHandler = (_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); };
