import { z } from "zod";

const DEV_SECRET = "dev-only-secret-change-me-0123456789abcdef";
const Env = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().default(4000),
  DATABASE_URL: z.string().min(1),
  ALLOWED_ORIGINS: z.string().default("http://localhost:5500,http://127.0.0.1:5500"),
  QR_SECRET: z.string().min(32).default(DEV_SECRET + "-qr"),
  STAFF_CODE_PEPPER: z.string().min(32).default(DEV_SECRET + "-staff"),
  PAYMENT_WEBHOOK_SECRET: z.string().min(16).default(DEV_SECRET + "-pay"),
  ADMIN_BOOTSTRAP_TOKEN: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  TRUST_PROXY: z.coerce.number().int().default(0),
  // URLs publiques (liens dans les e-mails, URL des images)
  FRONT_URL: z.string().url().default("http://localhost:5500"),
  PUBLIC_API_URL: z.string().url().default("http://localhost:4000"),
  // E-mail : "console" (affiche dans le terminal) ou "smtp" (Gmail, Brevo, Resend, Mailjet…)
  MAIL_TRANSPORT: z.enum(["console", "smtp"]).optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().default(587),
  SMTP_SECURE: z.enum(["0", "1"]).default("0"),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  MAIL_FROM: z.string().default("KiffEvent <no-reply@kiffevent.local>"),
  // Chiffrement des secrets TOTP (double authentification) au repos
  MFA_ENC_KEY: z.string().min(32).default(DEV_SECRET + "-mfa"),
  // Double authentification obligatoire pour les administrateurs (activée par défaut en production)
  ADMIN_MFA_REQUIRED: z.enum(["0", "1"]).optional(),
  RATE_LIMIT_DISABLED: z.enum(["0", "1"]).default("0"),
});

const parsed = Env.safeParse(process.env);
if (!parsed.success) {
  console.error("Configuration invalide :", parsed.error.flatten().fieldErrors);
  process.exit(1);
}
export const config = parsed.data;

// En production, on refuse de démarrer avec les secrets de développement.
if (config.NODE_ENV === "production") {
  for (const k of ["QR_SECRET", "STAFF_CODE_PEPPER", "PAYMENT_WEBHOOK_SECRET", "MFA_ENC_KEY"] as const) {
    if (config[k].startsWith(DEV_SECRET)) {
      console.error(`${k} doit être défini en production.`);
      process.exit(1);
    }
  }
  // Un même secret réutilisé partout transformerait la fuite d'un seul en fuite de tous.
  const vals = [config.QR_SECRET, config.STAFF_CODE_PEPPER, config.PAYMENT_WEBHOOK_SECRET, config.MFA_ENC_KEY];
  if (new Set(vals).size !== vals.length) { console.error("QR_SECRET, STAFF_CODE_PEPPER, PAYMENT_WEBHOOK_SECRET et MFA_ENC_KEY doivent être différents les uns des autres."); process.exit(1); }
}
export const isProd = config.NODE_ENV === "production";
export const mailTransport = config.MAIL_TRANSPORT ?? (isProd ? "smtp" : "console");
export const adminMfaRequired = () => (config.ADMIN_MFA_REQUIRED ?? (isProd ? "1" : "0")) === "1";
if (isProd && mailTransport === "smtp" && !config.SMTP_HOST) { console.error("SMTP_HOST doit être défini en production (ou MAIL_TRANSPORT=console pour désactiver les e-mails)."); process.exit(1); }
if (isProd && /localhost|127\.0\.0\.1/.test(config.ALLOWED_ORIGINS)) console.warn("[config] ALLOWED_ORIGINS contient localhost en production : vérifiez la configuration.");
export const isTest = config.NODE_ENV === "test";
export const allowedOrigins = config.ALLOWED_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean);
