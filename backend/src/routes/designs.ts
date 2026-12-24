import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { conflict, notFound, wrap } from "../lib/errors.js";
import { slugId, cuid } from "../lib/validators.js";
import { me, requireRole } from "../middleware/auth.js";
import { audit } from "../lib/audit.js";
import { normalizeImage } from "../services/images.js";
import { isEnded } from "../services/rules.js";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const Design = z.object({
  color: hex, pattern: z.enum(["vagues", "cercles", "rayures", "aucun"]), label: z.string().trim().max(28).default(""), showPrice: z.boolean().default(true),
  image: z.string().max(700_000).nullable().optional(), imageTint: z.enum(["none", "dark", "color"]).default("none"),
  stubMode: z.enum(["photo", "color", "image2"]).default("color"), stubImage: z.string().max(700_000).nullable().optional(),
}).strict();
const Body = z.object({ mode: z.enum(["ALL", "PER_TYPE"]), all: Design.optional(), byType: z.record(cuid, Design).optional() }).strict();
type D = z.infer<typeof Design>;

const dto = (d: { color: string; pattern: string; label: string; showPrice: boolean; imageUrl: string | null; imageTint: string; stubMode: string; stubImageUrl: string | null }) =>
  ({ color: d.color, pattern: d.pattern, label: d.label, showPrice: d.showPrice, image: d.imageUrl, imageTint: d.imageTint, stubMode: d.stubMode, stubImage: d.stubImageUrl });

/**
 * Design des billets. Chaque enregistrement crée une NOUVELLE version : les billets déjà vendus gardent
 * le design qu'ils avaient à l'achat (Ticket.designId), seuls les billets futurs prennent le nouveau.
 */
export function designRoutes() {
  const r = Router();
  r.use("/organizer/events/:id/design", requireRole("ORGANIZER"));
  const owned = async (id: string, uid: string) => { const e = await prisma.event.findUnique({ where: { id }, include: { ticketTypes: { select: { id: true, designId: true } } } }); if (!e || e.organizerId !== uid) throw notFound("Événement introuvable."); return e; };

  r.get("/organizer/events/:id/design", wrap(async (req, res) => {
    const e = await owned(slugId.parse(req.params.id), me(req).id);
    const current = await prisma.ticketDesign.findMany({ where: { eventId: e.id, isCurrent: true } });
    const byId = new Map(current.map((d) => [d.id, d]));
    const typeDesigns = Object.fromEntries(e.ticketTypes.filter((t) => t.designId && byId.has(t.designId)).map((t) => [t.id, dto(byId.get(t.designId!)!)]));
    const usedByType = new Set(e.ticketTypes.map((t) => t.designId).filter(Boolean));
    const all = current.find((d) => !usedByType.has(d.id));
    res.json({ mode: e.designMode, all: all ? dto(all) : null, byType: typeDesigns });
  }));

  r.put("/organizer/events/:id/design", wrap(async (req, res) => {
    const u = me(req); const b = Body.parse(req.body);
    const e = await owned(slugId.parse(req.params.id), u.id);
    if (isEnded(e.startsAt) || e.status === "CANCELLED") throw conflict("EVENT_ENDED", "Cet événement ne peut plus être modifié.");
    const typeIds = new Set(e.ticketTypes.map((t) => t.id));
    for (const k of Object.keys(b.byType ?? {})) if (!typeIds.has(k)) throw notFound("Catégorie introuvable.");
    // Images : converties/validées AVANT d'ouvrir la transaction (traitement lourd hors transaction).
    const prep = async (d: D) => ({ ...d, imageUrl: await normalizeImage(u.id, d.image), stubImageUrl: await normalizeImage(u.id, d.stubImage) });
    const all = b.all ? await prep(b.all) : null;
    const byType = Object.fromEntries(await Promise.all(Object.entries(b.byType ?? {}).map(async ([k, d]) => [k, await prep(d)] as const)));
    const create = (d: NonNullable<typeof all>) => prisma.ticketDesign.create({ data: { eventId: e.id, color: d.color.toLowerCase(), pattern: d.pattern, label: d.label, showPrice: d.showPrice, imageUrl: d.imageUrl, imageTint: d.imageTint, stubMode: d.stubMode, stubImageUrl: d.stubImageUrl } });
    await prisma.$transaction(async (tx) => {
      await tx.ticketDesign.updateMany({ where: { eventId: e.id, isCurrent: true }, data: { isCurrent: false } });
      await tx.ticketType.updateMany({ where: { eventId: e.id }, data: { designId: null } });
      await tx.event.update({ where: { id: e.id }, data: { designMode: b.mode } });
      if (all) await tx.ticketDesign.create({ data: { eventId: e.id, color: all.color.toLowerCase(), pattern: all.pattern, label: all.label, showPrice: all.showPrice, imageUrl: all.imageUrl, imageTint: all.imageTint, stubMode: all.stubMode, stubImageUrl: all.stubImageUrl } });
      for (const [typeId, d] of Object.entries(byType)) {
        const row = await tx.ticketDesign.create({ data: { eventId: e.id, color: d.color.toLowerCase(), pattern: d.pattern, label: d.label, showPrice: d.showPrice, imageUrl: d.imageUrl, imageTint: d.imageTint, stubMode: d.stubMode, stubImageUrl: d.stubImageUrl } });
        await tx.ticketType.update({ where: { id: typeId }, data: { designId: row.id } });
      }
    });
    void create;
    await audit(req, u, "Design des billets modifié", e.title);
    res.json({ ok: true });
  }));
  return r;
}
