import { Router } from "express";
import { z } from "zod";
import type { Event, TicketType, User } from "../generated/prisma/client.js";
import { prisma } from "../db.js";
import { AppError, badRequest, conflict, notFound, wrap } from "../lib/errors.js";
import { email, phone, slugId } from "../lib/validators.js";
import { audit } from "../lib/audit.js";
import { normalizeImage } from "../services/images.js";
import { me, requireRole } from "../middleware/auth.js";
import type { Notifier } from "../services/notify.js";
import { T } from "../lib/mail-templates.js";
import { editLock, eventId as newEventId, holdingByType, isEnded, saleOpen, slugify } from "../services/rules.js";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const imageIn = z.string().max(700_000); // data URL du navigateur ou URL d'une image KiffEvent ; convertie par normalizeImage
const TypeIn = z.object({
  id: z.string().min(10).max(40).optional(),
  name: z.string().trim().min(2).max(40),
  description: z.string().trim().max(200).optional(),
  price: z.number().int().min(0).max(5_000_000),
  places: z.number().int().min(1).max(100_000),
  color: hex.optional(),
}).strict();
const base = {
  title: z.string().trim().min(3).max(120),
  type: z.string().trim().min(2).max(40),
  category: z.string().trim().min(2).max(40),
  description: z.string().trim().min(10).max(5000),
  startsAt: z.string().datetime({ offset: true }).transform((s) => new Date(s)),
  place: z.string().trim().min(2).max(120),
  city: z.string().trim().max(60).optional(),
  imageUrl: imageIn.optional().nullable(),
  contactEmail: email,
  contactPhone: phone,
  ticketTypes: z.array(TypeIn).min(1, "Ajoutez au moins une catégorie de billet.").max(10),
};
const uniqueNames = (t: { name: string }[]) => new Set(t.map((x) => x.name.trim().toLowerCase())).size === t.length;
const CreateIn = z.object({ ...base, submit: z.boolean().optional() }).strict().refine((b) => uniqueNames(b.ticketTypes), { message: "Les catégories de billets doivent avoir des noms différents.", path: ["ticketTypes"] });
const PatchIn = z.object(base).partial().strict();

type EventWith = Event & { ticketTypes: TicketType[]; organizer: Pick<User, "name" | "company" | "verified"> };
export function eventDto(e: EventWith, held: Record<string, number>, priv = false) {
  return {
    id: e.id, title: e.title, type: e.type, category: e.category, description: e.description, startsAt: e.startsAt, place: e.place, city: e.city,
    imageUrl: e.imageUrl, contactEmail: e.contactEmail, contactPhone: e.contactPhone,
    organizer: { name: e.organizer.company ?? e.organizer.name, verified: e.organizer.verified },
    ticketTypes: e.ticketTypes.map((t) => ({ id: t.id, slug: t.slug, name: t.name, description: t.description, price: t.price, places: t.places, color: t.color, remaining: Math.max(0, t.places - (held[t.id] ?? 0)) })),
    ended: isEnded(e.startsAt), saleOpen: saleOpen(e),
    ...(priv ? { createdAt: e.createdAt, reviewedAt: e.reviewedAt, status: e.status, reviewStatus: e.reviewStatus, rejectReason: e.rejectReason, lastModifiedAt: e.lastModifiedAt, organizerId: e.organizerId, editLockedUntil: editLock(e) } : {}),
  };
}
const include = { ticketTypes: { orderBy: { price: "asc" as const } }, organizer: { select: { name: true, company: true, verified: true } } };

export async function loadOwned(id: string, userId: string) {
  const e = await prisma.event.findUnique({ where: { id }, include });
  if (!e || e.organizerId !== userId) throw notFound("Événement introuvable."); // 404 (pas 403) : on ne révèle pas l'existence
  return e;
}
const ensureFuture = (d: Date) => { if (d.getTime() <= Date.now() + 60_000) throw badRequest("INVALID_DATE", "La date de l'événement doit être dans le futur."); };

