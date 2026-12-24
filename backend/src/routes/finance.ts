import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { audit } from "../lib/audit.js";
import { AppError, badRequest, conflict, notFound, wrap } from "../lib/errors.js";
import { checkTotp, decryptSecret } from "../lib/mfa.js";
import { cuid, phone, slugId } from "../lib/validators.js";
import { me, requireRole } from "../middleware/auth.js";
import type { Notifier } from "../services/notify.js";
import { T } from "../lib/mail-templates.js";
import { ledger } from "../services/finance.js";
import { MIN_WITHDRAW, WITHDRAW_METHODS, commissionRate, isEnded } from "../services/rules.js";

const lockOrganizer = (tx: any, id: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"wd:" + id}))`;
/** Neutralise l'injection de formules dans Excel/Sheets : une cellule commençant par = + - @ est préfixée. */
export const csvCell = (v: unknown) => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };

export function financeRoutes({ notify }: { notify: Notifier }) {
  const r = Router();
  const org = Router(); org.use(requireRole("ORGANIZER"));

  org.get("/finance", wrap(async (req, res) => {
    const id = me(req).id;
    const [l, withdrawals, payouts] = await Promise.all([
      ledger(id),
      prisma.withdrawal.findMany({ where: { organizerId: id }, orderBy: { requestedAt: "desc" }, take: 100 }),
      prisma.payout.findMany({ where: { organizerId: id }, orderBy: { createdAt: "desc" }, take: 100, select: { id: true, amount: true, createdAt: true } }),
    ]);
    res.json({ ...l, commissionRate: await commissionRate(), minWithdrawal: MIN_WITHDRAW, methods: WITHDRAW_METHODS, withdrawals, payouts });
  }));

  org.post("/withdrawals", wrap(async (req, res) => {
    const b = z.object({ amount: z.number().int().min(MIN_WITHDRAW, `Minimum ${MIN_WITHDRAW} FCFA.`).max(100_000_000), method: z.enum(WITHDRAW_METHODS), phone }).strict().parse(req.body); const u = me(req);
    const w = await prisma.$transaction(async (tx) => {
      await lockOrganizer(tx, u.id); // deux demandes simultanées sont traitées l'une après l'autre
      if (await tx.withdrawal.count({ where: { organizerId: u.id, status: "PENDING" } })) throw conflict("PENDING_EXISTS", "Une demande de retrait est déjà en attente.");
      const l = await ledger(u.id, tx);
      if (b.amount > l.available) throw conflict("INSUFFICIENT", l.available <= 0 ? "Aucun montant disponible : les fonds sont débloqués 8 h après le début de l'événement." : `Montant disponible : ${l.available} FCFA.`, { available: l.available });
      return tx.withdrawal.create({ data: { organizerId: u.id, amount: b.amount, method: b.method, phone: b.phone } });
    });
    await audit(req, u, "Retrait demandé", `${w.amount} FCFA via ${w.method}`);
    res.status(201).json({ withdrawal: w });
  }));

  // ---- Ventes
  const salesQuery = (orgId: string, eventId?: string) => prisma.payment.findMany({
    where: { status: { in: ["SUCCESS", "REFUNDED"] }, ticket: { event: { organizerId: orgId, ...(eventId ? { id: eventId } : {}) } } },
    include: { ticket: { select: { number: true, participantName: true, event: { select: { title: true } }, ticketType: { select: { name: true } } } }, order: { select: { number: true, buyerName: true } } },
    orderBy: { confirmedAt: "desc" }, take: 5000,
  });
  org.get("/payments", wrap(async (req, res) => {
    const rows = await salesQuery(me(req).id, req.query.eventId ? slugId.parse(req.query.eventId) : undefined);
    res.json({ payments: rows.slice(0, 500).map((p) => ({ ref: p.ref, status: p.status, method: p.method, amount: p.amount, commission: p.commission, net: p.amount - p.commission, confirmedAt: p.confirmedAt, ticket: p.ticket?.number, event: p.ticket?.event.title, type: p.ticket?.ticketType.name, buyer: p.order.buyerName })) });
  }));
  org.get("/payments.csv", wrap(async (req, res) => {
    const rows = await salesQuery(me(req).id);
    const head = ["Référence", "Date", "Événement", "Catégorie", "Billet", "Acheteur", "Moyen", "Statut", "Prix (FCFA)", "Commission (FCFA)", "Net (FCFA)"];
    const lines = rows.map((p) => [p.ref, p.confirmedAt?.toISOString() ?? "", p.ticket?.event.title, p.ticket?.ticketType.name, p.ticket?.number, p.order.buyerName, p.method, p.status, p.amount, p.commission, p.amount - p.commission].map(csvCell).join(";"));
    res.setHeader("Content-Type", "text/csv; charset=utf-8").setHeader("Content-Disposition", 'attachment; filename="ventes-kiffevent.csv"');
    res.send("\ufeff" + [head.map(csvCell).join(";"), ...lines].join("\r\n"));
  }));

  // ---- Codes promo
  const owned = async (id: string, orgId: string) => { const e = await prisma.event.findUnique({ where: { id } }); if (!e || e.organizerId !== orgId) throw notFound("Événement introuvable."); return e; };
  org.get("/events/:id/promo-codes", wrap(async (req, res) => { const e = await owned(slugId.parse(req.params.id), me(req).id); res.json({ promoCodes: await prisma.promoCode.findMany({ where: { eventId: e.id } }) }); }));
  org.post("/events/:id/promo-codes", wrap(async (req, res) => {
    const b = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,20}$/, "3 à 20 lettres/chiffres."), pct: z.number().int().min(1).max(90), maxUses: z.number().int().min(1).max(100000).optional(), expiresAt: z.string().datetime({ offset: true }).transform((s) => new Date(s)).optional() }).strict().parse(req.body);
    const e = await owned(slugId.parse(req.params.id), me(req).id);
    if (isEnded(e.startsAt)) throw conflict("EVENT_ENDED", "Événement terminé.");
    if (await prisma.promoCode.findUnique({ where: { eventId_code: { eventId: e.id, code: b.code } } })) throw conflict("DUPLICATE", "Ce code existe déjà.");
    res.status(201).json({ promoCode: await prisma.promoCode.create({ data: { ...b, eventId: e.id } }) });
  }));
  org.delete("/events/:id/promo-codes/:code", wrap(async (req, res) => {
    const e = await owned(slugId.parse(req.params.id), me(req).id);
    await prisma.promoCode.deleteMany({ where: { eventId: e.id, code: String(req.params.code).toUpperCase().slice(0, 20) } });
    res.json({ ok: true });
  }));
  r.use("/organizer", org);

  // ================= ADMIN =================
  const adm = Router(); adm.use(requireRole("ADMIN"));

  adm.get("/finance", wrap(async (_req, res) => {
    const [pay, wd, refunded] = await Promise.all([
      prisma.payment.aggregate({ where: { status: "SUCCESS" }, _sum: { amount: true, commission: true }, _count: true }),
      prisma.withdrawal.groupBy({ by: ["status"], _sum: { amount: true }, _count: true }),
      prisma.payment.aggregate({ where: { status: "REFUNDED" }, _sum: { amount: true }, _count: true }),
    ]);
    res.json({ gross: pay._sum.amount ?? 0, commission: pay._sum.commission ?? 0, sales: pay._count, refunded: refunded._sum.amount ?? 0, withdrawals: wd.map((w) => ({ status: w.status, count: w._count, amount: w._sum.amount ?? 0 })) });
  }));
  adm.get("/withdrawals", wrap(async (req, res) => {
    const s = z.enum(["PENDING", "PAID", "REJECTED"]).optional().parse(req.query.status);
    const rows = await prisma.withdrawal.findMany({ where: s ? { status: s } : {}, orderBy: { requestedAt: "desc" }, take: 200 });
    const orgs = await prisma.user.findMany({ where: { id: { in: rows.map((w) => w.organizerId) } }, select: { id: true, name: true, company: true, email: true } });
    const by = new Map(orgs.map((o) => [o.id, o]));
    res.json({ withdrawals: rows.map((w) => ({ ...w, organizer: by.get(w.organizerId) })) });
  }));
  // Action sensible : si l'admin a activé la double authentification, un code FRAIS (jamais utilisé) est exigé à chaque versement.
  const stepUp = async (adminId: string, otp?: string) => {
    const u = await prisma.user.findUniqueOrThrow({ where: { id: adminId } });
    if (!u.mfaEnabled || !u.mfaSecretEnc) return;
    const step = otp ? checkTotp(decryptSecret(u.mfaSecretEnc), otp, u.mfaLastStep) : null;
    if (step === null) throw new AppError(401, "OTP_REQUIRED", "Entrez un nouveau code de votre application d'authentification pour confirmer ce versement.");
    await prisma.user.update({ where: { id: u.id }, data: { mfaLastStep: step } });
  };
  adm.post("/withdrawals/:id/pay", wrap(async (req, res) => {
    const a = me(req); const id = cuid.parse(req.params.id);
    await stepUp(a.id, z.object({ otp: z.string().regex(/^\d{6}$/).optional() }).strict().parse(req.body ?? {}).otp);
    const w0 = await prisma.withdrawal.findUnique({ where: { id } }); if (!w0) throw notFound("Demande introuvable.");
    await prisma.$transaction(async (tx) => {
      await lockOrganizer(tx, w0.organizerId);
      const w = await tx.withdrawal.findUniqueOrThrow({ where: { id } });
      if (w.status !== "PENDING") throw conflict("BAD_STATE", "Cette demande est déjà traitée.");
      const l = await ledger(w.organizerId, tx);
      // La demande est déjà comptée dans `pending` : on vérifie que les fonds libérés couvrent encore tout ce qui a été versé + ce montant (un remboursement ou une suspension a pu les réduire).
      if (l.released - l.paidOut < w.amount) throw conflict("INSUFFICIENT", "Les fonds libérés ne couvrent plus ce retrait (annulation, remboursement ou suspension).");
      await tx.payout.create({ data: { organizerId: w.organizerId, amount: w.amount, withdrawalId: w.id, createdById: a.id } });
      await tx.withdrawal.update({ where: { id }, data: { status: "PAID", decidedAt: new Date(), decidedById: a.id } });
    });
    await audit(req, a, "Retrait versé", `${w0.amount} FCFA — ${w0.method}`);
    void notify.toUser(w0.organizerId, T.withdrawalPaid(w0.amount, w0.method));
    res.json({ ok: true });
  }));
  adm.post("/withdrawals/:id/reject", wrap(async (req, res) => {
    const a = me(req); const id = cuid.parse(req.params.id);
    const w = await prisma.withdrawal.findUnique({ where: { id } });
    const n = await prisma.withdrawal.updateMany({ where: { id, status: "PENDING" }, data: { status: "REJECTED", decidedAt: new Date(), decidedById: a.id } });
    if (!n.count || !w) throw conflict("BAD_STATE", "Demande introuvable ou déjà traitée.");
    void notify.toUser(w.organizerId, T.withdrawalRejected(w.amount));
    await audit(req, a, "Retrait refusé", id);
    res.json({ ok: true });
  }));

  // ---- Commission
  adm.get("/settings", wrap(async (_req, res) => { const s = await prisma.setting.findUnique({ where: { key: "commissionRate" } }); res.json({ commissionRate: s ? Number(s.value) : 0.1 }); }));
  adm.put("/settings", wrap(async (req, res) => {
    const { commissionRate } = z.object({ commissionRate: z.number().min(0).max(0.3) }).strict().parse(req.body);
    await prisma.setting.upsert({ where: { key: "commissionRate" }, create: { key: "commissionRate", value: String(commissionRate) }, update: { value: String(commissionRate) } });
    await audit(req, me(req), "Commission modifiée", `${commissionRate * 100} % (ventes futures uniquement)`);
    res.json({ commissionRate });
  }));

  // ---- Remboursements
  adm.get("/refunds", wrap(async (req, res) => {
    const s = z.enum(["PENDING", "APPROVED", "REJECTED"]).optional().parse(req.query.status);
    const rows = await prisma.refundRequest.findMany({ where: s ? { status: s } : {}, include: { ticket: { select: { number: true, price: true, event: { select: { title: true } } } }, user: { select: { name: true, email: true } } }, orderBy: { createdAt: "desc" }, take: 200 });
    res.json({ refunds: rows });
  }));
  for (const action of ["approve", "reject"] as const) {
    adm.post(`/refunds/:id/${action}`, wrap(async (req, res) => {
      const a = me(req); const id = cuid.parse(req.params.id);
      const note = z.object({ note: z.string().trim().max(300).optional() }).strict().parse(req.body ?? {}).note;
      await prisma.$transaction(async (tx) => {
        const rf = await tx.refundRequest.findUnique({ where: { id }, include: { ticket: { include: { event: true } } } });
        if (!rf || rf.status !== "PENDING") throw conflict("BAD_STATE", "Demande introuvable ou déjà traitée.");
        if (action === "approve") {
          if (rf.ticket.status !== "VALID") throw conflict("NOT_REFUNDABLE", "Le billet n'est plus valide (utilisé ou déjà remboursé).");
          if (isEnded(rf.ticket.event.startsAt)) throw conflict("EVENT_ENDED", "L'événement est terminé : les fonds peuvent déjà avoir été versés.");
          await tx.ticket.update({ where: { id: rf.ticketId }, data: { status: "REFUNDED" } });
          await tx.payment.updateMany({ where: { ticketId: rf.ticketId, status: "SUCCESS" }, data: { status: "REFUNDED" } });
        }
        await tx.refundRequest.update({ where: { id }, data: { status: action === "approve" ? "APPROVED" : "REJECTED", decisionNote: note, decidedById: a.id, decidedAt: new Date() } });
      });
      await audit(req, a, action === "approve" ? "Remboursement accepté" : "Remboursement refusé", id);
      const rf = await prisma.refundRequest.findUnique({ where: { id }, include: { ticket: { select: { number: true } } } });
      if (rf) void notify.toUser(rf.userId, T.refundDecision(action === "approve", rf.ticket.number, note));
      res.json({ ok: true });
    }));
  }

  // ---- Utilisateurs, journal
  adm.get("/users", wrap(async (req, res) => {
    const q = z.object({ role: z.enum(["CLIENT", "ORGANIZER", "STAFF", "ADMIN"]).optional(), q: z.string().max(80).optional() }).parse(req.query);
    const rows = await prisma.user.findMany({ where: { deletedAt: null, ...(q.role ? { role: q.role } : {}), ...(q.q ? { OR: [{ name: { contains: q.q, mode: "insensitive" } }, { email: { contains: q.q, mode: "insensitive" } }] } : {}) }, select: { id: true, name: true, email: true, phone: true, role: true, status: true, company: true, verified: true, createdAt: true, lastLoginAt: true }, orderBy: { createdAt: "desc" }, take: 200 });
    res.json({ users: rows });
  }));
  adm.patch("/users/:id", wrap(async (req, res) => {
    const b = z.object({ status: z.enum(["ACTIVE", "SUSPENDED"]).optional(), verified: z.boolean().optional() }).strict().parse(req.body); const a = me(req);
    const id = cuid.parse(req.params.id);
    if (id === a.id) throw badRequest("SELF", "Vous ne pouvez pas modifier votre propre compte ici.");
    const u = await prisma.user.findUnique({ where: { id } }); if (!u || u.deletedAt) throw notFound("Utilisateur introuvable.");
    if (u.role === "ADMIN") throw badRequest("ADMIN_PROTECTED", "Un compte administrateur ne se modifie pas ici.");
    const upd = await prisma.user.update({ where: { id }, data: { ...b, ...(b.status === "SUSPENDED" ? { sessionVersion: { increment: 1 } } : {}) }, select: { id: true, status: true, verified: true } });
    await audit(req, a, "Utilisateur modifié", `${u.email} ${JSON.stringify(b)}`);
    res.json({ user: upd });
  }));
  adm.get("/activity", wrap(async (req, res) => {
    const limit = z.coerce.number().int().min(1).max(500).default(100).parse(req.query.limit);
    res.json({ logs: await prisma.activityLog.findMany({ orderBy: { createdAt: "desc" }, take: limit }) });
  }));
  r.use("/admin", adm);
  return r;
}
