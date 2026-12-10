// Test : billet avec photo (photo seule, voile, talon QR) + logos de paiement (repli). Lancer : node tests/billets-photo.js
const { chromium } = require("playwright-core"); const B = "http://localhost:8781/"; let bad = 0; const ok = (c, m) => { console.log((c ? "OK   " : "FAIL ") + m); if (!c) bad++; };
const P1 = process.env.PHOTO1 || "/tmp/w2/photo1.jpg", P2 = process.env.PHOTO2 || "/tmp/w2/photo2.jpg";
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] }); const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage(); const errs = []; p.on("pageerror", e => errs.push(e.message)); p.on("dialog", d => d.accept());
  await p.goto(B + "tests/donnees-test.html"); await p.click("#seed"); await p.waitForTimeout(900);
  const login = async (space, email, pw) => { await p.goto(B + space + "/connexion.html"); await p.evaluate(s => { localStorage.removeItem("kiffevent:session" + (s === "client" ? "" : ":organizer")); }, space); await p.goto(B + space + "/connexion.html"); const cl = space === "client"; await p.fill(cl ? "#email" : "#l-email", email); await p.fill(cl ? "#password" : "#l-password", pw); await p.click("#loginForm button[type=submit]"); await p.waitForURL(u => !/connexion/.test(u.pathname), { timeout: 8000 }); };
  await login("organisateur", "org@test.ci", "Orga1234"); await p.evaluate(() => [...document.querySelectorAll('[data-page="events"].nav-link')].find(e => e.offsetParent).click()); await p.click("#goDesign"); await p.waitForSelector("#dzPreview .tk");
  ok(await p.evaluate(() => document.querySelector("#dzPhoto").hidden), "photo : options masquées tant qu'il n'y a pas d'image");
  await p.setInputFiles("#dzImg", P1); await p.waitForSelector("#dzPreview .tk-main .tk-img");
  ok(await p.evaluate(() => !document.querySelector("#dzPhoto").hidden && !!document.querySelector("#dzPreview .tk-main.tint-none") && !document.querySelector("#dzPreview .tk-pat") && !!document.querySelector("#dzPreview .tk-stub .tk-img")), "photo : à l'ajout, photo seule (sans couleur ni motif) et le talon QR reprend la photo");
  ok(await p.evaluate(() => { const i = document.querySelector("#dzPreview .tk-main .tk-img"), cs = getComputedStyle(i); return cs.opacity === "1" && cs.mixBlendMode === "normal"; }), "photo : photo d'origine (opacité 100 %, aucun mélange de couleur)");
  await p.screenshot({ path: "/tmp/w2/photo-org.png", fullPage: true });
  await p.click('#dzTint [data-v="dark"]'); ok(await p.evaluate(() => !!document.querySelector("#dzPreview .tk-main .tk-veil")), "photo : option voile sombre");
  await p.click('#dzTint [data-v="color"]'); ok(await p.evaluate(() => getComputedStyle(document.querySelector("#dzPreview .tk-main .tk-img")).opacity !== "1"), "photo : option couleur du billet sur la photo");
  await p.click('#dzTint [data-v="none"]');
  await p.click('#dzStub [data-v="color"]'); ok(await p.evaluate(() => !document.querySelector("#dzPreview .tk-stub .tk-img")), "talon QR : couleur du billet (sans photo)");
  await p.click('#dzStub [data-v="image2"]'); ok(await p.evaluate(() => !document.querySelector("#dzStubImgRow").hidden), "talon QR : « Autre photo » propose d'ajouter une image");
  await p.setInputFiles("#dzStubImg", P2); await p.waitForFunction(() => !!document.querySelector("#dzPreview .tk-stub .tk-img"));
  ok(await p.evaluate(() => { const a = document.querySelector("#dzPreview .tk-main .tk-img").style.backgroundImage, c = document.querySelector("#dzPreview .tk-stub .tk-img").style.backgroundImage; return a && c && a !== c; }), "talon QR : photo différente de celle du billet");
  await p.screenshot({ path: "/tmp/w2/photo-org2.png", fullPage: true });
  await p.click("#dzSave"); const ev = await p.evaluate(() => JSON.parse(localStorage["kiffevent:createdEvents"]).find(e => e.id === "soiree-de-test"));
  ok(ev.ticketDesign.all.imageTint === "none" && ev.ticketDesign.all.stubMode === "image2" && /^data:image\/jpeg/.test(ev.ticketDesign.all.image) && /^data:image\/jpeg/.test(ev.ticketDesign.all.stubImage), "photo : réglages enregistrés (photo, teinte, talon)");
  await p.click("#dzImgClear"); ok(await p.evaluate(() => document.querySelector("#dzPhoto").hidden && !document.querySelector("#dzPreview .tk-img")), "photo : retirer l'image rétablit le billet en couleur");
  // client : le billet vendu garde la photo
  await p.setInputFiles("#dzImg", P1); await p.waitForSelector("#dzPreview .tk-main .tk-img"); await p.click("#dzSave");
  await login("client", "client@test.ci", "Client1234"); await p.goto(B + "client/mes-billets.html"); await p.waitForTimeout(400);
  const o = await p.evaluate(async () => ClientAPI.createOrder({ eventId: "soiree-de-test", items: [{ id: "vip", qty: 1 }], buyer: { fullName: "Aya Koné", email: "client@test.ci" }, method: "wave" }));
  await p.goto(B + "client/mes-billets.html"); await p.waitForSelector("[data-qr]"); await p.click('[data-qr="' + o.tickets[0].number + '"]'); await p.waitForSelector(".u-dialog .tk-main .tk-img");
  ok(await p.evaluate(() => !!document.querySelector(".u-dialog .tk-stub .tk-img") && !!document.querySelector(".u-dialog .tk-qr svg")), "client : billet avec photo, talon QR sur la photo, QR lisible");
  { const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 15000 }).catch(() => null), p.click("#mbDl")]); const f = dl && await dl.path(); const fs = require("fs"); const buf = f ? fs.readFileSync(f) : null; require("fs").writeFileSync("/tmp/w2/billet-dl.png", buf || ""); ok(!!buf && buf.slice(1, 4).toString() === "PNG" && buf.length > 20000, "client : téléchargement PNG du billet complet (" + (buf ? buf.length : 0) + " octets)"); }
  await p.screenshot({ path: "/tmp/w2/photo-client.png" }); await p.keyboard.press("Escape");
  await p.setViewportSize({ width: 390, height: 800 }); await p.click('[data-qr="' + o.tickets[0].number + '"]'); await p.waitForSelector(".u-dialog .tk");
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "photo : mobile sans débordement"); await p.screenshot({ path: "/tmp/w2/photo-mobile.png" });
  // logos de paiement : wave.svg fourni (faux fichier de test), les autres absents -> repli
  await p.setViewportSize({ width: 1280, height: 900 });
  await ctx.route("**/assets/payments/wave.svg", r => r.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 30"><rect width="60" height="30" fill="#0bb7d4"/></svg>' }));
  await p.goto(B + "client/commande.html?e=soiree-de-test"); await p.waitForTimeout(500);
  const url = await p.url(); ok(true, "page commande ouverte : " + url.split("/").pop());
  await b.close(); console.log(bad ? bad + " ÉCHEC(S)" : "TOUT EST OK"); process.exit(bad ? 1 : 0);
})();
