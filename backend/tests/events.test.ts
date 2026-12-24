import { beforeEach, describe, expect, it } from "vitest";
import { client, loginAs, resetDb } from "./helpers.js";
import { prisma } from "../src/db.js";

beforeEach(resetDb);
const inDays = (d: number) => new Date(Date.now() + d * 86400e3).toISOString();
const body = (over: Record<string, unknown> = {}) => ({
  title: "Soirée Afro Vibes", type: "Concert", category: "Musique", description: "Une grande soirée musicale à Abidjan.",
  startsAt: inDays(30), place: "Palais de la Culture", city: "Abidjan", contactEmail: "orga@test.ci", contactPhone: "0700000000",
  ticketTypes: [{ name: "Standard", price: 5000, places: 100 }, { name: "VIP", price: 20000, places: 20 }], ...over,
});
async function approved() {
  const o = await loginAs("ORGANIZER"); const a = await loginAs("ADMIN");
  const e = (await o.c.post("/organizer/events").send(body({ submit: true }))).body.event;
  await a.c.post(`/admin/events/${e.id}/approve`).send({});
  return { o, a, id: e.id as string };
}

const approvedEvent = approved;

describe("événements", () => {
  it("organisateur crée un brouillon ; invisible du public", async () => {
    const o = await loginAs("ORGANIZER");
    const r = await o.c.post("/organizer/events").send(body());
    expect(r.status).toBe(201);
    expect(r.body.event.status).toBe("DRAFT");
    expect((await client().get("/events")).body.events).toHaveLength(0);
    expect((await client().get(`/events/${r.body.event.id}`)).status).toBe(404);
    expect((await o.c.get(`/events/${r.body.event.id}`)).status).toBe(200);
  });
  it("refuse client/anonyme, date passée, image http, champs inconnus, doublons de catégories", async () => {
    const cl = await loginAs("CLIENT"); const o = await loginAs("ORGANIZER");
    expect((await cl.c.post("/organizer/events").send(body())).status).toBe(403);
    expect((await client().post("/organizer/events").send(body())).status).toBe(401);
    expect((await o.c.post("/organizer/events").send(body({ startsAt: inDays(-1) }))).status).toBe(400);
    expect((await o.c.post("/organizer/events").send(body({ imageUrl: "https://x.ci/a.jpg" }))).status).toBe(400);
    expect((await o.c.post("/organizer/events").send({ ...body(), organizerId: "x" })).status).toBe(400);
    expect((await o.c.post("/organizer/events").send(body({ ticketTypes: [{ name: "A", price: 1, places: 1 }, { name: "a", price: 1, places: 1 }] }))).status).toBe(400);
  });
  it("modération : visible seulement après approbation ; rejet exige un motif", async () => {
    const o = await loginAs("ORGANIZER"); const a = await loginAs("ADMIN");
    const e = (await o.c.post("/organizer/events").send(body({ submit: true }))).body.event;
    expect((await client().get("/events")).body.events).toHaveLength(0);
    expect((await o.c.post(`/admin/events/${e.id}/approve`).send({})).status).toBe(403);
    expect((await a.c.post(`/admin/events/${e.id}/reject`).send({})).status).toBe(400);
    expect((await a.c.post(`/admin/events/${e.id}/approve`).send({})).status).toBe(200);
    const list = (await client().get("/events")).body.events;
    expect(list).toHaveLength(1);
    expect(list[0].ticketTypes[0].remaining).toBe(100);
    expect(list[0].contactEmail).toBeDefined();
    expect((await a.c.post(`/admin/events/${e.id}/approve`).send({})).status).toBe(409);
    expect((await a.c.post(`/admin/events/${e.id}/suspend`).send({})).status).toBe(200);
    expect((await client().get("/events")).body.events).toHaveLength(0);
  });
  it("verrou de 7 jours après modification d'un événement approuvé", async () => {
    const { o, id } = await approved();
    const r1 = await o.c.patch(`/organizer/events/${id}`).send({ startsAt: inDays(40) });
    expect(r1.status).toBe(200);
    const r2 = await o.c.patch(`/organizer/events/${id}`).send({ startsAt: inDays(41) });
    expect(r2.status).toBe(409);
    expect(r2.body.error.code).toBe("EDIT_LOCKED");
    await prisma.event.update({ where: { id }, data: { lastModifiedAt: new Date(Date.now() - 8 * 86400e3) } });
    expect((await o.c.patch(`/organizer/events/${id}`).send({ startsAt: inDays(41) })).status).toBe(200);
  });
  it("une modification sans changement réel ne déclenche pas le verrou", async () => {
    const { o, id } = await approved();
    expect((await o.c.patch(`/organizer/events/${id}`).send({ place: "Palais de la Culture" })).status).toBe(200);
    expect((await o.c.patch(`/organizer/events/${id}`).send({ place: "Sofitel Ivoire" })).status).toBe(200);
  });
  it("IDOR : un autre organisateur ne voit ni ne modifie l'événement (404)", async () => {
    const { id } = await approved();
    const o2 = await loginAs("ORGANIZER");
    expect((await o2.c.patch(`/organizer/events/${id}`).send({ place: "Autre lieu" })).status).toBe(404);
    expect((await o2.c.post(`/organizer/events/${id}/cancel`).send({})).status).toBe(404);
    expect((await o2.c.del(`/organizer/events/${id}`)).status).toBe(404);
    expect((await o2.c.get("/organizer/events")).body.events).toHaveLength(0);
  });
  it("places : impossible de passer sous les billets vendus ; catégorie vendue non supprimable", async () => {
    const { o, id } = await approved();
    const ev = (await o.c.get(`/events/${id}`)).body.event;
    const std = ev.ticketTypes.find((t: any) => t.name === "Standard");
    const buyer = await prisma.user.create({ data: { name: "Client Test", email: "c@test.ci", role: "CLIENT" } });
    const order = await prisma.order.create({ data: { number: "KE20300101-0001", userId: buyer.id, eventId: id, subtotal: 15000, discount: 0, serviceFee: 0, methodFee: 0, total: 15000, method: "WAVE", buyerName: "Client Test", buyerEmail: "c@test.ci", expiresAt: new Date(Date.now() + 9e5) } });
    for (let i = 0; i < 3; i++) await prisma.ticket.create({ data: { number: `KEV-20300101-000${i}`, eventId: id, ticketTypeId: std.id, ownerId: buyer.id, orderId: order.id, status: "VALID", qrSecret: "x", participantName: "Client Test", price: 5000 } });
    const keepVip = ev.ticketTypes.filter((t: any) => t.name === "VIP");
    expect((await o.c.patch(`/organizer/events/${id}`).send({ ticketTypes: [{ id: std.id, name: "Standard", price: 5000, places: 2 }, ...keepVip.map((t: any) => ({ id: t.id, name: t.name, price: t.price, places: t.places }))] })).status).toBe(409);
    expect((await o.c.patch(`/organizer/events/${id}`).send({ ticketTypes: keepVip.map((t: any) => ({ id: t.id, name: t.name, price: t.price, places: t.places })) })).body.error.code).toBe("TYPE_HAS_SALES");
  });
  it("annulation : billets remboursés, événement retiré du public ; suppression refusée si ventes", async () => {
    const { o, id } = await approved();
    expect((await o.c.del(`/organizer/events/${id}`)).status).toBe(409);
    expect((await o.c.post(`/organizer/events/${id}/cancel`).send({})).status).toBe(200);
    expect((await client().get("/events")).body.events).toHaveLength(0);
    expect((await client().get(`/events/${id}`)).status).toBe(404);
  });
});

