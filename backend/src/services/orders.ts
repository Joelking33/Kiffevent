import { randomInt } from "node:crypto";
import { prisma, type Tx } from "../db.js";
import { AppError, badRequest, conflict, notFound } from "../lib/errors.js";
import { randomToken } from "../lib/crypto.js";
import { HOLDING, MAX_PER_ORDER, MAX_PER_TYPE, RESERVATION_MS, commissionRate, saleOpen } from "./rules.js";
import type { PayMethod } from "../generated/prisma/client.js";

export const dayKey = (d = new Date()) => d.toISOString().slice(0, 10).replace(/-/g, "");
const round500 = (n: number) => Math.round(n / 500) * 500;
export const SERVICE_FEE_RATE = 0.05, CARD_FEE = 300;

/** Calcul des montants — toujours refait côté serveur, jamais lu depuis le navigateur. */
export function price(unit: number[], promoPct: number, method: PayMethod) {
  const subtotal = unit.reduce((a, b) => a + b, 0);
  const discount = Math.floor((subtotal * promoPct) / 100);
  const after = subtotal - discount;
  // La remise est répartie sur les billets (au prorata, le reste sur le dernier) : la commission se calcule sur le prix réellement payé.
  let left = discount;
  const net = unit.map((p, i) => {
    const part = i === unit.length - 1 ? left : Math.min(left, subtotal ? Math.floor((p * discount) / subtotal) : 0);
    left -= part;
    return p - part;
  });
  const serviceFee = after > 0 ? round500(after * SERVICE_FEE_RATE) : 0;
  const methodFee = after > 0 && method === "CARD" ? CARD_FEE : 0;
  return { subtotal, discount, serviceFee, methodFee, total: after + serviceFee + methodFee, net };
}

/** Prochains numéros d'une séquence journalière (atomique, sans count+1). */
async function nextSeq(tx: Tx, key: string, qty: number): Promise<number> {
  const r = await tx.$queryRaw<{ n: number }[]>`INSERT INTO "DailySequence" (day, n) VALUES (${key}, ${qty}) ON CONFLICT (day) DO UPDATE SET n = "DailySequence".n + ${qty} RETURNING n`;
  return r[0].n;
}

export interface OrderInput {
  userId: string; buyerName: string; buyerEmail: string; buyerPhone?: string | null;
  eventId: string; method: PayMethod; promoCode?: string;
  items: { ticketTypeId: string; quantity: number; participants?: string[] }[];
}

