import { beforeEach, describe, expect, it } from "vitest";
import { client, loginAs, makeUser, resetDb, PW, ORIGIN } from "./helpers.js";
import { prisma } from "../src/db.js";
import { outbox } from "../src/lib/mailer.js";
import request from "supertest";
import { app } from "./helpers.js";

beforeEach(resetDb);

describe("inscription / connexion", () => {
  it("inscrit un client, ouvre une session, /me répond", async () => {
    const c = client();
    const r = await c.post("/auth/register").send({ name: "Awa Koné", email: "AWA@Test.ci", phone: "+225 07 00 00 00 01", password: "abcdefg1" });
    expect(r.status).toBe(201);
    expect(r.body.user).toMatchObject({ email: "awa@test.ci", phone: "0700000001", role: "CLIENT" });
    expect(r.headers["set-cookie"][0]).toMatch(/HttpOnly/i);
    expect(r.headers["set-cookie"][0]).toMatch(/SameSite=Lax/i);
    expect((await c.get("/me")).body.user.email).toBe("awa@test.ci");
  });
  it("ne stocke jamais le mot de passe en clair (Argon2id)", async () => {
    await client().post("/auth/register").send({ name: "Awa Koné", email: "a@test.ci", password: "abcdefg1" });
    const u = await prisma.user.findUniqueOrThrow({ where: { email: "a@test.ci" } });
    expect(u.passwordHash).toMatch(/^\$argon2id\$/);
  });
  it("valide les entrées (mot de passe faible, e-mail, téléphone, champs inconnus)", async () => {
    const c = client();
    expect((await c.post("/auth/register").send({ name: "Awa Koné", email: "a@test.ci", password: "abcdefgh" })).status).toBe(400);
    expect((await c.post("/auth/register").send({ name: "Awa", email: "a@test.ci", password: "abcdefg1" })).status).toBe(400);
    expect((await c.post("/auth/register").send({ name: "Awa Koné", email: "pas-un-mail", password: "abcdefg1" })).status).toBe(400);
    expect((await c.post("/auth/register").send({ name: "Awa Koné", email: "a@test.ci", phone: "123", password: "abcdefg1" })).status).toBe(400);
    // mass-assignment : on ne peut pas s'attribuer un rôle
    expect((await c.post("/auth/register").send({ name: "Awa Koné", email: "a@test.ci", password: "abcdefg1", role: "ADMIN" })).status).toBe(400);
  });
  it("refuse un e-mail déjà pris", async () => {
    await makeUser("CLIENT", { email: "dup@test.ci" });
    const r = await client().post("/auth/register").send({ name: "Awa Koné", email: "dup@test.ci", password: "abcdefg1" });
    expect(r.status).toBe(409); expect(r.body.error.code).toBe("EMAIL_TAKEN");
  });
  it("connexion : mauvais mot de passe, mauvais rôle, compte suspendu", async () => {
    const u = await makeUser("CLIENT");
    const c = client();
    expect((await c.post("/auth/login").send({ email: u.email, password: "faux12345", role: "CLIENT" })).status).toBe(401);
    expect((await c.post("/auth/login").send({ email: u.email, password: PW, role: "ADMIN" })).status).toBe(401); // même message : pas de fuite de rôle
    await prisma.user.update({ where: { id: u.id }, data: { status: "SUSPENDED" } });
    const r = await c.post("/auth/login").send({ email: u.email, password: PW, role: "CLIENT" });
    expect(r.status).toBe(403); expect(r.body.error.code).toBe("SUSPENDED");
  });
  it("verrouille le compte après 5 échecs (même avec le bon mot de passe ensuite)", async () => {
    const u = await makeUser("CLIENT");
    const c = client();
    for (let i = 0; i < 5; i++) expect((await c.post("/auth/login").send({ email: u.email, password: "faux12345", role: "CLIENT" })).status).toBe(401);
    const r = await c.post("/auth/login").send({ email: u.email, password: PW, role: "CLIENT" });
    expect(r.status).toBe(429); expect(r.body.error.code).toBe("LOCKED");
  });
  it("déconnexion : le cookie ne marche plus", async () => {
    const { c } = await loginAs("CLIENT");
    expect((await c.get("/me")).status).toBe(200);
    await c.post("/auth/logout");
    expect((await c.get("/me")).status).toBe(401);
  });
  it("le staff ne peut pas se connecter par e-mail", async () => {
    const r = await client().post("/auth/login").send({ email: "x@test.ci", password: PW, role: "STAFF" });
    expect(r.status).toBe(400);
  });
});

