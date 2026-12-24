import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { app, client, loginAs, makeUser, resetDb, ORIGIN, PW } from "./helpers.js";
import { outbox } from "../src/lib/mailer.js";
import { prisma } from "../src/db.js";
import { sign } from "../src/services/payments.js";

beforeEach(resetDb);
const inDays = (d: number) => new Date(Date.now() + d * 86400e3).toISOString();
async function paid() {
  const o = await loginAs("ORGANIZER"); const a = await loginAs("ADMIN"); const c = await loginAs("CLIENT");
  const e = (await o.c.post("/organizer/events").send({ title: "Event Attaque", type: "Concert", category: "Musique", description: "Description assez longue.", startsAt: inDays(10), place: "Lieu", city: "Abidjan", contactEmail: "o@test.ci", contactPhone: "0700000000", submit: true, ticketTypes: [{ name: "Standard", price: 10000, places: 20 }] })).body.event;
  await a.c.post(`/admin/events/${e.id}/approve`).send({});
  const tid = (await client().get(`/events/${e.id}`)).body.event.ticketTypes[0].id;
  const order = (await c.c.post("/orders").send({ eventId: e.id, items: [{ ticketTypeId: tid, quantity: 1 }], method: "WAVE" })).body.order;
  await c.c.post("/payments/dev/simulate").send({ orderNumber: order.number, outcome: "success" });
  return { o, a, c, id: e.id as string, tid, order };
}

describe("réinitialisation de mot de passe : force brute", () => {
  it("plafond cumulé d'essais, même en redemandant de nouveaux codes", async () => {
    const u = await makeUser("CLIENT"); const c = client();
    for (let k = 0; k < 3; k++) {
      await c.post("/auth/forgot").send({ email: u.email });
      for (let i = 0; i < 3; i++) await c.post("/auth/reset").send({ email: u.email, code: String(100000 + k * 10 + i), password: "NouveauMdp-2026x" });
    }
    await c.post("/auth/forgot").send({ email: u.email });
    expect(await prisma.passwordReset.count({ where: { email: u.email } })).toBeLessThanOrEqual(3); // 4e demande dans l'heure : pas de nouveau code
    const real = /(\d{6})/.exec(outbox.filter((m) => m.to === u.email).at(-1)!.text)![1];
    const r = await c.post("/auth/reset").send({ email: u.email, code: real, password: "NouveauMdp-2026x" });
    expect(r.status).toBe(400); // plus d'essais autorisés : même le BON code est refusé
  });
});

describe("élévation de privilèges et affectation de masse", () => {
  it("impossible de s'inscrire ou se modifier en ADMIN/ORGANIZER ; rôle d'un compte non interchangeable à la connexion", async () => {
    expect((await client().post("/auth/register").send({ name: "Pirate Test", email: "p@test.ci", phone: "0700000000", password: PW, role: "ADMIN" })).status).toBe(400);
    const c = await loginAs("CLIENT");
    for (const f of [{ role: "ADMIN" }, { status: "ACTIVE", verified: true }, { passwordHash: "x" }, { email: "autre@test.ci" }, { organizerId: "x" }]) expect((await c.c.patch("/me").send(f)).status).toBe(400);
    const a = await makeUser("ADMIN");
    expect((await client().post("/auth/login").send({ email: a.email, password: PW, role: "CLIENT" })).status).toBe(401);
    expect((await client().post("/auth/login").send({ email: a.email, password: PW, role: "ORGANIZER" })).status).toBe(401);
  });
  it("un compte staff n'atteint ni l'espace organisateur, ni admin, ni les commandes", async () => {
    const { o, id } = await paid();
    const st = (await o.c.post("/organizer/staff").send({ name: "Koffi Yao", eventIds: [id] })).body;
    const { token } = (await o.c.post(`/organizer/events/${id}/staff-link`).send({})).body;
    const s = client(); expect((await s.post("/staff/access").send({ token, code: st.code })).status).toBe(200);
    for (const [m, u] of [["get", "/organizer/events"], ["get", "/organizer/finance"], ["get", "/admin/users"], ["get", "/me/tickets"], ["get", "/organizer/staff"]] as const) expect((await (s as any)[m](u)).status).toBe(403);
    expect((await s.post("/orders").send({})).status).toBe(403);
    expect((await s.post("/auth/forgot").send({ email: "staff-x@staff.invalid" })).status).toBe(200);
  });
});

describe("aucune donnée secrète dans les réponses", () => {
  it("pas de qrSecret, hash, secret 2FA, code staff dans les réponses courantes", async () => {
    const { o, a, c, order } = await paid();
    const bodies = [
      (await c.c.get("/me/tickets")).text, (await c.c.get(`/orders/${order.number}`)).text, (await c.c.get("/me")).text, (await c.c.get("/me/export")).text,
      (await o.c.get("/organizer/events")).text, (await o.c.get("/organizer/payments")).text, (await o.c.get("/organizer/staff")).text,
      (await a.c.get("/admin/users")).text, (await a.c.get("/admin/activity")).text, (await a.c.get("/admin/events")).text,
    ].join("\n");
    for (const forbidden of ["qrSecret", "passwordHash", "mfaSecretEnc", "staffCodeHmac", "argon2", "sessionVersion", "tokenHash"]) expect(bodies).not.toContain(forbidden);
  });
});

