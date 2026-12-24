import { prisma } from "../db.js";
import type { Mailer } from "../lib/mailer.js";
import { T } from "../lib/mail-templates.js";

type Built = { subject: string; text: string; html: string };
/** Envoi « au mieux » : un échec d'e-mail ne casse jamais une commande, un retrait ou une inscription. */
export function makeNotifier(mailer: Mailer) {
  const send = async (to: string | null | undefined, m: Built) => {
    if (!to || to.endsWith(".invalid")) return;
    try { await mailer.send({ to, subject: m.subject, text: m.text, html: m.html }); }
    catch (e) { console.error("[mail] échec d'envoi :", (e as Error).message); }
  };
  return {
    send,
    welcome: (u: { name: string; email: string; role: string }) => send(u.email, T.welcome(u.name, u.role === "ORGANIZER" ? "ORGANIZER" : "CLIENT")),
    async orderConfirmed(orderNumber: string) {
      const o = await prisma.order.findUnique({ where: { number: orderNumber }, include: { event: true, tickets: { select: { id: true } } } });
      if (o && o.status === "CONFIRMED") await send(o.buyerEmail, T.orderConfirmed({ number: o.number, total: o.total, eventTitle: o.event.title, startsAt: o.event.startsAt, place: o.event.place, tickets: o.tickets.length }));
    },
    async toUser(userId: string, m: Built) { const u = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } }); await send(u?.email, m); },
  };
}
export type Notifier = ReturnType<typeof makeNotifier>;
