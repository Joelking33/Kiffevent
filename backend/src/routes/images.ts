import express, { Router } from "express";
import { prisma } from "../db.js";
import { notFound, wrap, badRequest } from "../lib/errors.js";
import { cuid } from "../lib/validators.js";
import { me, requireRole } from "../middleware/auth.js";
import { rateLimit } from "express-rate-limit";
import { config } from "../config.js";
import { MAX_IMAGE_BYTES, storeImage } from "../services/images.js";

const off = config.RATE_LIMIT_DISABLED === "1";
const uploadLimiter = rateLimit({ windowMs: 3600_000, limit: 40, standardHeaders: "draft-7", legacyHeaders: false, skip: () => off, keyGenerator: (req) => req.user?.id ?? "anon", validate: { keyGeneratorIpFallback: false },
  handler: (_q, res) => { res.status(429).json({ error: { code: "RATE_LIMITED", message: "Trop d'images envoyées. Réessayez plus tard." } }); } });

export function imageRoutes() {
  const r = Router();
  // Envoi brut : Content-Type image/jpeg | image/png | image/webp, corps = le fichier.
  r.post("/uploads/image", requireRole("ORGANIZER"), uploadLimiter, express.raw({ type: ["image/jpeg", "image/png", "image/webp"], limit: MAX_IMAGE_BYTES }), wrap(async (req, res) => {
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw badRequest("IMAGE_INVALID", "Aucune image reçue (Content-Type image/jpeg, image/png ou image/webp).");
    res.status(201).json({ url: await storeImage(me(req).id, req.body) });
  }));
  r.get("/images/:id", wrap(async (req, res) => {
    const row = await prisma.image.findUnique({ where: { id: cuid.parse(req.params.id) } });
    if (!row) throw notFound("Image introuvable.");
    res.set({
      "Content-Type": row.mime, "X-Content-Type-Options": "nosniff", "Cache-Control": "public, max-age=31536000, immutable",
      "Cross-Origin-Resource-Policy": "cross-origin", "Content-Security-Policy": "default-src 'none'; sandbox", "Content-Disposition": "inline",
    });
    res.send(row.bytes);
  }));
  return r;
}
