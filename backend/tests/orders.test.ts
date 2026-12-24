import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { app, client, loginAs, resetDb, ORIGIN } from "./helpers.js";
import { prisma } from "../src/db.js";
import { sign } from "../src/services/payments.js";
import { price } from "../src/services/orders.js";
import { config } from "../src/config.js";
import { expireOrders } from "../src/services/orders.js";

beforeEach(resetDb);
const inDays = (d: number) => new Date(Date.now() + d * 86400e3).toISOString();

async function setup(places = 5) {
  const o = await loginAs("ORGANIZER"); const a = await loginAs("ADMIN");
  const e = (await o.c.post("/organizer/events").send({ title: "Festival Test", type: "Concert", category: "Musique", description: "Description assez longue.", startsAt: inDays(10), place: "Lieu", contactEmail: "o@test.ci", contactPhone: "0700000000", submit: true, ticketTypes: [{ name: "Standard", price: 10000, places }, { name: "Gratuit", price: 0, places: 10 }] })).body.event;
  await a.c.post(`/admin/events/${e.id}/approve`).send({});
  const ev = (await client().get(`/events/${e.id}`)).body.event;
  const std = ev.ticketTypes.find((t: any) => t.name === "Standard").id, free = ev.ticketTypes.find((t: any) => t.name === "Gratuit").id;
  return { o, a, id: e.id as string, std, free };
}
const buy = (c: any, id: string, ticketTypeId: string, quantity = 1, extra: any = {}) => c.post("/orders").send({ eventId: id, items: [{ ticketTypeId, quantity }], method: "WAVE", ...extra });
const hook = (body: object, ts = String(Date.now()), badSig = false) => {
  const raw = JSON.stringify(body);
  return request(app).post("/payments/webhook").set("Content-Type", "application/json").set("X-KE-Timestamp", ts).set("X-KE-Signature", badSig ? "0".repeat(64) : sign(ts, raw)).send(raw);
};

describe("calcul des montants", () => {
  it("remise répartie, frais de service arrondis à 500, frais carte", () => {
    const p = price([10000, 10000, 5000], 10, "CARD");
    expect(p.subtotal).toBe(25000); expect(p.discount).toBe(2500);
    expect(p.net.reduce((a, b) => a + b, 0)).toBe(22500);
    expect(p.serviceFee).toBe(1000); expect(p.methodFee).toBe(300); expect(p.total).toBe(22500 + 1000 + 300);
    expect(price([0], 0, "FREE").total).toBe(0);
  });
});

