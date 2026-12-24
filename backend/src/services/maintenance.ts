import { prisma } from "../db.js";
import { expireOrders } from "./orders.js";

/** Tâches de fond (toutes les minutes) : libère les réservations expirées, purge les données périmées. */
export async function maintenance() {
  const now = new Date();
  const day = 86400e3;
  const [orders, sessions, resets, hooks] = await Promise.all([
    expireOrders(now),
    prisma.session.deleteMany({ where: { expiresAt: { lt: now } } }),
    prisma.passwordReset.deleteMany({ where: { OR: [{ expiresAt: { lt: new Date(+now - day) } }, { usedAt: { not: null } }] } }),
    prisma.webhookEvent.deleteMany({ where: { receivedAt: { lt: new Date(+now - 60 * day) } } }), // les prestataires ne rejouent pas au-delà de quelques jours
  ]);
  return { orders, sessions: sessions.count, resets: resets.count, hooks: hooks.count };
}
