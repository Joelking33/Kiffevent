import crypto from "node:crypto";
import { z } from "zod";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { audit } from "../lib/audit.js";
import { AppError, badRequest } from "../lib/errors.js";
import { safeEqual } from "../lib/crypto.js";
import { confirmOrderTx } from "./orders.js";
import { HOLDING } from "./rules.js";

/**
 * POINT DE BRANCHEMENT DU PRESTATAIRE DE PAIEMENT.
 * Quand le prestataire sera choisi (CinetPay, Wave API, Paystack…) :
 *  1. implémenter `PaymentProvider.initiate` (appel serveur → serveur avec la clé secrète, côté serveur uniquement) ;
 *  2. adapter `parseWebhook` au format et à la signature du prestataire.
 * Le reste (idempotence, vérification du montant, confirmation, commission) ne change pas.
 */
export interface PaymentProvider {
  initiate(o: { orderNumber: string; amount: number; method: string; buyerPhone?: string | null }): Promise<{ providerRef: string; paymentUrl?: string }>;
}
export const mockProvider: PaymentProvider = {
  async initiate(o) { return { providerRef: `MOCK-${o.orderNumber}` }; }, // aucun argent réel : paiement simulé
};

export const WebhookBody = z.object({
  eventId: z.string().min(6).max(100),
  type: z.enum(["payment.succeeded", "payment.failed"]),
  orderNumber: z.string().regex(/^KE\d{8}-\d{4,}$/),
  amount: z.number().int().min(0),
  providerRef: z.string().max(100).optional(),
}).strict();

export const sign = (ts: string, raw: string | Buffer, secret = config.PAYMENT_WEBHOOK_SECRET) =>
  crypto.createHmac("sha256", secret).update(`${ts}.`).update(raw).digest("hex");

export function verifySignature(ts: string | undefined, sig: string | undefined, raw: Buffer | undefined) {
  if (!ts || !sig || !raw || !/^\d{10,13}$/.test(ts)) return false;
  const t = ts.length === 13 ? Number(ts) : Number(ts) * 1000;
  if (Math.abs(Date.now() - t) > 5 * 60_000) return false; // anti-rejeu
  return safeEqual(sig, sign(ts, raw));
}

/** Traite un événement de paiement vérifié. Idempotent : un même eventId ne s'applique qu'une fois. */
export async function applyPaymentEvent(ev: z.infer<typeof WebhookBody>): Promise<{ status: string }> {
  return prisma.$transaction(async (tx) => {
    const seen = await tx.$executeRaw`INSERT INTO "WebhookEvent" (id) VALUES (${ev.eventId}) ON CONFLICT (id) DO NOTHING`;
    if (!seen) return { status: "duplicate" };
    const found = await tx.order.findUnique({ where: { number: ev.orderNumber }, select: { id: true } });
    if (!found) return { status: "unknown_order" };
    await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${found.id} FOR UPDATE`;
    const o = await tx.order.findUniqueOrThrow({ where: { id: found.id } });
    if (o.status === "CONFIRMED") return { status: "already_confirmed" };
    if (ev.type === "payment.failed") {
      if (o.status === "PENDING") {
        await tx.payment.updateMany({ where: { orderId: o.id, status: "PENDING" }, data: { status: "FAILED" } });
        // la réservation reste jusqu'à son expiration : le client peut réessayer
      }
      return { status: "failed_recorded" };
    }
    // Le montant payé doit être EXACTEMENT celui calculé par le serveur.
    if (ev.amount !== o.total) {
      await audit(null, null, "Webhook paiement : montant différent", `${ev.orderNumber} attendu ${o.total} reçu ${ev.amount}`, false, tx);
      throw new AppError(422, "AMOUNT_MISMATCH", "Montant inattendu.");
    }
    if (o.status === "CANCELLED") {
      // Paiement arrivé après expiration de la réservation : on ne réactive que s'il reste de la place.
      const tickets = await tx.ticket.findMany({ where: { orderId: o.id } });
      const typeIds = [...new Set(tickets.map((t) => t.ticketTypeId))].sort();
      await tx.$queryRaw`SELECT id FROM "TicketType" WHERE id = ANY(${typeIds}) ORDER BY id FOR UPDATE`;
      for (const tid of typeIds) {
        const type = await tx.ticketType.findUniqueOrThrow({ where: { id: tid } });
        const held = await tx.ticket.count({ where: { ticketTypeId: tid, status: { in: [...HOLDING] } } });
        const need = tickets.filter((t) => t.ticketTypeId === tid).length;
        if (held + need > type.places) {
          await audit(null, null, "Paiement tardif à rembourser", `${ev.orderNumber} : plus de place`, false, tx);
          return { status: "late_payment_needs_refund" };
        }
      }
      await tx.ticket.updateMany({ where: { orderId: o.id, status: "CANCELLED" }, data: { status: "PENDING" } });
      await tx.payment.updateMany({ where: { orderId: o.id, status: "FAILED" }, data: { status: "PENDING" } });
    }
    await confirmOrderTx(tx, o.id, ev.providerRef);
    return { status: "confirmed" };
  });
}
export { badRequest };