describe("commandes et paiement", () => {
  it("achat → paiement confirmé par webhook signé → billet valide + commission 10 % figée", async () => {
    const { id, std } = await setup(); const c = await loginAs("CLIENT");
    const r = await buy(c.c, id, std, 2);
    expect(r.status).toBe(201);
    const o = r.body.order;
    expect(o.status).toBe("PENDING"); expect(o.total).toBe(20000 + 1000);
    expect(o.tickets.every((t: any) => t.qr === null)).toBe(true); // pas de QR avant paiement
    const w = await hook({ eventId: "evt-0001", type: "payment.succeeded", orderNumber: o.number, amount: o.total });
    expect(w.status).toBe(200); expect(w.body.status).toBe("confirmed");
    const pays = await prisma.payment.findMany({ where: { order: { number: o.number } } });
    expect(pays.every((p) => p.status === "SUCCESS" && p.amount === 10000 && p.commission === 1000)).toBe(true);
    const t = await c.c.get("/me/tickets");
    expect(t.body.tickets).toHaveLength(2); expect(t.body.tickets[0].qr).toMatch(/^KEV-\d{8}-\d{4}\.[0-9a-f]{20}$/);
  });
  it("webhook : mauvaise signature, horodatage périmé, doublon, mauvais montant", async () => {
    const { id, std } = await setup(); const c = await loginAs("CLIENT");
    const o = (await buy(c.c, id, std)).body.order;
    const ev = { eventId: "evt-0002", type: "payment.succeeded", orderNumber: o.number, amount: o.total };
    expect((await hook(ev, undefined, true)).status).toBe(401);
    expect((await hook(ev, String(Date.now() - 3600e3))).status).toBe(401);
    expect((await hook({ ...ev, eventId: "evt-0003", amount: 1 })).status).toBe(422);
    expect((await prisma.order.findUniqueOrThrow({ where: { number: o.number } })).status).toBe("PENDING");
    expect((await hook(ev)).body.status).toBe("confirmed");
    expect((await hook(ev)).body.status).toBe("duplicate");
    expect((await request(app).post("/payments/webhook").send(ev)).status).toBe(401); // sans signature
  });
  it("jamais de sur-vente : 8 achats simultanés pour 5 places", async () => {
    const { id, std } = await setup(5);
    const users = await Promise.all(Array.from({ length: 8 }, () => loginAs("CLIENT")));
    const rs = await Promise.all(users.map((u) => buy(u.c, id, std)));
    expect(rs.filter((r) => r.status === 201)).toHaveLength(5);
    expect(rs.filter((r) => r.status === 409 && r.body.error.code === "SOLD_OUT")).toHaveLength(5 - 2);
    expect(await prisma.ticket.count({ where: { ticketType: { id: std } } })).toBe(5);
  });
  it("réservation expirée : places libérées, paiement tardif réactive si possible", async () => {
    const { id, std } = await setup(1); const c1 = await loginAs("CLIENT"); const c2 = await loginAs("CLIENT");
    const o1 = (await buy(c1.c, id, std)).body.order;
    expect((await buy(c2.c, id, std)).status).toBe(409);
    await prisma.order.update({ where: { number: o1.number }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await expireOrders()).toBe(1);
    const o2 = (await buy(c2.c, id, std)).body.order; expect(o2.status).toBe("PENDING");
    // le premier client paie quand même après expiration, mais la place est prise
    const late = await hook({ eventId: "evt-late", type: "payment.succeeded", orderNumber: o1.number, amount: o1.total });
    expect(late.body.status).toBe("late_payment_needs_refund");
  });
  it("le client ne peut pas fixer les prix ; champs inconnus et rôles refusés", async () => {
    const { id, std, o } = await setup(); const c = await loginAs("CLIENT");
    expect((await buy(c.c, id, std, 1, { total: 1 })).status).toBe(400);
    expect((await buy(c.c, id, std, 11)).status).toBe(400);
    expect((await buy(o.c, id, std)).status).toBe(403);
    expect((await buy(client(), id, std)).status).toBe(401);
    expect((await buy(c.c, id, "cl" + "x".repeat(20))).status).toBe(400);
  });
  it("billets gratuits confirmés immédiatement ; méthode forcée à FREE", async () => {
    const { id, free } = await setup(); const c = await loginAs("CLIENT");
    const r = await buy(c.c, id, free, 2, { method: "FREE" });
    expect(r.body.order.status).toBe("CONFIRMED"); expect(r.body.order.total).toBe(0);
    expect((await c.c.get("/me/tickets")).body.tickets).toHaveLength(2);
  });
  it("code promo : remise, plafond d'utilisations", async () => {
    const { id, std } = await setup(); const c = await loginAs("CLIENT");
    await prisma.promoCode.create({ data: { code: "KIFF10", pct: 10, eventId: id, maxUses: 1 } });
    const r = await buy(c.c, id, std, 1, { promoCode: "kiff10" });
    expect(r.body.order.discount).toBe(1000);
    expect((await buy(c.c, id, std, 1, { promoCode: "KIFF10" })).body.error.code).toBe("PROMO_EXHAUSTED");
    expect((await buy(c.c, id, std, 1, { promoCode: "NOPE" })).body.error.code).toBe("PROMO_INVALID");
  });
  it("simulation de paiement : propriétaire seulement", async () => {
    const { id, std } = await setup(); const c = await loginAs("CLIENT"); const d = await loginAs("CLIENT");
    const o = (await buy(c.c, id, std)).body.order;
    expect((await d.c.post("/payments/dev/simulate").send({ orderNumber: o.number, outcome: "success" })).status).toBe(403);
    expect((await c.c.post("/payments/dev/simulate").send({ orderNumber: o.number, outcome: "success" })).body.status).toBe("confirmed");
    expect((await d.c.get(`/orders/${o.number}`)).status).toBe(404);
  });
});

async function paidTicket() {
  const s = await setup(); const c = await loginAs("CLIENT");
  const o = (await buy(c.c, s.id, s.std)).body.order;
  await c.c.post("/payments/dev/simulate").send({ orderNumber: o.number, outcome: "success" });
  const t = (await c.c.get("/me/tickets")).body.tickets[0];
  return { ...s, c, t };
}

describe("transfert, remboursement", () => {
  it("transfert : l'ancien QR devient invalide, le nouveau propriétaire reçoit un nouveau QR", async () => {
    const { c, t, o, id } = await paidTicket(); const d = await loginAs("CLIENT");
    await prisma.staffLink.create({ data: { eventId: id, token: "x".repeat(22) } });
    expect((await c.c.post(`/tickets/${t.id}/transfer`).send({ email: "inconnu@test.ci" })).status).toBe(400);
    expect((await c.c.post(`/tickets/${t.id}/transfer`).send({ email: d.user.email })).status).toBe(200);
    expect((await d.c.get("/me/tickets")).body.tickets[0].qr).not.toBe(t.qr);
    expect((await c.c.get(`/tickets/${t.id}`)).status).toBe(404);
    const old = await o.c.post("/staff/scan").send({ eventId: id, qr: t.qr });
    expect(old.body.code).toBe("INVALID");
  });
  it("remboursement : demande unique par billet", async () => {
    const { c, t } = await paidTicket();
    expect((await c.c.post(`/tickets/${t.id}/refund-request`).send({ reason: "Indisponible ce jour" })).status).toBe(201);
    expect((await c.c.post(`/tickets/${t.id}/refund-request`).send({ reason: "Indisponible ce jour" })).status).toBe(409);
  });
});

describe("scan et staff", () => {
  it("scan : OK une seule fois, puis ALREADY_USED ; QR falsifié ; autre événement ; accès croisés", async () => {
    const { o, id, t } = await paidTicket();
    const ok = await o.c.post("/staff/scan").send({ eventId: id, qr: t.qr });
    expect(ok.body.result).toBe("OK");
    expect((await o.c.post("/staff/scan").send({ eventId: id, qr: t.qr })).body.code).toBe("ALREADY_USED");
    const num = t.qr.split(".")[0];
    expect((await o.c.post("/staff/scan").send({ eventId: id, qr: `${num}.${"a".repeat(20)}` })).body.code).toBe("INVALID");
    const o2 = await loginAs("ORGANIZER");
    expect((await o2.c.post("/staff/scan").send({ eventId: id, qr: t.qr })).status).toBe(404);
    const s2 = await setup();
    const wrong = await s2.o.c.post("/staff/scan").send({ eventId: s2.id, qr: t.qr });
    expect(wrong.body.code).toBe("WRONG_EVENT");
  });
  it("scans simultanés du même billet : un seul passe", async () => {
    const { o, id, t } = await paidTicket();
    const rs = await Promise.all(Array.from({ length: 6 }, () => o.c.post("/staff/scan").send({ eventId: id, qr: t.qr })));
    expect(rs.filter((r) => r.body.result === "OK")).toHaveLength(1);
  });
  it("flux staff : création, lien, accès par lien + code, scan limité à son événement", async () => {
    const { o, id, t } = await paidTicket();
    const other = await setup();
    const st = await o.c.post("/organizer/staff").send({ name: "Koffi Yao", eventIds: [id] });
    expect(st.status).toBe(201); expect(st.body.code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    const raw = await prisma.user.findUniqueOrThrow({ where: { id: st.body.staff.id } });
    expect(JSON.stringify(raw)).not.toContain(st.body.code); // seul le HMAC est stocké
    const { token } = (await o.c.post(`/organizer/events/${id}/staff-link`).send({})).body;
    const s = client();
    expect((await s.post("/staff/access").send({ token, code: "ZZZZ-ZZZZ" })).status).toBe(401);
    expect((await s.post("/staff/access").send({ token: "y".repeat(22), code: st.body.code })).status).toBe(401);
    expect((await s.post("/staff/access").send({ token, code: st.body.code.toLowerCase() })).status).toBe(200);
    expect((await s.post("/staff/scan").send({ eventId: id, qr: t.qr })).body.result).toBe("OK");
    expect((await s.post("/staff/scan").send({ eventId: other.id, qr: t.qr })).status).toBe(404);
    expect((await s.get("/organizer/staff")).status).toBe(403);
    // un code staff d'un autre événement ne marche pas avec ce lien
    const st2 = await other.o.c.post("/organizer/staff").send({ name: "Awa Bamba", eventIds: [other.id] });
    expect((await client().post("/staff/access").send({ token, code: st2.body.code })).status).toBe(401);
    // renouveler le code coupe l'ancien ; suspendre coupe la session
    const rc = await o.c.post(`/organizer/staff/${st.body.staff.id}/reset-code`).send({});
    expect((await s.get("/staff/events")).status).toBe(401);
    expect((await client().post("/staff/access").send({ token, code: st.body.code })).status).toBe(401);
    expect((await client().post("/staff/access").send({ token, code: rc.body.code })).status).toBe(200);
  });
  it("le staff ne peut pas gérer le staff d'un autre organisateur", async () => {
    const { o, id } = await setup(); const o2 = await loginAs("ORGANIZER");
    const st = await o.c.post("/organizer/staff").send({ name: "Koffi Yao", eventIds: [id] });
    expect((await o2.c.post(`/organizer/staff/${st.body.staff.id}/reset-code`).send({})).status).toBe(404);
    expect((await o2.c.post("/organizer/staff").send({ name: "Awa Bamba", eventIds: [id] })).status).toBe(400);
  });
});

describe("aperçu promo et mes remboursements", () => {
  it("promo-check : valide, invalide ; liste de mes demandes isolée par client", async () => {
    const { id, std } = await setup(); const c = await loginAs("CLIENT"); const d = await loginAs("CLIENT");
    await prisma.promoCode.create({ data: { code: "VIP20", pct: 20, eventId: id } });
    expect((await c.c.post(`/events/${id}/promo-check`).send({ code: "vip20" })).body.pct).toBe(20);
    expect((await c.c.post(`/events/${id}/promo-check`).send({ code: "NOPE" })).status).toBe(400);
    const o = (await buy(c.c, id, std)).body.order;
    await c.c.post("/payments/dev/simulate").send({ orderNumber: o.number, outcome: "success" });
    const t = (await c.c.get("/me/tickets")).body.tickets[0];
    await c.c.post(`/tickets/${t.id}/refund-request`).send({ reason: "Empêchement de dernière minute" });
    expect((await c.c.get("/me/refund-requests")).body.refundRequests).toHaveLength(1);
    expect((await d.c.get("/me/refund-requests")).body.refundRequests).toHaveLength(0);
  });
});
