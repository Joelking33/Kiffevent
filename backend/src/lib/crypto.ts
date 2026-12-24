import crypto from "node:crypto";
import { config } from "../config.js";

export const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
export const hmac = (key: string, s: string) => crypto.createHmac("sha256", key).update(s).digest("hex");
export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString("base64url");
export const safeEqual = (a: string, b: string) => {
  const A = Buffer.from(a), B = Buffer.from(b);
  return A.length === B.length && crypto.timingSafeEqual(A, B);
};

// --- QR signé : "KEV-20261208-0001.SIGNATURE". La signature dépend d'un secret propre au billet (régénéré au transfert).
export const qrSignature = (number: string, qrSecret: string) => hmac(config.QR_SECRET, `${number}:${qrSecret}`).slice(0, 20);
export const qrPayload = (number: string, qrSecret: string) => `${number}.${qrSignature(number, qrSecret)}`;

// --- Identifiant personnel du staff : alphabet sans caractères ambigus, 8 caractères (≈ 40 bits).
const ALPHA = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function newStaffCode(): string {
  const b = crypto.randomBytes(8);
  const s = Array.from(b, (x) => ALPHA[x % ALPHA.length]).join("");
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}
export const normalizeStaffCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const staffCodeHmac = (c: string) => hmac(config.STAFF_CODE_PEPPER, "staff:" + normalizeStaffCode(c));