export function eventRoutes({ notify }: { notify: Notifier }) {
  const r = Router();

  // ---------- Public ----------
  r.get("/events", wrap(async (req, res) => {
    const q = z.object({ cat: z.string().max(40).optional(), q: z.string().max(80).optional(), city: z.string().max(60).optional(), sort: z.enum(["date", "recent"]).default("date"), include: z.enum(["ended"]).optional(), page: z.coerce.number().int().min(1).max(500).default(1), limit: z.coerce.number().int().min(1).max(50).default(24) }).parse(req.query);
    const where = {
      status: "PUBLISHED" as const, reviewStatus: "APPROVED" as const,
      ...(q.include === "ended" ? {} : { startsAt: { gt: new Date(Date.now() - 8 * 3600e3) } }),
      ...(q.cat ? { category: q.cat } : {}), ...(q.city ? { city: { contains: q.city, mode: "insensitive" as const } } : {}),
      ...(q.q ? { OR: [{ title: { contains: q.q, mode: "insensitive" as const } }, { place: { contains: q.q, mode: "insensitive" as const } }, { category: { contains: q.q, mode: "insensitive" as const } }] } : {}),
    };
    const [total, rows] = await Promise.all([
      prisma.event.count({ where }),
      prisma.event.findMany({ where, include, orderBy: q.sort === "recent" ? { createdAt: "desc" } : { startsAt: "asc" }, skip: (q.page - 1) * q.limit, take: q.limit }),
    ]);
    const held = await Promise.all(rows.map((e) => holdingByType(e.id)));
    res.json({ total, page: q.page, limit: q.limit, events: rows.map((e, i) => eventDto(e, held[i])) });
  }));

  r.get("/events/:id", wrap(async (req, res) => {
    const id = slugId.parse(req.params.id);
    const e = await prisma.event.findUnique({ where: { id }, include });
    const u = req.user;
    const isPublic = e && e.status !== "DRAFT" && e.reviewStatus === "APPROVED" && e.status !== "CANCELLED";
    const privileged = e && u && (u.role === "ADMIN" || u.id === e.organizerId);
    if (!e || (!isPublic && !privileged)) throw notFound("Événement introuvable.");
    res.json({ event: eventDto(e, await holdingByType(e.id), !!privileged) });
  }));

  // ---------- Organisateur ----------
  const org = Router();
  org.use(requireRole("ORGANIZER"));

  org.get("/events", wrap(async (req, res) => {
    const rows = await prisma.event.findMany({ where: { organizerId: me(req).id }, include, orderBy: { createdAt: "desc" } });
    const ids = rows.map((e) => e.id);
    const [sold, used, rev] = await Promise.all([
      prisma.ticket.groupBy({ by: ["eventId"], where: { eventId: { in: ids }, status: { in: ["VALID", "USED"] } }, _count: { _all: true } }),
      prisma.ticket.groupBy({ by: ["eventId"], where: { eventId: { in: ids }, status: "USED" }, _count: { _all: true } }),
      prisma.$queryRaw<{ eventId: string; revenue: number }[]>`SELECT t."eventId", COALESCE(SUM(p.amount),0)::int AS revenue FROM "Payment" p JOIN "Ticket" t ON t.id = p."ticketId" WHERE p.status = 'SUCCESS' AND t."eventId" = ANY(${ids}) GROUP BY t."eventId"`,
    ]);
    const m = (a: { eventId: string; _count: { _all: number } }[]) => Object.fromEntries(a.map((x) => [x.eventId, x._count._all]));
    const S = m(sold), U = m(used), R = Object.fromEntries(rev.map((x) => [x.eventId, x.revenue]));
    res.json({ events: await Promise.all(rows.map(async (e) => ({ ...eventDto(e, await holdingByType(e.id), true), sold: S[e.id] ?? 0, used: U[e.id] ?? 0, revenue: R[e.id] ?? 0 }))) });
  }));

  org.post("/events", wrap(async (req, res) => {
    const b = CreateIn.parse(req.body);
    ensureFuture(b.startsAt);
    const u = me(req);
    const image = await normalizeImage(u.id, b.imageUrl);
    let id = newEventId(b.title);
    for (let i = 0; i < 3 && (await prisma.event.findUnique({ where: { id } })); i++) id = newEventId(b.title);
    const slugs = new Set<string>();
    const e = await prisma.event.create({
      data: {
        id, organizerId: u.id, title: b.title, type: b.type, category: b.category, description: b.description, startsAt: b.startsAt, place: b.place, city: b.city,
        imageUrl: image, contactEmail: b.contactEmail, contactPhone: b.contactPhone,
        status: b.submit ? "PUBLISHED" : "DRAFT", reviewStatus: b.submit ? "PENDING" : "NONE",
        ticketTypes: { create: b.ticketTypes.map((t) => { let s = slugify(t.name), k = 2; while (slugs.has(s)) s = `${slugify(t.name)}-${k++}`; slugs.add(s); return { slug: s, name: t.name, description: t.description, price: t.price, places: t.places, color: t.color }; }) },
      },
      include,
    });
    await audit(req, u, b.submit ? "Événement soumis" : "Événement créé", e.title);
    res.status(201).json({ event: eventDto(e, {}, true) });
  }));

  org.patch("/events/:id", wrap(async (req, res) => {
    const u = me(req);
    const cur = await loadOwned(slugId.parse(req.params.id), u.id);
    const b = PatchIn.parse(req.body);
    if (cur.status === "CANCELLED") throw conflict("EVENT_CANCELLED", "Cet événement est annulé.");
    if (isEnded(cur.startsAt)) throw conflict("EVENT_ENDED", "Cet événement est terminé : il ne peut plus être modifié.");
    const until = editLock(cur);
    if (until) throw conflict("EDIT_LOCKED", `Cet événement a été modifié récemment. Une nouvelle modification sera possible le ${until.toLocaleDateString("fr-FR")}.`, { until });
    if (b.startsAt && b.startsAt.getTime() !== cur.startsAt.getTime()) ensureFuture(b.startsAt);
    if (b.ticketTypes && !uniqueNames(b.ticketTypes)) throw badRequest("INVALID_INPUT", "Les catégories de billets doivent avoir des noms différents.");

    if (b.imageUrl !== undefined) b.imageUrl = await normalizeImage(u.id, b.imageUrl);
    const held = await holdingByType(cur.id);
    const { ticketTypes, ...fields } = b;
    const changed = Object.entries(fields).some(([k, v]) => {
      const old = (cur as Record<string, unknown>)[k];
      return v instanceof Date ? v.getTime() !== (old as Date).getTime() : (v ?? null) !== (old ?? null);
    });
    let typesChanged = false;
    const updated = await prisma.$transaction(async (tx) => {
      if (ticketTypes) {
        const byId = new Map(cur.ticketTypes.map((t) => [t.id, t]));
        const keep = new Set<string>();
        for (const t of ticketTypes) {
          const ex = t.id ? byId.get(t.id) : undefined;
          if (t.id && !ex) throw badRequest("INVALID_TICKET", "Catégorie de billet inconnue.");
          if (ex) {
            keep.add(ex.id);
            if (t.places < (held[ex.id] ?? 0)) throw conflict("PLACES_TOO_LOW", `« ${ex.name} » : ${held[ex.id]} billets déjà vendus ou réservés, les places ne peuvent pas être inférieures.`);
            if (ex.name !== t.name || ex.price !== t.price || ex.places !== t.places || (ex.description ?? null) !== (t.description ?? null) || (ex.color ?? null) !== (t.color ?? null)) typesChanged = true;
            await tx.ticketType.update({ where: { id: ex.id }, data: { name: t.name, description: t.description ?? null, price: t.price, places: t.places, color: t.color ?? null } });
          } else {
            typesChanged = true;
            let s = slugify(t.name), k = 2;
            while (cur.ticketTypes.some((x) => x.slug === s) || (await tx.ticketType.findFirst({ where: { eventId: cur.id, slug: s } }))) s = `${slugify(t.name)}-${k++}`;
            await tx.ticketType.create({ data: { eventId: cur.id, slug: s, name: t.name, description: t.description, price: t.price, places: t.places, color: t.color } });
          }
        }
        for (const old of cur.ticketTypes.filter((t) => !keep.has(t.id))) {
          if ((held[old.id] ?? 0) > 0 || (await tx.ticket.count({ where: { ticketTypeId: old.id } }))) throw conflict("TYPE_HAS_SALES", `« ${old.name} » a déjà des ventes : la catégorie ne peut pas être supprimée.`);
          await tx.ticketType.delete({ where: { id: old.id } });
        }
      }
      const anyChange = changed || typesChanged;
      return tx.event.update({
        where: { id: cur.id },
        data: { ...fields, imageUrl: fields.imageUrl === undefined ? undefined : fields.imageUrl, ...(anyChange && cur.reviewStatus === "APPROVED" ? { lastModifiedAt: new Date() } : {}) },
        include,
      });
    });
    await audit(req, u, "Événement modifié", updated.title);
    res.json({ event: eventDto(updated, await holdingByType(updated.id), true) });
  }));

  org.post("/events/:id/submit", wrap(async (req, res) => {
    const e = await loadOwned(slugId.parse(req.params.id), me(req).id);
    if (e.status !== "DRAFT") throw conflict("BAD_STATE", "Seul un brouillon peut être soumis.");
    ensureFuture(e.startsAt);
    const u = await prisma.event.update({ where: { id: e.id }, data: { status: "PUBLISHED", reviewStatus: "PENDING", rejectReason: null }, include });
    await audit(req, me(req), "Événement soumis", u.title);
    res.json({ event: eventDto(u, {}, true) });
  }));

  org.post("/events/:id/unpublish", wrap(async (req, res) => {
    const e = await loadOwned(slugId.parse(req.params.id), me(req).id);
    if (e.status !== "PUBLISHED") throw conflict("BAD_STATE", "Cet événement n'est pas publié.");
    if (await prisma.ticket.count({ where: { eventId: e.id, status: { in: ["PENDING", "VALID", "USED"] } } })) throw conflict("HAS_SALES", "Un événement avec des ventes ne repasse pas en brouillon : annulez-le si besoin.");
    const u = await prisma.event.update({ where: { id: e.id }, data: { status: "DRAFT", reviewStatus: "NONE" }, include });
    res.json({ event: eventDto(u, {}, true) });
  }));

  org.post("/events/:id/cancel", wrap(async (req, res) => {
    const user = me(req);
    const e = await loadOwned(slugId.parse(req.params.id), user.id);
    if (e.status === "CANCELLED") throw conflict("BAD_STATE", "Déjà annulé.");
    if (isEnded(e.startsAt)) throw conflict("EVENT_ENDED", "Un événement terminé ne peut plus être annulé.");
    // Tout est remboursé dans une seule transaction ; le remboursement réel auprès du prestataire est déclenché ensuite (voir services/payments).
    const refunded = await prisma.$transaction(async (tx) => {
      const tickets = await tx.ticket.findMany({ where: { eventId: e.id, status: { in: ["PENDING", "VALID"] } }, select: { id: true, status: true } });
      await tx.ticket.updateMany({ where: { id: { in: tickets.filter((t) => t.status === "VALID").map((t) => t.id) } }, data: { status: "REFUNDED" } });
      await tx.ticket.updateMany({ where: { id: { in: tickets.filter((t) => t.status === "PENDING").map((t) => t.id) } }, data: { status: "CANCELLED" } });
      const pays = await tx.payment.updateMany({ where: { ticketId: { in: tickets.map((t) => t.id) }, status: "SUCCESS" }, data: { status: "REFUNDED" } });
      await tx.payment.updateMany({ where: { ticketId: { in: tickets.map((t) => t.id) }, status: "PENDING" }, data: { status: "FAILED" } });
      await tx.event.update({ where: { id: e.id }, data: { status: "CANCELLED" } });
      return pays.count;
    });
    await audit(req, user, "Événement annulé", `${e.title} — ${refunded} paiements à rembourser`);
    void prisma.ticket.findMany({ where: { eventId: e.id, status: "REFUNDED" }, select: { owner: { select: { email: true } } }, distinct: ["ownerId"], take: 2000 }).then((rows) => rows.forEach((r) => void notify.send(r.owner?.email, T.eventCancelled(e.title))));
    res.json({ ok: true, refundedPayments: refunded });
  }));

  org.delete("/events/:id", wrap(async (req, res) => {
    const e = await loadOwned(slugId.parse(req.params.id), me(req).id);
    if (e.status === "PUBLISHED" && e.reviewStatus === "APPROVED") throw conflict("BAD_STATE", "Un événement publié ne se supprime pas : annulez-le.");
    if (await prisma.ticket.count({ where: { eventId: e.id } }) || await prisma.order.count({ where: { eventId: e.id } })) throw conflict("HAS_SALES", "Cet événement a des commandes : il ne peut pas être supprimé.");
    await prisma.event.delete({ where: { id: e.id } });
    res.json({ ok: true });
  }));
  r.use("/organizer", org);

  // ---------- Modération (admin) ----------
  const adm = Router();
  adm.use(requireRole("ADMIN"));
  adm.get("/events", wrap(async (req, res) => {
    const q = z.object({ review: z.enum(["PENDING", "APPROVED", "REJECTED", "NONE"]).optional(), q: z.string().max(80).optional() }).parse(req.query);
    const rows = await prisma.event.findMany({ where: { ...(q.review ? { reviewStatus: q.review } : {}), ...(q.q ? { title: { contains: q.q, mode: "insensitive" } } : {}) }, include, orderBy: { createdAt: "desc" }, take: 200 });
    res.json({ events: rows.map((e) => eventDto(e, {}, true)) });
  }));
  const act = (name: string, from: (e: Event) => boolean, data: (b: any) => Record<string, unknown>, bodySchema: z.ZodTypeAny = z.object({}).strict()) =>
    adm.post(`/events/:id/${name}`, wrap(async (req, res) => {
      const b = bodySchema.parse(req.body ?? {});
      const e = await prisma.event.findUnique({ where: { id: slugId.parse(req.params.id) } });
      if (!e) throw notFound("Événement introuvable.");
      if (!from(e)) throw conflict("BAD_STATE", "Cette action n'est pas possible dans l'état actuel de l'événement.");
      const u = await prisma.event.update({ where: { id: e.id }, data: { ...data(b), reviewedAt: new Date(), reviewedById: me(req).id }, include });
      await audit(req, me(req), `Modération : ${name}`, e.title);
      if (name === "approve") void notify.toUser(e.organizerId, T.eventReview(true, e.title));
      if (name === "reject") void notify.toUser(e.organizerId, T.eventReview(false, e.title, (b as { reason?: string }).reason));
      res.json({ event: eventDto(u, {}, true) });
    }));
  act("approve", (e) => e.status === "PUBLISHED" && e.reviewStatus === "PENDING", () => ({ reviewStatus: "APPROVED", rejectReason: null }));
  act("reject", (e) => e.status === "PUBLISHED" && e.reviewStatus === "PENDING", (b) => ({ reviewStatus: "REJECTED", status: "DRAFT", rejectReason: b.reason }), z.object({ reason: z.string().trim().min(5).max(500) }).strict());
  act("suspend", (e) => e.status === "PUBLISHED" && e.reviewStatus === "APPROVED", () => ({ status: "SUSPENDED" }));
  act("resume", (e) => e.status === "SUSPENDED", () => ({ status: "PUBLISHED" }));
  r.use("/admin", adm);
  return r;
}