describe("argent : entrées hostiles", () => {
  it("montants de retrait invalides (flottant, négatif, texte, énorme)", async () => {
    const { o } = await paid();
    for (const amount of [5000.5, -5000, "5000", 1e12, null, 0]) expect((await o.c.post("/organizer/withdrawals").send({ amount, method: "Wave", phone: "0700000000" })).status).toBe(400);
  });
  it("un événement « échec » reçu après un succès ne défait pas le paiement ; webhook trop gros refusé", async () => {
    const { order } = await paid();
    const post = (b: object, id: string) => { const raw = JSON.stringify(b); const ts = String(Date.now()); return request(app).post("/payments/webhook").set("Content-Type", "application/json").set("X-KE-Timestamp", ts).set("X-KE-Signature", sign(ts, raw)).send(raw); };
    const r = await post({ eventId: "evt-fail-1", type: "payment.failed", orderNumber: order.number, amount: order.total }, "x");
    expect(r.body.status).toBe("already_confirmed");
    expect((await prisma.payment.count({ where: { order: { number: order.number }, status: "SUCCESS" } }))).toBe(1);
    const big = JSON.stringify({ eventId: "x".repeat(200_000) }); const ts = String(Date.now());
    expect((await request(app).post("/payments/webhook").set("Content-Type", "application/json").set("X-KE-Timestamp", ts).set("X-KE-Signature", sign(ts, big)).send(big)).status).toBe(413);
  });
  it("un billet utilisé ne se transfère ni ne se rembourse ; auto-transfert refusé", async () => {
    const { o, c, id } = await paid();
    const t = (await c.c.get("/me/tickets")).body.tickets[0];
    expect((await c.c.post(`/tickets/${t.id}/transfer`).send({ email: c.user.email })).status).toBe(400);
    expect((await o.c.post("/staff/scan").send({ eventId: id, qr: t.qr })).body.result).toBe("OK");
    const d = await loginAs("CLIENT");
    expect((await c.c.post(`/tickets/${t.id}/transfer`).send({ email: d.user.email })).status).toBe(409);
    expect((await c.c.post(`/tickets/${t.id}/refund-request`).send({ reason: "Je veux mon argent" })).status).toBe(409);
  });
});

describe("autorisation entre organisateurs", () => {
  it("un autre organisateur ne lit ni ne touche codes promo, design, staff-link, paiements d'un événement qui n'est pas le sien", async () => {
    const { id, tid } = await paid(); const o2 = await loginAs("ORGANIZER");
    expect((await o2.c.get(`/organizer/events/${id}/promo-codes`)).status).toBe(404);
    expect((await o2.c.post(`/organizer/events/${id}/promo-codes`).send({ code: "PIRATE", pct: 50 })).status).toBe(404);
    expect((await o2.c.get(`/organizer/events/${id}/design`)).status).toBe(404);
    expect((await o2.c.post(`/organizer/events/${id}/staff-link`).send({})).status).toBe(404);
    expect((await o2.c.get(`/organizer/payments?eventId=${id}`)).body.payments).toHaveLength(0);
    expect((await o2.c.get("/organizer/payments.csv")).text.split("\r\n").length).toBe(1);
    // catégorie d'un autre événement injectée dans MON événement
    const mineR = await o2.c.post("/organizer/events").send({ title: "Mon événement", type: "Concert", category: "Musique", description: "Description assez longue.", startsAt: inDays(9), place: "Lieu", city: "Abidjan", contactEmail: "o@test.ci", contactPhone: "0700000000", ticketTypes: [{ name: "Simple", price: 1000, places: 5 }] }); if (mineR.status !== 201) console.log(JSON.stringify(mineR.body)); const mine = mineR.body.event;
    expect((await o2.c.patch(`/organizer/events/${mine.id}`).send({ ticketTypes: [{ id: tid, name: "Volé", price: 1, places: 99 }] })).status).toBe(400);
    expect((await prisma.ticketType.findUniqueOrThrow({ where: { id: tid } })).name).toBe("Standard");
  });
});

describe("entrées malformées", () => {
  it("chaînes d'injection : aucune erreur 500, aucun résultat anormal", async () => {
    const evil = ["' OR 1=1 --", "'; DROP TABLE \"User\"; --", "%' OR '1'='1", "${7*7}", "<script>alert(1)</script>", "../../etc/passwd", "\u0000"];
    for (const s of evil) {
      const r = await client().get("/events").query({ q: s, city: s, cat: s });
      expect([200, 400]).toContain(r.status);
      expect((await client().post("/auth/login").send({ email: s, password: s, role: "CLIENT" })).status).toBeLessThan(500);
    }
    expect(await prisma.user.count()).toBe(0); // la table existe toujours
    expect((await client().get("/events").query({ limit: "1e9" })).status).toBe(400);
    expect((await client().get("/events").query({ page: "-1" })).status).toBe(400);
    expect((await client().get("/events").query({ sort: ["a", "b"] })).status).toBe(400);
    expect((await client().post("/auth/login").set("Content-Type", "application/json").send("{pas du json")).status).toBe(400);
  });
});
