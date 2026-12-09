// Test : design des billets (organisateur -> achat -> Mes billets). Lancer : node tests/billets-design.js (serveur sur :8781)
const { chromium } = require("playwright-core"); const B = "http://localhost:8781/"; let bad = 0; const ok = (c, m) => { console.log((c ? "OK   " : "FAIL ") + m); if (!c) bad++; };
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] }); const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage(); const errs = []; p.on("pageerror", e => errs.push(e.message)); p.on("dialog", d => d.accept());
  await p.goto(B + "tests/donnees-test.html"); await p.click("#seed"); await p.waitForTimeout(900);
  const login = async (space, email, pw) => { await p.goto(B + space + "/connexion.html"); await p.evaluate(s => { localStorage.removeItem("kiffevent:session" + (s === "client" ? "" : ":" + (s === "organisateur" ? "organizer" : s))); }, space); await p.goto(B + space + "/connexion.html"); const cl = space === "client"; await p.fill(cl ? "#email" : "#l-email", email); await p.fill(cl ? "#password" : "#l-password", pw); await p.click("#loginForm button[type=submit]"); await p.waitForURL(u => !/connexion/.test(u.pathname), { timeout: 8000 }); };
  const orgDesign = async () => { await login("organisateur", "org@test.ci", "Orga1234"); await p.evaluate(() => { const v = [...document.querySelectorAll('[data-page="events"].nav-link,[data-page="events"].mobile-tab')].find(e => e.offsetParent); v.click(); }); await p.click("#goDesign"); await p.waitForSelector("#dzPreview .tk"); };
  const cfg = () => p.evaluate(() => JSON.parse(localStorage["kiffevent:createdEvents"]).find(e => e.id === "soiree-de-test"));
  // 1. Organisateur : design par défaut puis par type
  await orgDesign();
  ok(await p.evaluate(() => /--tk-a:#2457d6/.test(document.querySelector("#dzPreview .tk").getAttribute("style"))), "organisateur : design KiffEvent par défaut (bleu)");
  await p.click("#dzModePer"); await p.click('#dzTabs [data-t="vip"]'); await p.click('#dzSwatches [data-c="#14296b"]'); await p.click('#dzPatterns [data-p="cercles"]'); await p.fill("#dzLabel", "Concert · VIP");
  ok(/Concert · VIP/.test(await p.textContent("#dzPreview .tk-label")) && await p.evaluate(() => !!document.querySelector("#dzPreview .tk-c1")), "organisateur : aperçu en direct (couleur, motif, étiquette)");
  await p.click("#dzSave"); let ev = await cfg();
  ok(ev.ticketDesign && ev.ticketDesign.mode === "PER_TYPE" && ev.ticketDesign.byType.vip.color === "#14296b" && ev.ticketDesign.byType.standard.color === "#2457d6" && Object.keys(ev.designArchive).length >= 2, "organisateur : design par type enregistré + archive");
  await p.fill("#dzColor", "#ffff00").catch(() => {}); await p.evaluate(() => { const i = document.querySelector("#dzColor"); i.value = "#ffee00"; i.dispatchEvent(new Event("input", { bubbles: true })); });
  ok(await p.evaluate(() => !document.querySelector("#dzColorHint").hidden), "organisateur : couleur trop claire corrigée automatiquement (lisibilité)");
  await p.click('#dzSwatches [data-c="#14296b"]');
  await p.screenshot({ path: "/tmp/w2/dz-desktop.png", fullPage: true });
  // 2. Client : achat -> design figé
  await login("client", "client@test.ci", "Client1234"); await p.goto(B + "client/mes-billets.html"); await p.waitForTimeout(500);
  const order = async () => p.evaluate(async () => ClientAPI.createOrder({ eventId: "soiree-de-test", items: [{ id: "vip", qty: 1 }, { id: "standard", qty: 1 }], buyer: { fullName: "Aya Koné", email: "client@test.ci" }, method: "wave" }));
  const o1 = await order(); const vip1 = o1.tickets.find(t => t.name === "VIP").number, std1 = o1.tickets.find(t => t.name === "Standard").number;
  const open = async num => { await p.goto(B + "client/mes-billets.html"); await p.waitForSelector("[data-qr]"); await p.click('[data-qr="' + num + '"]'); await p.waitForSelector(".u-dialog .tk"); return p.getAttribute(".u-dialog .tk", "style"); };
  let st = await open(vip1); ok(/--tk-a:#14296b/.test(st), "client : billet VIP = design de l'organisateur (bleu nuit)");
  ok(/VIP/.test(await p.textContent(".u-dialog .tk-cells")) && /Aya Koné/.test(await p.textContent(".u-dialog .tk-cells")) && /KEV-/.test(await p.textContent(".u-dialog .tk-stub code")), "client : billet personnalisé avec type, participant et numéro");
  ok(await p.evaluate(() => !!document.querySelector(".u-dialog .tk-qr svg path") && document.querySelector(".u-dialog .tk-qr svg").getAttribute("viewBox") !== "-1 -1 31 31"), "client : QR code réel (scannable), pas l'exemple");
  await p.screenshot({ path: "/tmp/w2/tk-client.png" });
  ok(/Concert · VIP/.test(await p.textContent(".u-dialog .tk-label")), "client : étiquette personnalisée");
  await p.keyboard.press("Escape"); st = await open(std1); ok(/--tk-a:#2457d6/.test(st), "client : billet Standard = design par défaut");
  // 3. Changement du design après la vente
  await orgDesign(); await p.click("#dzModePer"); await p.click('#dzTabs [data-t="vip"]'); await p.click('#dzSwatches [data-c="#0b7a52"]'); await p.click("#dzSave");
  await login("client", "client@test.ci", "Client1234"); st = await open(vip1); ok(/--tk-a:#14296b/.test(st), "billet déjà vendu : garde son design d'origine");
  const o2 = await order(); const vip2 = o2.tickets.find(t => t.name === "VIP").number; st = await open(vip2); ok(/--tk-a:#0b7a52/.test(st), "nouvel achat : nouveau design (vert)");
  await orgDesign(); await p.click("#dzModePer"); await p.click('#dzTabs [data-t="vip"]'); await p.click("#dzApplySold");
  await login("client", "client@test.ci", "Client1234"); st = await open(vip1); ok(/--tk-a:#0b7a52/.test(st), "« Appliquer aux billets déjà vendus » : l'ancien billet passe au nouveau design");
  // 4. Mobile
  await p.setViewportSize({ width: 390, height: 800 }); st = await open(vip1); await p.waitForTimeout(200);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector(".u-dialog .tk").getBoundingClientRect().width <= innerWidth), "mobile : billet sans débordement");
  ok(await p.evaluate(() => getComputedStyle(document.querySelector(".u-dialog .tk")).flexDirection === "column"), "mobile : billet en version verticale");
  await p.screenshot({ path: "/tmp/w2/tk-mobile.png" });
  await p.setViewportSize({ width: 390, height: 800 }); await orgDesign(); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "mobile : page « Personnaliser les billets » sans débordement");
  await p.screenshot({ path: "/tmp/w2/dz-mobile.png", fullPage: true });
  ok(errs.length === 0, "aucune erreur JS " + errs.join(" | ")); await b.close(); console.log(bad ? bad + " ÉCHEC(S)" : "TOUT EST OK"); process.exit(bad ? 1 : 0);
})();
