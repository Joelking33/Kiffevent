import { z } from "zod";

export const normalizePhone = (s: string) => s.replace(/[\s.\-()]/g, "").replace(/^(\+|00)225/, "");
export const email = z.string().trim().toLowerCase().max(254).regex(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, "E-mail invalide.");
export const phone = z.string().trim().transform(normalizePhone).refine((v) => /^\d{10}$/.test(v), "Téléphone invalide : 10 chiffres.");
export const optionalPhone = z.union([z.literal("").transform(() => undefined), phone]).optional();
export const personName = z.string().trim().min(3, "Indiquez le nom et le prénom.").max(80).refine((v) => /\s/.test(v), "Indiquez le nom et le prénom.");
// Mots de passe les plus utilisés (liste courte : bloque les pires choix, ne remplace pas un vrai contrôle de fuite).
const WEAK = new Set(["password1", "password123", "12345678", "123456789", "1234567890", "azerty123", "azerty1234", "azertyuiop1", "qwerty123", "motdepasse1", "motdepasse123", "abcd1234", "abc12345", "aaaa1111", "11111111a", "a1234567", "a12345678", "kiffevent1", "kiffevent123", "abidjan225", "abidjan123", "cotedivoire1", "iloveyou1", "welcome123", "admin1234", "admin12345", "test1234", "changeme1"]);
export const password = z
  .string()
  .min(8, "8 caractères minimum, avec au moins une lettre et un chiffre.")
  .max(128, "Mot de passe trop long.")
  .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), "8 caractères minimum, avec au moins une lettre et un chiffre.")
  .refine((v) => !WEAK.has(v.toLowerCase()) && new Set(v).size > 3, "Ce mot de passe est trop courant. Choisissez-en un autre.");
export const cuid = z.string().min(10).max(40).regex(/^[a-z0-9]+$/i);
export const slugId = z.string().min(3).max(80).regex(/^[a-z0-9-]+$/);