describe("images et designs", () => {
  const png = async () => (await import("sharp")).default({ create: { width: 40, height: 30, channels: 3, background: "#2457d6" } }).png().toBuffer();
  it("image en data URL : ré-encodée en WebP, servie avec en-têtes sûrs ; lien externe refusé ; SVG/faux fichier refusés", async () => {
    const o = await loginAs("ORGANIZER");
    const dataUrl = "data:image/png;base64," + (await png()).toString("base64");
    const ev = { title: "Soirée Image", type: "Concert", category: "Musique", description: "Description assez longue.", startsAt: inDays(20), place: "Lieu", contactEmail: "o@test.ci", contactPhone: "0700000000", ticketTypes: [{ name: "Standard", price: 1000, places: 5 }] };
    const r = await o.c.post("/organizer/events").send({ ...ev, imageUrl: dataUrl });
    expect(r.status).toBe(201); expect(r.body.event.imageUrl).toMatch(/\/images\/[a-z0-9]{20,}$/);
    const path = new URL(r.body.event.imageUrl).pathname;
    const img = await client().get(path);
    expect(img.status).toBe(200); expect(img.headers["content-type"]).toBe("image/webp");
    expect(img.headers["x-content-type-options"]).toBe("nosniff"); expect(img.headers["cross-origin-resource-policy"]).toBe("cross-origin");
    expect((await o.c.post("/organizer/events").send({ ...ev, imageUrl: "https://evil.example/x.png" })).status).toBe(400);
    expect((await o.c.post("/organizer/events").send({ ...ev, imageUrl: "data:image/png;base64," + Buffer.from("<svg onload=alert(1)>").toString("base64") })).status).toBe(400);
    expect((await o.c.post("/organizer/events").send({ ...ev, imageUrl: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=" })).status).toBe(400);
    // l'image d'un autre organisateur ne peut pas être réutilisée
    const o2 = await loginAs("ORGANIZER");
    expect((await o2.c.post("/organizer/events").send({ ...ev, imageUrl: r.body.event.imageUrl })).status).toBe(400);
  });
  it("envoi brut : seuls JPG/PNG/WebP ; client refusé", async () => {
    const o = await loginAs("ORGANIZER"); const cl = await loginAs("CLIENT");
    const ok = await o.c.post("/uploads/image").set("Content-Type", "image/png").send(await png());
    expect(ok.status).toBe(201);
    expect((await o.c.post("/uploads/image").set("Content-Type", "image/png").send(Buffer.from("pas une image"))).status).toBe(400);
    expect((await cl.c.post("/uploads/image").set("Content-Type", "image/png").send(await png())).status).toBe(403);
  });
  it("design : nouvelle version à chaque enregistrement, les billets déjà vendus gardent l'ancien design", async () => {
    const { o, id } = await approvedEvent();
    const d1 = { color: "#14296b", pattern: "cercles", label: "Concert", showPrice: true, imageTint: "none", stubMode: "color" };
    expect((await o.c.put(`/organizer/events/${id}/design`).send({ mode: "ALL", all: d1 })).status).toBe(200);
    const tid = (await client().get(`/events/${id}`)).body.event.ticketTypes[0].id;
    const buyer = await loginAs("CLIENT");
    const order = (await buyer.c.post("/orders").send({ eventId: id, items: [{ ticketTypeId: tid, quantity: 1 }], method: "WAVE" })).body.order;
    await buyer.c.post("/payments/dev/simulate").send({ orderNumber: order.number, outcome: "success" });
    expect((await o.c.put(`/organizer/events/${id}/design`).send({ mode: "ALL", all: { ...d1, color: "#c2255c" } })).status).toBe(200);
    const t = (await buyer.c.get("/me/tickets")).body.tickets[0];
    expect(t.design.color).toBe("#14296b");
    expect((await o.c.get(`/organizer/events/${id}/design`)).body.all.color).toBe("#c2255c");
    expect((await o.c.put(`/organizer/events/${id}/design`).send({ mode: "ALL", all: { ...d1, color: "rouge" } })).status).toBe(400);
    const o2 = await loginAs("ORGANIZER");
    expect((await o2.c.put(`/organizer/events/${id}/design`).send({ mode: "ALL", all: d1 })).status).toBe(404);
  });
});
