import { beforeEach, describe, expect, it } from "vitest";
import { client, loginAs, resetDb } from "./helpers.js";
import { prisma } from "../src/db.js";
import { csvCell } from "../src/routes/finance.js";

beforeEach(resetDb);
const inDays = (d: number) => new Date(Date.now() + d * 86400e3).toISOString();

/** Organisateur avec un événement approuvé et `n` billets payés à 10 000 FCFA. */
async function world(n = 3) {
  const o = await loginAs("ORGANIZER"); const a = await loginAs("ADMIN");
  const e = (await o.c.post("/organizer/events").send({ title: "Gala Finance", type: "Gala", category: "Business", description: "Description assez longue.", startsAt: inDays(5), place: "Lieu", contactEmail: "o@test.ci", contactPhone: "0700000000", submit: true, ticketTypes: [{ name: "Standard", price: 10000, places: 50 }] })).body.event;
  await a.c.post(`/admin/events/${e.id}/approve`).send({});
  const tid = (await client().get(`/events/${e.id}`)).body.event.ticketTypes[0].id;
  const c = await loginAs("CLIENT");
  const ord = (await c.c.post("/orders").send({ eventId: e.id, items: [{ ticketTypeId: tid, quantity: n }], method: "WAVE" })).body.order;
  await c.c.post("/payments/dev/simulate").send({ orderNumber: ord.number, outcome: "success" });
  const endEvent = (hours = -9) => prisma.event.update({ where: { id: e.id }, data: { startsAt: new Date(Date.now() + hours * 3600e3) } });
  return { o, a, c, id: e.id as string, endEvent };
}
const wd = (c: any, over: any = {}) => c.post("/organizer/withdrawals").send({ amount: 5000, method: "Wave", phone: "0700000000", ...over });

describe("finances organisateur", () => {
  it("net = ventes − 10 %, tout est bloqué tant que l'événement n'est pas terminé", async () => {
    const { o } = await world(3);
    const f = (await o.c.get("/organizer/finance")).body;
    expect(f).toMatchObject({ gross: 30000, commission: 3000, net: 27000, released: 0, blocked: 27000, available: 0 });
    const r = await wd(o.c);
    expect(r.status).toBe(409); expect(r.body.error.code).toBe("INSUFFICIENT");
  });
  it("après la fin (début + 8 h) : retrait possible, minimum 5 000, un seul en attente, plafond = disponible", async () => {
    const { o, endEvent } = await world(3);
    await endEvent(-7); // 7 h après le début : encore bloqué
    expect((await wd(o.c)).status).toBe(409);
    await endEvent(-9);
    expect((await o.c.get("/organizer/finance")).body.available).toBe(27000);
    expect((await wd(o.c, { amount: 4999 })).status).toBe(400);
    expect((await wd(o.c, { amount: 27001 })).status).toBe(409);
    expect((await wd(o.c, { method: "Paypal" })).status).toBe(400);
    expect((await wd(o.c, { phone: "123" })).status).toBe(400);
    expect((await wd(o.c, { amount: 20000 })).status).toBe(201);
    expect((await wd(o.c, { amount: 5000 })).body.error.code).toBe("PENDING_EXISTS");
    const f = (await o.c.get("/organizer/finance")).body;
    expect(f.pending).toBe(20000); expect(f.available).toBe(7000);
  });
  it("deux demandes simultanées : une seule passe", async () => {
    const { o, endEvent } = await world(3); await endEvent();
    const rs = await Promise.all([wd(o.c, { amount: 27000 }), wd(o.c, { amount: 27000 }), wd(o.c, { amount: 27000 })]);
    expect(rs.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await prisma.withdrawal.count()).toBe(1);
  });
  it("admin verse : le disponible diminue, pas de double versement, refus libère le montant", async () => {
    const { o, a, endEvent } = await world(3); await endEvent();
    const w = (await wd(o.c, { amount: 10000 })).body.withdrawal;
    expect((await o.c.post(`/admin/withdrawals/${w.id}/pay`).send({})).status).toBe(403);
    expect((await a.c.post(`/admin/withdrawals/${w.id}/pay`).send({})).status).toBe(200);
    expect((await a.c.post(`/admin/withdrawals/${w.id}/pay`).send({})).status).toBe(409);
    let f = (await o.c.get("/organizer/finance")).body;
    expect(f.paidOut).toBe(10000); expect(f.available).toBe(17000);
    const w2 = (await wd(o.c, { amount: 5000 })).body.withdrawal;
    expect((await a.c.post(`/admin/withdrawals/${w2.id}/reject`).send({})).status).toBe(200);
    f = (await o.c.get("/organizer/finance")).body; expect(f.available).toBe(17000);
  });
  it("suspension de l'événement entre la demande et le versement : versement refusé", async () => {
    const { o, a, id, endEvent } = await world(3); await endEvent();
    const w = (await wd(o.c, { amount: 20000 })).body.withdrawal;
    await a.c.post(`/admin/events/${id}/suspend`).send({});
    const r = await a.c.post(`/admin/withdrawals/${w.id}/pay`).send({});
    expect(r.status).toBe(409); expect(r.body.error.code).toBe("INSUFFICIENT");
  });
  it("changer la commission n'affecte que les ventes futures", async () => {
    const { o, a } = await world(1);
    expect((await a.c.put("/admin/settings").send({ commissionRate: 0.5 })).status).toBe(400);
    expect((await a.c.put("/admin/settings").send({ commissionRate: 0.2 })).status).toBe(200);
    expect((await o.c.get("/organizer/finance")).body.commission).toBe(1000);
    expect((await o.c.put("/admin/settings").send({ commissionRate: 0 })).status).toBe(403);
  });
  it("remboursement accepté : le montant sort du net ; refusé après la fin de l'événement", async () => {
    const { o, a, c, endEvent } = await world(2);
    const t = (await c.c.get("/me/tickets")).body.tickets[0];
    await c.c.post(`/tickets/${t.id}/refund-request`).send({ reason: "Je ne peux plus venir" });
    const rf = (await a.c.get("/admin/refunds?status=PENDING")).body.refunds[0];
    expect((await a.c.post(`/admin/refunds/${rf.id}/approve`).send({})).status).toBe(200);
    expect((await o.c.get("/organizer/finance")).body).toMatchObject({ gross: 10000, commission: 1000, net: 9000 });
    await endEvent();
    const t2 = (await c.c.get("/me/tickets")).body.tickets.find((x: any) => x.status === "VALID");
    expect((await c.c.post(`/tickets/${t2.id}/refund-request`).send({ reason: "Trop tard pour cela" })).status).toBe(409);
  });
  it("accès : un client/anonyme n'accède ni aux finances ni aux routes admin ; isolement entre organisateurs", async () => {
    const { o } = await world(1); const cl = await loginAs("CLIENT"); const o2 = await loginAs("ORGANIZER");
    for (const [m, u] of [["get", "/organizer/finance"], ["get", "/organizer/payments.csv"], ["get", "/admin/finance"], ["get", "/admin/users"], ["get", "/admin/activity"]] as const) {
      expect((await (cl.c as any)[m](u)).status).toBe(403);
      expect((await (client() as any)[m](u)).status).toBe(401);
    }
    expect((await o2.c.get("/admin/users")).status).toBe(403);
    expect((await o2.c.get("/organizer/finance")).body.gross).toBe(0);
    expect((await o.c.get("/organizer/finance")).body.gross).toBe(10000);
  });
  it("CSV : formules neutralisées, ventes de l'organisateur seulement", async () => {
    expect(csvCell("=HYPERLINK(1)")).toBe(`"'=HYPERLINK(1)"`);
    expect(csvCell("-1+1")).toBe(`"'-1+1"`); expect(csvCell("@x")).toBe(`"'@x"`); expect(csvCell('a"b')).toBe('"a""b"');
    const { o } = await world(2);
    const r = await o.c.get("/organizer/payments.csv");
    expect(r.headers["content-type"]).toMatch(/text\/csv/);
    expect(r.text.split("\r\n")).toHaveLength(3);
  });
  it("admin : suspendre un utilisateur coupe ses sessions ; on ne touche pas aux admins", async () => {
    const a = await loginAs("ADMIN"); const a2 = await loginAs("ADMIN"); const cl = await loginAs("CLIENT");
    expect((await cl.c.get("/me")).status).toBe(200);
    expect((await a.c.patch(`/admin/users/${cl.user.id}`).send({ status: "SUSPENDED" })).status).toBe(200);
    expect((await cl.c.get("/me")).status).toBe(401);
    expect((await a.c.patch(`/admin/users/${a2.user.id}`).send({ status: "SUSPENDED" })).status).toBe(400);
    expect((await a.c.patch(`/admin/users/${a.user.id}`).send({ status: "SUSPENDED" })).status).toBe(400);
    expect((await a.c.get("/admin/activity")).body.logs.length).toBeGreaterThan(0);
  });
});