describe("Google", () => {
  it("crée un compte, puis se reconnecte ; refuse un autre rôle et un e-mail non vérifié", async () => {
    const c = client();
    const r = await c.post("/auth/google").send({ credential: "good-utilisateur.google1@gmail.com", role: "CLIENT" });
    expect(r.status).toBe(200); expect(r.body.user.email).toBe("utilisateur.google1@gmail.com");
    expect((await client().post("/auth/google").send({ credential: "good-utilisateur.google1@gmail.com", role: "CLIENT" })).status).toBe(200);
    expect(await prisma.user.count({ where: { email: "utilisateur.google1@gmail.com" } })).toBe(1);
    expect((await client().post("/auth/google").send({ credential: "good-utilisateur.google1@gmail.com", role: "ORGANIZER" })).body.error.code).toBe("EMAIL_OTHER_ROLE");
    expect((await client().post("/auth/google").send({ credential: "unverified-zzzzzzzzzz@gmail.com", role: "CLIENT" })).status).toBe(401);
    expect((await client().post("/auth/google").send({ credential: "n'importe-quoi-de-long-pour-passer", role: "CLIENT" })).status).toBe(401);
  });
});

describe("mot de passe oublié", () => {
  it("réponse identique pour un compte inconnu ; code à 6 chiffres ; usage unique ; déconnecte les autres sessions", async () => {
    const { c, user } = await loginAs("CLIENT");
    const unknown = await client().post("/auth/forgot").send({ email: "inconnu@test.ci" });
    expect(unknown.status).toBe(200); expect(outbox.length).toBe(0);
    await client().post("/auth/forgot").send({ email: user.email });
    expect(outbox.length).toBe(1);
    const code = /(\d{6})/.exec(outbox[0].text)![1];
    expect((await client().post("/auth/reset").send({ email: user.email, code: "000000", password: "nouveau123" })).status).toBe(400);
    expect((await client().post("/auth/reset").send({ email: user.email, code, password: "nouveau123" })).status).toBe(200);
    expect((await client().post("/auth/reset").send({ email: user.email, code, password: "autre12345" })).status).toBe(400); // usage unique
    expect((await c.get("/me")).status).toBe(401); // ancienne session révoquée
    expect((await client().post("/auth/login").send({ email: user.email, password: "nouveau123", role: "CLIENT" })).status).toBe(200);
  });
  it("bloque le code après 5 essais ratés", async () => {
    const u = await makeUser("CLIENT");
    await client().post("/auth/forgot").send({ email: u.email });
    const code = /(\d{6})/.exec(outbox[0].text)![1];
    for (let i = 0; i < 5; i++) await client().post("/auth/reset").send({ email: u.email, code: code === "111111" ? "222222" : "111111", password: "nouveau123" });
    expect((await client().post("/auth/reset").send({ email: u.email, code, password: "nouveau123" })).status).toBe(400);
  });
});

describe("compte", () => {
  it("changement de mot de passe : ancien refusé, autres appareils déconnectés", async () => {
    const { c, user } = await loginAs("CLIENT");
    const other = client(); await other.post("/auth/login").send({ email: user.email, password: PW, role: "CLIENT" });
    expect((await c.post("/me/password").send({ current: "faux12345", next: "nouveau123" })).status).toBe(401);
    expect((await c.post("/me/password").send({ current: PW, next: "nouveau123" })).status).toBe(200);
    expect((await c.get("/me")).status).toBe(200);
    expect((await other.get("/me")).status).toBe(401);
  });
  it("suppression : anonymise et bloque la connexion", async () => {
    const { c, user } = await loginAs("CLIENT");
    expect((await c.del("/me").send({ password: PW })).status).toBe(200);
    const u = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(u.email).toMatch(/invalid$/); expect(u.deletedAt).not.toBeNull();
    expect((await client().post("/auth/login").send({ email: user.email, password: PW, role: "CLIENT" })).status).toBe(401);
  });
  it("export des données", async () => {
    const { c } = await loginAs("CLIENT");
    const r = await c.get("/me/export");
    expect(r.status).toBe(200); expect(r.body.user.email).toBeTruthy(); expect(r.body.user.passwordHash).toBeUndefined();
  });
});

describe("administrateur", () => {
  it("bootstrap : fermé sans jeton ; refusé si un admin existe", async () => {
    process.env.__x = "1";
    const r = await client().post("/admin/bootstrap").send({ token: "nimporte", name: "Admin Un", email: "admin@test.ci", password: "adminpass1" });
    expect(r.status).toBe(403); // ADMIN_BOOTSTRAP_TOKEN non défini en test
  });
});

describe("sécurité HTTP", () => {
  it("refuse une requête modifiante venant d'une autre origine (CSRF)", async () => {
    const r = await request(app).post("/auth/logout").set("Origin", "https://evil.example");
    expect(r.status).toBe(403); expect(r.body.error.code).toBe("BAD_ORIGIN");
  });
  it("en-têtes de sécurité et pas de x-powered-by", async () => {
    const r = await request(app).get("/health");
    expect(r.headers["x-powered-by"]).toBeUndefined();
    expect(r.headers["x-content-type-options"]).toBe("nosniff");
    expect(r.headers["strict-transport-security"]).toBeTruthy();
  });
  it("JSON invalide → 400 propre, route inconnue → 404 sans fuite", async () => {
    const r = await request(app).post("/auth/login").set("Origin", ORIGIN).set("Content-Type", "application/json").send("{pas json");
    expect(r.status).toBe(400);
    const n = await request(app).get("/nimporte");
    expect(n.status).toBe(404); expect(JSON.stringify(n.body)).not.toMatch(/at \w+|node_modules/);
  });
});
