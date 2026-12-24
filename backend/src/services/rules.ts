import crypto from "node:crypto";
import { prisma, type Db } from "../db.js";

/** Règles métier partagées (voir docs/API.md §0). */
export const END_AFTER_MS = 8 * 3600e3;          // un événement est « terminé » 8 h après son début
export const EDIT_LOCK_MS = 7 * 86400e3;         // après une modification, 7 jours avant la suivante
export const MIN_WITHDRAW = 5000;
export const MAX_PER_TYPE = 10, MAX_PER_ORDER = 20;
export const RESERVATION_MS = 15 * 60e3;
export const WITHDRAW_METHODS = ["Wave", "Orange Money", "MTN MoMo", "Moov Money"] as const;

export const endsAt = (startsAt: Date) => new Date(startsAt.getTime() + END_AFTER_MS);
export const isEnded = (startsAt: Date, now = new Date()) => now > endsAt(startsAt);
export const saleOpen = (e: { startsAt: Date; status: string; reviewStatus: string }, now = new Date()) => e.status === "PUBLISHED" && e.reviewStatus === "APPROVED" && now < e.startsAt;

export function slugify(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "evenement";
}
export const eventId = (title: string) => `${slugify(title)}-${crypto.randomBytes(3).toString("hex")}`;

export async function commissionRate(db: Db = prisma): Promise<number> {
  const s = await db.setting.findUnique({ where: { key: "commissionRate" } });
  const v = s ? Number(s.value) : 0.1;
  return v >= 0 && v <= 0.3 ? v : 0.1;
}

/** Billets qui occupent une place : réservés (en attente de paiement), valides ou déjà utilisés. */
export const HOLDING = ["PENDING", "VALID", "USED"] as const;
export async function holdingByType(eventId: string, db: Db = prisma): Promise<Record<string, number>> {
  const rows = await db.ticket.groupBy({ by: ["ticketTypeId"], where: { eventId, status: { in: [...HOLDING] } }, _count: { _all: true } });
  return Object.fromEntries(rows.map((r) => [r.ticketTypeId, r._count._all]));
}

export function editLock(e: { reviewStatus: string; lastModifiedAt: Date | null }, now = new Date()) {
  if (e.reviewStatus !== "APPROVED" || !e.lastModifiedAt) return null;
  const until = new Date(e.lastModifiedAt.getTime() + EDIT_LOCK_MS);
  return until > now ? until : null;
}
