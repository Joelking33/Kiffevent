import crypto from "node:crypto";
import { prisma } from "../src/db.js";
import { hashPassword } from "../src/lib/password.js";
import { isProd } from "../src/config.js";

// Données de DÉVELOPPEMENT uniquement. Mots de passe aléatoires affichés une seule fois.
if (isProd) throw new Error("Le seed est interdit en production.");
const mk = async (role: "ADMIN" | "ORGANIZER" | "CLIENT", email: string, name: string, extra: object = {}) => {
  const pw = crypto.randomBytes(9).toString("base64url");
  const u = await prisma.user.upsert({ where: { email }, update: {}, create: { name, email, role, phone: "0700000000", passwordHash: await hashPassword(pw), ...extra } });
  console.log(`${role.padEnd(9)} ${email}  mot de passe : ${pw}  (affiché uniquement à la création)`);
  return u;
};
await mk("ADMIN", "admin@kiffevent.local", "Admin KiffEvent");
const org = await mk("ORGANIZER", "organisateur@kiffevent.local", "Awa Koné", { company: "Awa Events", verified: true });
await mk("CLIENT", "client@kiffevent.local", "Koffi Yao");
if (!(await prisma.event.count())) {
  await prisma.event.create({ data: { id: "demo-afro-vibes", organizerId: org.id, title: "Afro Vibes (démo)", type: "Concert", category: "Musique", description: "Événement de démonstration.", startsAt: new Date(Date.now() + 30 * 86400e3), place: "Palais de la Culture", city: "Abidjan", contactEmail: "organisateur@kiffevent.local", contactPhone: "0700000000", status: "PUBLISHED", reviewStatus: "APPROVED", ticketTypes: { create: [{ slug: "standard", name: "Standard", price: 5000, places: 200 }, { slug: "vip", name: "VIP", price: 20000, places: 30 }] } } });
}
await prisma.$disconnect();
