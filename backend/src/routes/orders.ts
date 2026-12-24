import { Router } from "express";
import { z } from "zod";
import { isProd } from "../config.js";
import { prisma } from "../db.js";
import { audit } from "../lib/audit.js";
import { badRequest, conflict, forbidden, notFound, wrap, AppError } from "../lib/errors.js";
import { randomToken, qrPayload } from "../lib/crypto.js";
import type { Notifier } from "../services/notify.js";
import { email, personName, optionalPhone, cuid, slugId } from "../lib/validators.js";
import { me, requireRole } from "../middleware/auth.js";
import { orderLimiter } from "../middleware/security.js";
import { createOrder } from "../services/orders.js";
import { WebhookBody, applyPaymentEvent, mockProvider, sign, verifySignature } from "../services/payments.js";
import { isEnded } from "../services/rules.js";

const ticketDto = (t: any, withQr: boolean) => ({
  id: t.id, number: t.number, status: t.status, participantName: t.participantName, price: t.price, usedAt: t.usedAt,
  event: t.event && { id: t.event.id, title: t.event.title, startsAt: t.event.startsAt, place: t.event.place, city: t.event.city, imageUrl: t.event.imageUrl, status: t.event.status },
  ticketType: t.ticketType && { id: t.ticketType.id, name: t.ticketType.name, color: t.ticketType.color },
  design: t.design && { color: t.design.color, pattern: t.design.pattern, label: t.design.label, showPrice: t.design.showPrice, imageUrl: t.design.imageUrl, imageTint: t.design.imageTint, stubMode: t.design.stubMode, stubImageUrl: t.design.stubImageUrl },
  qr: withQr && t.status === "VALID" ? qrPayload(t.number, t.qrSecret) : null, // le QR n'existe que pour un billet payé et valide
});
const tInclude = { event: true, ticketType: true, design: true } as const;
const orderDto = (o: any) => ({ number: o.number, status: o.status, method: o.method, subtotal: o.subtotal, discount: o.discount, serviceFee: o.serviceFee, methodFee: o.methodFee, total: o.total, promoCode: o.promoCode, expiresAt: o.expiresAt, createdAt: o.createdAt, tickets: o.tickets?.map((t: any) => ticketDto(t, true)) });

const OrderIn = z.object({
  eventId: slugId,
  items: z.array(z.object({ ticketTypeId: cuid, quantity: z.number().int().min(1).max(10), participants: z.array(personName.or(z.string().trim().min(2).max(80))).max(10).optional() }).strict()).min(1).max(10),
  method: z.enum(["WAVE", "ORANGE_MONEY", "MTN_MOMO", "MOOV_MONEY", "CARD", "FREE"]),
  promoCode: z.string().trim().min(2).max(30).optional(),
  buyerPhone: optionalPhone,
}).strict();