describe("versement : confirmation par code frais", () => {
  it("avec 2FA activée, le versement exige un code neuf ; sans code ou code rejoué → refusé", async () => {
    const OTPAuth = await import("otpauth");
    const { o, a, endEvent } = await world(3); await endEvent();
    const w = (await wd(o.c, { amount: 10000 })).body.withdrawal;
    const { prisma } = await import("../src/db.js"); const { encryptSecret } = await import("../src/lib/mfa.js");
    const secret = new OTPAuth.Secret({ size: 20 }).base32;
    await prisma.user.update({ where: { id: a.user.id }, data: { mfaEnabled: true, mfaSecretEnc: encryptSecret(secret), mfaLastStep: Math.floor(Date.now() / 30000) - 1 } });
    const code = (off = 0) => new OTPAuth.TOTP({ algorithm: "SHA1", digits: 6, period: 30, secret: OTPAuth.Secret.fromBase32(secret) }).generate({ timestamp: Date.now() + off * 30000 });
    const r0 = await a.c.post(`/admin/withdrawals/${w.id}/pay`).send({});
    expect(r0.status).toBe(401); expect(r0.body.error.code).toBe("OTP_REQUIRED");
    expect((await a.c.post(`/admin/withdrawals/${w.id}/pay`).send({ otp: "111111" })).status).toBe(401);
    expect((await a.c.post(`/admin/withdrawals/${w.id}/pay`).send({ otp: code() })).status).toBe(200);
    const w2 = (await wd(o.c, { amount: 5000 })).body.withdrawal;
    expect((await a.c.post(`/admin/withdrawals/${w2.id}/pay`).send({ otp: code() })).status).toBe(401); // même code : rejeu refusé
    expect((await a.c.post(`/admin/withdrawals/${w2.id}/pay`).send({ otp: code(1) })).status).toBe(200);
  });
});
