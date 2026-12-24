import { prisma, type Db, type Tx } from "../db.js";
import { END_AFTER_MS } from "./rules.js";

export interface EventLedger { id: string; title: string; startsAt: Date; status: string; sales: number; gross: number; commission: number; net: number; released: boolean; releaseAt: Date }

/**
 * Grand livre d'un organisateur — calculé uniquement côté serveur à partir des paiements CONFIRMÉS.
 *  net d'un événement = Σ prix des billets payés − commission figée à chaque paiement
 *  « libéré » = événement terminé (début + 8 h), ni annulé ni suspendu
 *  disponible = libéré − déjà versé − demandes en attente
 */
export async function ledger(organizerId: string, db: Db | Tx = prisma) {
  const rows = await db.$queryRaw<{ id: string; title: string; startsAt: Date; status: string; sales: number; gross: number; commission: number }[]>`
    SELECT e.id, e.title, e."startsAt", e.status::text AS status, COUNT(p.id)::int AS sales,
           COALESCE(SUM(p.amount),0)::int AS gross, COALESCE(SUM(p.commission),0)::int AS commission
    FROM "Event" e LEFT JOIN "Ticket" t ON t."eventId" = e.id LEFT JOIN "Payment" p ON p."ticketId" = t.id AND p.status = 'SUCCESS'
    WHERE e."organizerId" = ${organizerId} GROUP BY e.id ORDER BY e."startsAt" DESC`;
  const now = Date.now();
  const events: EventLedger[] = rows.map((r) => {
    const releaseAt = new Date(r.startsAt.getTime() + END_AFTER_MS);
    return { ...r, net: r.gross - r.commission, releaseAt, released: releaseAt.getTime() <= now && r.status !== "CANCELLED" && r.status !== "SUSPENDED" };
  });
  const sum = (f: (e: EventLedger) => number) => events.reduce((a, e) => a + f(e), 0);
  const [paid, pending] = await Promise.all([
    db.payout.aggregate({ where: { organizerId }, _sum: { amount: true } }),
    db.withdrawal.aggregate({ where: { organizerId, status: "PENDING" }, _sum: { amount: true } }),
  ]);
  const released = sum((e) => (e.released ? e.net : 0));
  const totalNet = sum((e) => e.net);
  const paidOut = paid._sum.amount ?? 0, pendingAmt = pending._sum.amount ?? 0;
  return { events, gross: sum((e) => e.gross), commission: sum((e) => e.commission), net: totalNet, released, blocked: totalNet - released, paidOut, pending: pendingAmt, available: Math.max(0, released - paidOut - pendingAmt) };
}
