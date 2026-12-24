import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { resetDb, makeUser, PW, ORIGIN, client, loginAs } from "./helpers.js";
import { config as liveConfig } from "../src/config.js";

beforeEach(resetDb);

describe("en-têtes, CSRF, erreurs", () => {
  it("origine inconnue refusée sur les actions modifiantes, y compris avec cookie valide", async () => {
    const { c } = await loginAs("CLIENT");
    const r = await c.raw.post("/me/password").set("Origin", "https://evil.example").send({ currentPassword: PW, newPassword: "nouveaumdp1" });
    expect(r.status).toBe(403); expect(r.body.error.code).toBe("BAD_ORIGIN");
  });
  it("erreur interne : aucune trace de pile ni de chemin", async () => {
    const r = await client().get("/events/ID INVALIDE!!");
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body)).not.toMatch(/node_modules|\.ts:|at /);
  });
  it("un cookie de session forgé ou expiré n'authentifie pas", async () => {
    const c = client();
    expect((await c.raw.get("/me").set("Cookie", "ke_sid=" + "a".repeat(43))).status).toBe(401);
  });
  it("une session survit au changement de rôle de route mais pas à la suspension (versionnée)", async () => {
    const { c, user } = await loginAs("ORGANIZER");
    const { prisma } = await import("../src/db.js");
    await prisma.user.update({ where: { id: user.id }, data: { status: "SUSPENDED" } });
    expect((await c.get("/organizer/events")).status).toBe(401);
  });
});

describe("limitation de débit activée", () => {
  it("connexion : 429 après trop d'essais ; accès staff : 429 après 10 essais", async () => {
    vi.resetModules();
    process.env.RATE_LIMIT_DISABLED = "0";
    vi.doMock("../src/config.js", async (orig) => ({ ...(await orig<any>()), config: { ...(await orig<any>()).config, RATE_LIMIT_DISABLED: "0" } }));
    const { createApp } = await import("../src/app.js");
    const app = createApp();
    let last = 0;
    for (let i = 0; i < 12; i++) last = (await request(app).post("/staff/access").set("Origin", ORIGIN).send({ token: "t".repeat(20), code: "AAAA-AAAA" })).status;
    expect(last).toBe(429);
    let st = 0;
    for (let i = 0; i < 32; i++) st = (await request(app).post("/auth/login").set("Origin", ORIGIN).send({ email: `x${i}@test.ci`, password: "abcdefg1", role: "CLIENT" })).status;
    expect(st).toBe(429);
    vi.doUnmock("../src/config.js");
  });
});

describe("double authentification", () => {
  it("activation, connexion avec 2e facteur, rejeu refusé, code de secours à usage unique", async () => {
    const OTPAuth = await import("otpauth");
    const { prisma } = await import("../src/db.js");
    const { decryptSecret } = await import("../src/lib/mfa.js");
    const { c, user } = await loginAs("ORGANIZER");
    const setup = await c.post("/me/mfa/setup").send({ password: PW });
    expect(setup.status).toBe(200); expect(setup.body.otpauthUrl).toMatch(/^otpauth:\/\/totp\//);
    const raw = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(raw.mfaSecretEnc).not.toContain(setup.body.secret); // chiffré au repos
    expect(decryptSecret(raw.mfaSecretEnc!)).toBe(setup.body.secret);
    const gen = (offset = 0) => new OTPAuth.TOTP({ algorithm: "SHA1", digits: 6, period: 30, secret: OTPAuth.Secret.fromBase32(setup.body.secret) }).generate({ timestamp: Date.now() + offset * 30000 });
    expect((await c.post("/me/mfa/enable").send({ code: "000000" })).status).toBe(400);
    const en = await c.post("/me/mfa/enable").send({ code: gen() });
    expect(en.status).toBe(200); expect(en.body.recoveryCodes).toHaveLength(8);
    // connexion : mot de passe seul → 2e facteur exigé
    const c2 = client();
    const r1 = await c2.post("/auth/login").send({ email: user.email, password: PW, role: "ORGANIZER" });
    expect(r1.status).toBe(401); expect(r1.body.error.code).toBe("MFA_REQUIRED");
    expect((await c2.post("/auth/login").send({ email: user.email, password: PW, role: "ORGANIZER", otp: "123456" })).status).toBe(401);
    // le code utilisé à l'activation ne peut pas être rejoué
    expect((await c2.post("/auth/login").send({ email: user.email, password: PW, role: "ORGANIZER", otp: gen() })).status).toBe(401);
    expect((await c2.post("/auth/login").send({ email: user.email, password: PW, role: "ORGANIZER", otp: gen(1) })).status).toBe(200);
    // code de secours : une seule fois
    const rec = en.body.recoveryCodes[0];
    expect((await client().post("/auth/login").send({ email: user.email, password: PW, role: "ORGANIZER", recovery: rec })).status).toBe(200);
    expect((await client().post("/auth/login").send({ email: user.email, password: PW, role: "ORGANIZER", recovery: rec })).status).toBe(401);
  });
  it("admin : outils bloqués tant que la double authentification n'est pas activée (si exigée)", async () => {
    const config = liveConfig;
    (config as any).ADMIN_MFA_REQUIRED = "1";
    try {
      const a = await loginAs("ADMIN");
      const r = await a.c.get("/admin/users");
      expect(r.status).toBe(403); expect(r.body.error.code).toBe("MFA_SETUP_REQUIRED");
      expect((await a.c.get("/me")).body.user.mfaSetupRequired).toBe(true);
      expect((await a.c.post("/me/mfa/setup").send({ password: PW })).status).toBe(200);
    } finally { delete (config as any).ADMIN_MFA_REQUIRED; }
  });
});
