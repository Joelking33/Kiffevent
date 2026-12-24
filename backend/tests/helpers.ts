import request from "supertest";
import { createApp } from "../src/app.js";
import { prisma } from "../src/db.js";
import { outbox } from "../src/lib/mailer.js";
import { hashPassword } from "../src/lib/password.js";
import type { Role } from "../src/generated/prisma/client.js";

export const ORIGIN = "http://localhost:5500";
export const app = createApp({
  googleVerify: async (cred) => {
    if (cred.startsWith("good-")) { const e = cred.slice(5); return { sub: "sub-" + e, email: e, emailVerified: true, name: "Google " + e.split("@")[0] }; }
    if (cred.startsWith("unverified-")) return { sub: "sub-x", email: cred.slice(11), emailVerified: false, name: "X" };
    throw new Error("bad");
  },
});

export async function resetDb() {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname='public'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`);
  outbox.length = 0;
}
/** Agent HTTP qui garde les cookies et envoie l'en-tête Origin du front. */
export function client() {
  const a = request.agent(app);
  const wrap = (m: "get" | "post" | "patch" | "put" | "delete") => (url: string) => a[m](url).set("Origin", ORIGIN);
  return { get: wrap("get"), post: wrap("post"), patch: wrap("patch"), put: wrap("put"), del: wrap("delete"), raw: a };
}
export type Client = ReturnType<typeof client>;
export const PW = "Kiff-Test-2026x";
let n = 0;
export async function makeUser(role: Role, over: Record<string, unknown> = {}) {
  n++;
  return prisma.user.create({
    data: { name: `Test Utilisateur${n}`, email: `u${n}-${role.toLowerCase()}@test.ci`, phone: "0700000000", passwordHash: await hashPassword(PW), role, company: role === "ORGANIZER" ? `Société ${n}` : undefined, ...over },
  });
}
export async function loginAs(role: Role, over: Record<string, unknown> = {}) {
  const u = await makeUser(role, over);
  const c = client();
  const r = await c.post("/auth/login").send({ email: u.email, password: PW, role });
  if (r.status !== 200) throw new Error("login échoué " + JSON.stringify(r.body));
  return { c, user: u };
}
