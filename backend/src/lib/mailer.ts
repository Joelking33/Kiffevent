import nodemailer from "nodemailer";
import { config, isTest, mailTransport } from "../config.js";

export interface Mail { to: string; subject: string; text: string; html?: string }
export interface Mailer { send(m: Mail): Promise<void> }

/** Transport de développement : affiche dans la console (en test : mémorisé pour les assertions). */
export const outbox: Mail[] = [];
export const devMailer: Mailer = {
  async send(m) {
    if (isTest) { outbox.push(m); return; }
    console.log(`[mail:console] à ${m.to} — ${m.subject}\n${m.text}\n`);
  },
};

/** Transport SMTP (Gmail, Brevo, Resend, Mailjet…) : identifiants uniquement dans les variables d'environnement. */
export function smtpMailer(): Mailer {
  const t = nodemailer.createTransport({
    host: config.SMTP_HOST, port: config.SMTP_PORT, secure: config.SMTP_SECURE === "1",
    auth: config.SMTP_USER ? { user: config.SMTP_USER, pass: config.SMTP_PASS } : undefined,
    connectionTimeout: 10_000, socketTimeout: 15_000,
  });
  return {
    async send(m) { await t.sendMail({ from: config.MAIL_FROM, to: m.to, subject: m.subject, text: m.text, html: m.html }); },
  };
}
export const defaultMailer = (): Mailer => (mailTransport === "smtp" ? smtpMailer() : devMailer);
