import crypto from "node:crypto";
import * as OTPAuth from "otpauth";
import { config } from "../config.js";

const key = () => crypto.createHash("sha256").update("mfa:" + config.MFA_ENC_KEY).digest(); // 32 octets

/** Chiffre le secret TOTP au repos (AES-256-GCM) : une fuite de la base seule ne donne pas les secrets. */
export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `v1.${iv.toString("base64url")}.${c.getAuthTag().toString("base64url")}.${enc.toString("base64url")}`;
}
export function decryptSecret(blob: string): string {
  const [v, iv, tag, enc] = blob.split(".");
  if (v !== "v1") throw new Error("format inconnu");
  const d = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(enc, "base64url")), d.final()]).toString("utf8");
}

export const newTotpSecret = () => new OTPAuth.Secret({ size: 20 }).base32;
const totp = (base32: string, label: string) => new OTPAuth.TOTP({ issuer: "KiffEvent", label, algorithm: "SHA1", digits: 6, period: 30, secret: OTPAuth.Secret.fromBase32(base32) });
export const otpauthUrl = (base32: string, label: string) => totp(base32, label).toString();

/** Vérifie un code à 6 chiffres (±1 pas de 30 s). Renvoie le pas accepté, pour refuser le rejeu d'un même code. */
export function checkTotp(base32: string, code: string, lastStep: number | null): number | null {
  const delta = totp(base32, "x").validate({ token: code, window: 1 });
  if (delta === null) return null;
  const step = Math.floor(Date.now() / 30000) + delta;
  return lastStep !== null && step <= lastStep ? null : step;
}

const ALPHA = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function newRecoveryCodes(n = 8): string[] {
  return Array.from({ length: n }, () => { const s = Array.from(crypto.randomBytes(10), (b) => ALPHA[b % ALPHA.length]).join(""); return `${s.slice(0, 5)}-${s.slice(5)}`; });
}
export const normalizeRecovery = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, "");