export function orderRoutes({ notify }: { notify: Notifier }) {
  const r = Router();

  r.post("/orders", requireRole("CLIENT"), orderLimiter, wrap(async (req, res) => {
    const b = OrderIn.parse(req.body); const u = me(req);
    const order = await createOrder({ userId: u.id, buyerName: u.name, buyerEmail: u.email, buyerPhone: b.buyerPhone ?? u.phone, eventId: b.eventId, method: b.method, promoCode: b.promoCode, items: b.items });
    let pay: { providerRef: string; paymentUrl?: string } | null = null;
    if (order.status === "PENDING") pay = await mockProvider.initiate({ orderNumber: order.number, amount: order.total, method: order.method, buyerPhone: b.buyerPhone ?? u.phone });
    else void notify.orderConfirmed(order.number);
    res.status(201).json({ order: orderDto(order), payment: pay });
  }));

  // Aperçu d'un code promo AVANT la commande (le serveur reste seul juge à la création de la commande).
  r.post("/events/:id/promo-check", requireRole("CLIENT"), orderLimiter, wrap(async (req, res) => {
    const { code } = z.object({ code: z.string().trim().min(2).max(30) }).strict().parse(req.body);
    const p = await prisma.promoCode.findUnique({ where: { eventId_code: { eventId: slugId.parse(req.params.id), code: code.toUpperCase() } } });
    if (!p || (p.expiresAt && p.expiresAt < new Date()) || (p.maxUses !== null && p.uses >= p.maxUses)) throw badRequest("PROMO_INVALID", "Code promo invalide ou expiré.");
    res.json({ code: p.code, pct: p.pct });
  }));
  r.get("/me/refund-requests", requireRole("CLIENT"), wrap(async (req, res) => {
    const rows = await prisma.refundRequest.findMany({ where: { userId: me(req).id }, orderBy: { createdAt: "desc" }, take: 100, include: { ticket: { select: { id: true, number: true } } } });
    res.json({ refundRequests: rows.map((x) => ({ id: x.id, ticketId: x.ticket.id, ticket: x.ticket.number, status: x.status, reason: x.reason, createdAt: x.createdAt })) });
  }));
  r.get("/me/orders", requireRole("CLIENT"), wrap(async (req, res) => {
    const rows = await prisma.order.findMany({ where: { userId: me(req).id }, orderBy: { createdAt: "desc" }, take: 100, include: { tickets: { include: tInclude } } });
    res.json({ orders: rows.map(orderDto) });
  }));
  r.get("/orders/:number", requireRole("CLIENT"), wrap(async (req, res) => {
    const o = await prisma.order.findUnique({ where: { number: z.string().regex(/^KE\d{8}-\d{4,}$/).parse(req.params.number) }, include: { tickets: { include: tInclude } } });
    if (!o || o.userId !== me(req).id) throw notFound("Commande introuvable.");
    res.json({ order: orderDto(o) });
  }));

  r.get("/me/tickets", requireRole("CLIENT"), wrap(async (req, res) => {
    const rows = await prisma.ticket.findMany({ where: { ownerId: me(req).id, status: { in: ["VALID", "USED", "REFUNDED"] } }, include: tInclude, orderBy: { createdAt: "desc" }, take: 200 });
    res.json({ tickets: rows.map((t) => ticketDto(t, true)) });
  }));
  const own = async (id: string, userId: string) => {
    const t = await prisma.ticket.findUnique({ where: { id }, include: tInclude });
    if (!t || t.ownerId !== userId) throw notFound("Billet introuvable."); // 404 : on ne révèle pas l'existence
    return t;
  };
  r.get("/tickets/:id", requireRole("CLIENT"), wrap(async (req, res) => res.json({ ticket: ticketDto(await own(cuid.parse(req.params.id), me(req).id), true) })));

  r.post("/tickets/:id/transfer", requireRole("CLIENT"), wrap(async (req, res) => {
    const { email: to } = z.object({ email }).strict().parse(req.body); const u = me(req);
    const t = await own(cuid.parse(req.params.id), u.id);
    const dest = await prisma.user.findUnique({ where: { email: to } });
    if (!dest || dest.role !== "CLIENT" || dest.status !== "ACTIVE" || dest.deletedAt) throw badRequest("RECIPIENT", "Aucun compte client KiffEvent avec cet e-mail.");
    if (dest.id === u.id) throw badRequest("RECIPIENT", "Ce billet est déjà à vous.");
    if (t.status !== "VALID" || isEnded(t.event.startsAt)) throw conflict("NOT_TRANSFERABLE", "Ce billet ne peut plus être transféré.");
    // Le secret du QR change : l'ancien QR (capture d'écran de l'ancien propriétaire) ne sera plus accepté.
    const n = await prisma.ticket.updateMany({ where: { id: t.id, ownerId: u.id, status: "VALID" }, data: { ownerId: dest.id, participantName: dest.name, qrSecret: randomToken(16) } });
    if (!n.count) throw conflict("NOT_TRANSFERABLE", "Ce billet ne peut plus être transféré.");
    await audit(req, u, "Billet transféré", t.number);
    res.json({ ok: true });
  }));

  r.post("/tickets/:id/refund-request", requireRole("CLIENT"), wrap(async (req, res) => {
    const { reason } = z.object({ reason: z.string().trim().min(5).max(500) }).strict().parse(req.body); const u = me(req);
    const t = await own(cuid.parse(req.params.id), u.id);
    if (t.status !== "VALID" || isEnded(t.event.startsAt)) throw conflict("NOT_REFUNDABLE", "Ce billet n'est pas remboursable.");
    if (await prisma.refundRequest.count({ where: { ticketId: t.id, status: "PENDING" } })) throw conflict("ALREADY_REQUESTED", "Une demande est déjà en cours.");
    await prisma.refundRequest.create({ data: { ticketId: t.id, userId: u.id, reason } });
    res.status(201).json({ ok: true });
  }));

  // ---- Webhook du prestataire : authentifié par signature HMAC + horodatage, jamais par cookie.
  r.post("/payments/webhook", wrap(async (req, res) => {
    if (!verifySignature(req.get("x-ke-timestamp"), req.get("x-ke-signature"), (req as any).rawBody)) throw new AppError(401, "BAD_SIGNATURE", "Signature invalide.");
    const parsed = WebhookBody.parse(req.body);
    const out = await applyPaymentEvent(parsed);
    if (out.status === "confirmed") void notify.orderConfirmed(parsed.orderNumber);
    res.json(out);
  }));

  // ---- Simulation (développement uniquement) : fabrique un webhook signé, exactement comme le ferait le prestataire.
  if (!isProd) {
    r.post("/payments/dev/simulate", requireRole("CLIENT"), wrap(async (req, res) => {
      const b = z.object({ orderNumber: z.string(), outcome: z.enum(["success", "failed"]) }).strict().parse(req.body);
      const o = await prisma.order.findUnique({ where: { number: b.orderNumber } });
      if (!o || o.userId !== me(req).id) throw forbidden();
      const out = await applyPaymentEvent({ eventId: "sim-" + randomToken(8), type: b.outcome === "success" ? "payment.succeeded" : "payment.failed", orderNumber: o.number, amount: o.total });
      if (out.status === "confirmed") void notify.orderConfirmed(o.number);
      res.json(out);
    }));
  }
  return r;
}
export { sign };