export async function createOrder(inp: OrderInput) {
  await expireOrders();
  const qty = inp.items.reduce((a, i) => a + i.quantity, 0);
  if (qty < 1) throw badRequest("EMPTY", "Choisissez au moins un billet.");
  if (qty > MAX_PER_ORDER) throw badRequest("TOO_MANY", `Maximum ${MAX_PER_ORDER} billets par commande.`);
  if (new Set(inp.items.map((i) => i.ticketTypeId)).size !== inp.items.length) throw badRequest("DUPLICATE_ITEM", "Catégorie en double dans la commande.");
  if (inp.items.some((i) => i.quantity > MAX_PER_TYPE)) throw badRequest("TOO_MANY", `Maximum ${MAX_PER_TYPE} billets par catégorie.`);

  // Un client ne peut pas bloquer le stock avec des dizaines de réservations non payées.
  if ((await prisma.order.count({ where: { userId: inp.userId, status: "PENDING" } })) >= 3) throw conflict("TOO_MANY_PENDING", "Vous avez déjà 3 commandes en attente de paiement. Payez-les ou attendez leur expiration (15 min).");
  return prisma.$transaction(async (tx) => {
    const ev = await tx.event.findUnique({ where: { id: inp.eventId }, include: { ticketTypes: true, designs: { where: { isCurrent: true }, take: 1 } } });
    if (!ev || !saleOpen(ev)) throw notFound("Événement introuvable ou vente fermée.");
    const types = new Map(ev.ticketTypes.map((t) => [t.id, t]));
    for (const it of inp.items) if (!types.has(it.ticketTypeId)) throw badRequest("INVALID_TICKET", "Catégorie de billet invalide pour cet événement.");

    // Verrou par catégorie : deux achats simultanés du dernier billet ne peuvent pas réussir tous les deux.
    const ids = inp.items.map((i) => i.ticketTypeId).sort();
    await tx.$queryRaw`SELECT id FROM "TicketType" WHERE id = ANY(${ids}) ORDER BY id FOR UPDATE`;
    const held = await tx.ticket.groupBy({ by: ["ticketTypeId"], where: { ticketTypeId: { in: ids }, status: { in: [...HOLDING] } }, _count: { _all: true } });
    const heldBy = Object.fromEntries(held.map((h) => [h.ticketTypeId, h._count._all]));
    for (const it of inp.items) {
      const t = types.get(it.ticketTypeId)!;
      const left = t.places - (heldBy[t.id] ?? 0);
      if (it.quantity > left) throw conflict("SOLD_OUT", left <= 0 ? `« ${t.name} » est complet.` : `Il ne reste que ${left} place(s) pour « ${t.name} ».`, { ticketTypeId: t.id, remaining: Math.max(0, left) });
    }

    let promoPct = 0, promoUsed: string | null = null;
    if (inp.promoCode) {
      const code = inp.promoCode.trim().toUpperCase();
      const p = await tx.promoCode.findUnique({ where: { eventId_code: { eventId: ev.id, code } } });
      if (!p || (p.expiresAt && p.expiresAt < new Date())) throw badRequest("PROMO_INVALID", "Code promo invalide ou expiré.");
      const ok = await tx.$executeRaw`UPDATE "PromoCode" SET uses = uses + 1 WHERE id = ${p.id} AND (("maxUses" IS NULL) OR uses < "maxUses")`;
      if (!ok) throw badRequest("PROMO_EXHAUSTED", "Ce code promo n'est plus disponible.");
      promoPct = p.pct; promoUsed = code;
    }

    const flat = inp.items.flatMap((it) => Array.from({ length: it.quantity }, (_, k) => ({ type: types.get(it.ticketTypeId)!, name: it.participants?.[k]?.trim() || inp.buyerName })));
    const amounts = price(flat.map((f) => f.type.price), promoPct, inp.method);
    if (amounts.total === 0 && inp.method !== "FREE") inp.method = "FREE";
    if (inp.method === "FREE" && amounts.total > 0) throw badRequest("NOT_FREE", "Cette commande n'est pas gratuite.");

    const day = dayKey();
    const last = await nextSeq(tx, day, flat.length);
    const orderSeq = await nextSeq(tx, "O" + day, 1);
    const free = amounts.total === 0;
    const order = await tx.order.create({
      data: {
        number: `KE${day}-${String(orderSeq).padStart(4, "0")}`, userId: inp.userId, eventId: ev.id,
        subtotal: amounts.subtotal, discount: amounts.discount, serviceFee: amounts.serviceFee, methodFee: amounts.methodFee, total: amounts.total,
        promoCode: promoUsed, method: inp.method, expiresAt: new Date(Date.now() + RESERVATION_MS),
        buyerName: inp.buyerName, buyerEmail: inp.buyerEmail, buyerPhone: inp.buyerPhone ?? null,
      },
    });
    for (let i = 0; i < flat.length; i++) {
      const f = flat[i];
      const designId = (ev.designMode === "PER_TYPE" ? f.type.designId : null) ?? ev.designs[0]?.id ?? null;
      const t = await tx.ticket.create({
        data: { number: `KEV-${day}-${String(last - flat.length + 1 + i).padStart(4, "0")}`, qrSecret: randomToken(16), orderId: order.id, eventId: ev.id, ticketTypeId: f.type.id, ownerId: inp.userId, participantName: f.name, designId, price: amounts.net[i], status: "PENDING" },
      });
      await tx.payment.create({ data: { ref: `PAY-${order.number}-${i + 1}`, orderId: order.id, ticketId: t.id, method: inp.method, amount: amounts.net[i] } });
    }
    if (free) await confirmOrderTx(tx, order.id);
    return tx.order.findUniqueOrThrow({ where: { id: order.id }, include: { tickets: { select: { id: true, number: true, status: true, participantName: true, ticketTypeId: true } } } });
  });
}

/** Passe commande/billets/paiements à l'état payé ; fige la commission au taux du moment. Appelé dans une transaction qui a verrouillé la commande. */
export async function confirmOrderTx(tx: Tx, orderId: string, providerRef?: string) {
  const rate = await commissionRate(tx);
  const pays = await tx.payment.findMany({ where: { orderId, status: "PENDING" } });
  for (const p of pays) await tx.payment.update({ where: { id: p.id }, data: { status: "SUCCESS", commission: Math.floor(p.amount * rate), confirmedAt: new Date(), providerRef: providerRef ?? p.providerRef } });
  await tx.ticket.updateMany({ where: { orderId, status: "PENDING" }, data: { status: "VALID" } });
  await tx.order.update({ where: { id: orderId }, data: { status: "CONFIRMED", expiresAt: null } });
}

/** Libère les réservations non payées à temps. Appelé à chaque commande et par un minuteur serveur. */
export async function expireOrders(now = new Date()) {
  const due = await prisma.order.findMany({ where: { status: "PENDING", expiresAt: { lt: now } }, select: { id: true } });
  for (const { id } of due) await cancelPendingOrder(id).catch(() => {});
  return due.length;
}
export async function cancelPendingOrder(orderId: string) {
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
    const o = await tx.order.findUnique({ where: { id: orderId } });
    if (!o || o.status !== "PENDING") return;
    await tx.order.update({ where: { id: o.id }, data: { status: "CANCELLED" } });
    await tx.ticket.updateMany({ where: { orderId: o.id, status: "PENDING" }, data: { status: "CANCELLED" } });
    await tx.payment.updateMany({ where: { orderId: o.id, status: "PENDING" }, data: { status: "FAILED" } });
    if (o.promoCode) await tx.$executeRaw`UPDATE "PromoCode" SET uses = GREATEST(uses - 1, 0) WHERE "eventId" = ${o.eventId} AND code = ${o.promoCode}`;
  });
}
export { AppError };
