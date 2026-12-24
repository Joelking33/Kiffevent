import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { audit } from "../lib/audit.js";
import { badRequest, conflict, notFound, wrap, AppError } from "../lib/errors.js";
import { newStaffCode, qrSignature, randomToken, safeEqual, staffCodeHmac } from "../lib/crypto.js";
import { personName, slugId, cuid } from "../lib/validators.js";
import { createSession, me, requireRole } from "../middleware/auth.js";
import { staffAccessLimiter } from "../middleware/security.js";
import { isEnded } from "../services/rules.js";

const BAD = () => new AppError(401, "STAFF_ACCESS", "Lien ou identifiant invalide."); // même message quelle que soit la cause

export function staffRoutes() {
  const r = Router();

  // ---- Accès staff : lien de l'événement (secret 128 bits) + identifiant personnel.
  r.post("/staff/access", staffAccessLimiter, wrap(async (req, res) => {
    const b = z.object({ token: z.string().min(16).max(64), code: z.string().min(4).max(20) }).strict().parse(req.body);
    const link = await prisma.staffLink.findUnique({ where: { token: b.token }, include: { event: true } });
    const user = await prisma.user.findUnique({ where: { staffCodeHmac: staffCodeHmac(b.code) }, include: { assignments: true } });
    if (!link || !user || user.role !== "STAFF" || user.status !== "ACTIVE" || user.deletedAt || !user.assignments.some((a) => a.eventId === link.eventId) || link.event.status === "CANCELLED") {
      await audit(req, null, "Accès staff refusé", "tentative invalide", false);
      throw BAD();
    }
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await createSession(req, res, user);
    res.json({ user: { id: user.id, name: user.name, role: "STAFF", staffRole: user.staffRole }, event: { id: link.event.id, title: link.event.title, startsAt: link.event.startsAt } });
  }));

  // ---- Côté scan (staff, ou organisateur propriétaire)
  const scanners = requireRole("STAFF", "ORGANIZER");
  r.get("/staff/events", scanners, wrap(async (req, res) => {
    const u = me(req);
    const events = await prisma.event.findMany({
      where: u.role === "STAFF" ? { assignments: { some: { staffId: u.id } }, status: "PUBLISHED" } : { organizerId: u.id, status: "PUBLISHED" },
      select: { id: true, title: true, startsAt: true, place: true }, orderBy: { startsAt: "asc" },
    });
    const out = await Promise.all(events.map(async (e) => ({ ...e, total: await prisma.ticket.count({ where: { eventId: e.id, status: { in: ["VALID", "USED"] } } }), scanned: await prisma.ticket.count({ where: { eventId: e.id, status: "USED" } }) })));
    res.json({ events: out });
  }));

  r.post("/staff/scan", scanners, wrap(async (req, res) => {
    const b = z.object({ eventId: slugId, qr: z.string().min(10).max(80) }).strict().parse(req.body); const u = me(req);
    const ev = await prisma.event.findUnique({ where: { id: b.eventId }, include: { assignments: { where: { staffId: u.id } } } });
    const allowed = ev && (u.role === "STAFF" ? ev.assignments.length > 0 : ev.organizerId === u.id);
    if (!ev || !allowed) throw notFound("Événement introuvable.");
    const refuse = (code: string, message: string, extra: object = {}) => res.status(200).json({ result: "REFUSED", code, message, ...extra });
    const m = /^(KEV-\d{8}-\d{4,})\.([0-9a-f]{20})$/.exec(b.qr.trim());
    if (!m) return refuse("INVALID", "QR code non reconnu.");
    const t = await prisma.ticket.findUnique({ where: { number: m[1] }, include: { ticketType: true } });
    // Signature vérifiée AVANT de dire quoi que ce soit : un numéro deviné ne permet pas de sonder les billets.
    if (!t || !safeEqual(m[2], qrSignature(t.number, t.qrSecret))) return refuse("INVALID", "QR code non reconnu.");
    if (t.eventId !== ev.id) return refuse("WRONG_EVENT", "Ce billet est pour un autre événement.");
    if (ev.status !== "PUBLISHED") return refuse("EVENT_CLOSED", "Événement non actif.");
    if (t.status === "USED") return refuse("ALREADY_USED", "Billet déjà utilisé.", { usedAt: t.usedAt });
    if (t.status !== "VALID") return refuse("NOT_VALID", "Billet non valide (remboursé ou non payé).");
    // Passage atomique : si deux scans arrivent ensemble, un seul gagne.
    const n = await prisma.ticket.updateMany({ where: { id: t.id, status: "VALID" }, data: { status: "USED", usedAt: new Date(), usedById: u.id } });
    if (!n.count) { const cur = await prisma.ticket.findUnique({ where: { id: t.id } }); return refuse("ALREADY_USED", "Billet déjà utilisé.", { usedAt: cur?.usedAt }); }
    res.json({ result: "OK", ticket: { number: t.number, participantName: t.participantName, ticketType: t.ticketType.name } });
  }));

  // ---- Gestion du staff par l'organisateur
  const org = Router(); org.use(requireRole("ORGANIZER"));
  const owned = async (id: string, orgId: string) => { const e = await prisma.event.findUnique({ where: { id } }); if (!e || e.organizerId !== orgId) throw notFound("Événement introuvable."); return e; };
  const eventIdsOk = async (ids: string[], orgId: string) => { const n = await prisma.event.count({ where: { id: { in: ids }, organizerId: orgId } }); if (n !== new Set(ids).size) throw badRequest("INVALID_EVENT", "Événement invalide."); };
  const staffDto = (s: any) => ({ id: s.id, name: s.name, staffRole: s.staffRole, status: s.status, eventIds: s.assignments.map((a: any) => a.eventId) });

  org.get("/staff", wrap(async (req, res) => {
    const rows = await prisma.user.findMany({ where: { role: "STAFF", organizerId: me(req).id, deletedAt: null }, include: { assignments: true }, orderBy: { createdAt: "desc" } });
    res.json({ staff: rows.map(staffDto) });
  }));
  org.post("/staff", wrap(async (req, res) => {
    const b = z.object({ name: personName, staffRole: z.string().trim().min(2).max(40).default("Contrôleur"), eventIds: z.array(slugId).min(1).max(20) }).strict().parse(req.body); const u = me(req);
    await eventIdsOk(b.eventIds, u.id);
    const code = newStaffCode();
    const s = await prisma.user.create({
      data: { name: b.name, email: `staff-${randomToken(8).toLowerCase()}@staff.invalid`, role: "STAFF", provider: "staff", staffRole: b.staffRole, organizerId: u.id, staffCodeHmac: staffCodeHmac(code), assignments: { create: [...new Set(b.eventIds)].map((eventId) => ({ eventId })) } },
      include: { assignments: true },
    });
    await audit(req, u, "Staff créé", s.name);
    res.status(201).json({ staff: staffDto(s), code }); // le code n'est montré qu'ici ; seul son HMAC est conservé
  }));
  const mine = async (id: string, orgId: string) => { const s = await prisma.user.findUnique({ where: { id }, include: { assignments: true } }); if (!s || s.role !== "STAFF" || s.organizerId !== orgId || s.deletedAt) throw notFound("Membre introuvable."); return s; };
  org.patch("/staff/:id", wrap(async (req, res) => {
    const b = z.object({ name: personName.optional(), eventIds: z.array(slugId).min(1).max(20).optional(), status: z.enum(["ACTIVE", "SUSPENDED"]).optional(), staffRole: z.string().trim().min(2).max(40).optional() }).strict().parse(req.body); const u = me(req);
    const s = await mine(cuid.parse(req.params.id), u.id);
    if (b.eventIds) await eventIdsOk(b.eventIds, u.id);
    await prisma.$transaction(async (tx) => {
      if (b.eventIds) { await tx.staffAssignment.deleteMany({ where: { staffId: s.id } }); await tx.staffAssignment.createMany({ data: [...new Set(b.eventIds)].map((eventId) => ({ staffId: s.id, eventId })) }); }
      await tx.user.update({ where: { id: s.id }, data: { name: b.name, status: b.status, staffRole: b.staffRole, ...(b.status === "SUSPENDED" ? { sessionVersion: { increment: 1 } } : {}) } });
    });
    res.json({ staff: staffDto(await mine(s.id, u.id)) });
  }));
  org.post("/staff/:id/reset-code", wrap(async (req, res) => {
    const u = me(req); const s = await mine(cuid.parse(req.params.id), u.id);
    const code = newStaffCode();
    await prisma.user.update({ where: { id: s.id }, data: { staffCodeHmac: staffCodeHmac(code), sessionVersion: { increment: 1 } } });
    await audit(req, u, "Code staff renouvelé", s.name);
    res.json({ code });
  }));
  org.delete("/staff/:id", wrap(async (req, res) => {
    const u = me(req); const s = await mine(cuid.parse(req.params.id), u.id);
    await prisma.$transaction([prisma.staffAssignment.deleteMany({ where: { staffId: s.id } }), prisma.session.deleteMany({ where: { userId: s.id } }), prisma.user.update({ where: { id: s.id }, data: { deletedAt: new Date(), status: "SUSPENDED", staffCodeHmac: null, name: "Staff supprimé" } })]);
    res.json({ ok: true });
  }));
  org.post("/events/:id/staff-link", wrap(async (req, res) => {
    const e = await owned(slugId.parse(req.params.id), me(req).id);
    const token = randomToken(16);
    await prisma.staffLink.upsert({ where: { eventId: e.id }, create: { eventId: e.id, token }, update: { token, createdAt: new Date() } });
    res.json({ token, path: `/staff/acces.html?t=${token}` }); // régénérer invalide l'ancien lien
  }));
  r.use("/organizer", org);
  return r;
}
export { conflict, isEnded };
