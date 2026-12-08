/* Test de bout en bout KiffEvent (front).  Usage :
 *   npm i playwright-core qrcode-generator-free   (ou utiliser un Chromium existant)
 *   python3 -m http.server 8781   (depuis la racine du dépôt)
 *   CHROMIUM=/chemin/chromium BASE=http://localhost:8781/ node tests/e2e.js
 * Parcours : admin -> organisateur (événement, promo, staff) -> validation admin -> achat client avec promo -> transfert
 *            -> remboursement accepté -> scan staff (caméra simulée) -> export/suppression de compte -> mobile 390 px. */
const { chromium } = require("playwright-core"); const { execSync } = require("child_process"); const fs = require("fs"); const path = require("path");
const B = process.env.BASE || "http://localhost:8781/", CH = process.env.CHROMIUM || "/opt/pw-browsers/chromium";
const TMP = fs.mkdtempSync("/tmp/kiff-e2e-"); const errs = []; let fails = 0;
const ok = (c, m) => { console.log((c ? "OK   " : "FAIL ") + m); if (!c) fails++; };
const watch = p => { p.on("pageerror", e => errs.push(p.url().replace(B, "") + ": " + e.message)); p.on("dialog", d => d.accept()); };
async function login(p, space, email, pw) { await p.goto(B + space + "/connexion.html"); if (!/connexion/.test(p.url())) return; await p.fill("#l-email", email); await p.fill("#l-password", pw); await p.click("#loginForm button[type=submit]"); await p.waitForURL(u => !/connexion/.test(u.pathname)); }
async function signup(p, name, email, phone, next) { await p.goto(B + "client/inscription.html" + (next ? "?next=" + encodeURIComponent(next) : "")); await p.fill("#name", name); await p.fill("#email", email); await p.fill("#phone", phone); await p.fill("#password", "motdepasse1"); await p.check("#accept"); await p.click("#submitBtn"); await p.waitForURL(u => !/inscription/.test(u.pathname)); }
async function logoutClient(p) { await p.evaluate(() => localStorage.removeItem("kiffevent:session")); }

(async () => {
  let b = await chromium.launch({ executablePath: CH, args: ["--no-sandbox"] });
  const c = await b.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true }); const p = await c.newPage(); watch(p);

  // 1. Gardes
  for (const u of ["admin/tableau-de-bord.html", "staff/scanner-controle.html", "organisateur/index.html", "client/mes-billets.html"]) { await p.goto(B + u); await p.waitForTimeout(250); ok(/connexion/.test(p.url()), "garde : " + u + " redirige vers la connexion"); }

  // 2. Admin (premier lancement)
  await p.goto(B + "admin/connexion.html"); await p.fill("#r-name", "Admin Principal"); await p.fill("#r-email", "admin@kiffevent.ci"); await p.fill("#r-phone", "0102030405"); await p.fill("#r-password", "adminpass1"); await p.fill("#r-confirm", "adminpass1"); await p.click("#regForm button[type=submit]"); await p.waitForURL(/tableau-de-bord/);
  await p.evaluate(() => localStorage.removeItem("kiffevent:session:admin")); await p.goto(B + "admin/connexion.html"); ok(await p.textContent("#title") === "Connexion", "admin : pas de 2e création de compte administrateur");

  // 3. Organisateur
  await p.goto(B + "organisateur/connexion.html"); await p.click("#goReg"); await p.fill("#r-company", "KP Events"); await p.fill("#r-name", "Koffi Paul"); await p.fill("#r-email", "org@kp.ci"); await p.fill("#r-phone", "0506070809"); await p.fill("#r-password", "orgpass123"); await p.fill("#r-confirm", "orgpass123"); await p.click("#regForm button[type=submit]"); await p.waitForURL(/organisateur\/index/);
  await p.click('.nav-link[data-page="events"]'); await p.click("#openCreateEvent"); await p.click("#createEventForm button[data-mode=PUBLISH]"); ok(/Donnez un nom/.test(await p.textContent("#eventFormError")), "organisateur : validation du formulaire");
  const iso = new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10);
  await p.fill("#evTitle", "Nuit Afro Jazz"); await p.selectOption("#evType", "Concert"); await p.fill("#evDesc", "Une soirée jazz."); await p.fill("#evDate", iso); await p.fill("#evTime", "20:00"); await p.fill("#evPlace", "Palais de la Culture"); await p.fill("#evCity", "Treichville, Abidjan"); await p.fill("#evPhone", "0707070707");
  await p.click('[data-cat="Standard"]'); await p.click('[data-cat="VIP"]'); const rows = await p.$$(".category-row");
  await rows[0].$eval(".cat-price", e => e.value = "5000"); await rows[0].$eval(".cat-places", e => e.value = "100"); await rows[1].$eval(".cat-price", e => e.value = "15000"); await rows[1].$eval(".cat-places", e => e.value = "20");
  await p.click("#createEventForm button[data-mode=PUBLISH]"); await p.waitForTimeout(300); ok(/En attente de validation/.test(await p.textContent("#eventsTableBody")), "organisateur : événement soumis (en attente)");
  await p.fill("#pmCode", "AFRO10"); await p.fill("#pmPct", "10"); await p.click("#promoForm button[type=submit]"); await p.waitForTimeout(200); ok(/AFRO10/.test(await p.textContent("#promoList")), "organisateur : code promo créé");
  await p.click('.nav-link[data-page="staff"]'); await p.click("#openAddStaff"); await p.fill("#stName", "Aya Nguessan"); await p.fill("#stPhone", "0101010101"); await p.fill("#stEmail", "aya@kp.ci"); await p.fill("#stPass", "staffpass1"); await p.check("#stEvents input"); await p.click("#addStaffForm button[type=submit]"); await p.waitForTimeout(500);
  ok(/aya@kp.ci/.test(await p.textContent('.page[data-page="staff"] tbody')), "organisateur : membre staff créé");
  await p.evaluate(() => localStorage.removeItem("kiffevent:session:organizer"));

  // 4. Validation admin
  await login(p, "admin", "admin@kiffevent.ci", "adminpass1"); await p.goto(B + "admin/evenements-contenus.html"); await p.waitForTimeout(300);
  await p.goto(B + "client/evenements.html"); await p.waitForSelector(".card"); const before = await p.$$eval(".card", e => e.length);
  await p.goto(B + "admin/evenements-contenus.html"); await p.click('[data-act="approve"]'); await p.waitForTimeout(300);
  await p.goto(B + "client/evenements.html"); await p.waitForSelector(".card"); ok((await p.$$eval(".card", e => e.length)) === before + 1, "client : l'événement n'apparaît qu'après validation admin");
  const href = await p.$$eval("a[href*='nuit-afro-jazz']", e => e.map(x => x.getAttribute("href"))[0]); const id = href.match(/id=([^&]+)/)[1];

  // 5. Client A : achat avec promo
  await signup(p, "Awa Traoré", "awa@test.ci", "0708091011", "evenement.html?id=" + id);
  await p.goto(B + "client/evenement.html?id=" + id); await p.waitForSelector(".ev-tk-list");
  for (let i = 0; i < 3; i++) await p.click('.ev-tk[data-id="standard"] [data-act="inc"]'); await p.click("#buyBtn, .ev-buy"); await p.waitForURL(/commande\.html/); await p.waitForSelector(".co-tk");
  await p.click("[data-next]"); await p.waitForSelector("#infoForm"); await p.check("#fAccept"); await p.click("[data-next]"); await p.waitForSelector("#payBtn");
  await p.fill("#promoInput", "FAUX"); await p.click("#promoApply"); await p.waitForTimeout(250); ok(/invalide/i.test(await p.textContent(".co-promo-note")), "commande : code promo invalide refusé");
  await p.fill("#promoInput", "afro10"); await p.click("#promoApply"); await p.waitForTimeout(250); ok(/10%/.test(await p.textContent(".co-promo-note")), "commande : code promo valide appliqué");
  await p.click("#payBtn"); await p.waitForSelector(".co-conf", { timeout: 6000 });
  const nums = await p.$$eval(".co-tk-badge", e => e.map(x => x.textContent.trim())); ok(nums.length === 3, "achat : 3 billets créés " + nums.join(","));
  await p.goto(B + "client/mes-billets.html"); await p.waitForSelector(".mb-card");
  const price = await p.evaluate(() => JSON.parse(localStorage["kiffevent_admin_state_v2"]).tickets[0].price); ok(price === 4500, "promo : prix du billet 4500 (au lieu de 5000), vu " + price);
  const [dl] = await Promise.all([p.waitForEvent("download"), p.click("[data-ics] >> nth=0")]); const ics = fs.readFileSync(await dl.path(), "utf8"); ok(/BEGIN:VEVENT/.test(ics) && /SUMMARY:Nuit Afro Jazz/.test(ics) && /DTSTART:\d{8}T200000/.test(ics), "agenda : fichier .ics valide");
  // 6. Client B + transfert
  await logoutClient(p); await signup(p, "Moussa Kone", "moussa@test.ci", "0504030201");
  await logoutClient(p); await p.goto(B + "client/connexion.html"); await p.fill("#email", "awa@test.ci"); await p.fill("#password", "motdepasse1"); await p.click("#submitBtn"); await p.waitForURL(u => !/connexion/.test(u.pathname));
  await p.goto(B + "client/mes-billets.html"); await p.waitForSelector(".mb-card");
  await p.click("[data-transfer] >> nth=0"); await p.fill("#trEmail", "inconnu@test.ci"); await p.click("#trForm button"); await p.waitForTimeout(250); ok(/Aucun compte/.test(await p.textContent("#trErr")), "transfert : destinataire inconnu refusé");
  await p.fill("#trEmail", "moussa@test.ci"); await p.click("#trForm button"); await p.waitForTimeout(500); ok((await p.$$eval(".mb-card", e => e.length)) === 2, "transfert : billet retiré de A");
  // 7. Demande de remboursement
  await p.click("[data-refund] >> nth=0"); await p.fill("#rfReason", "court"); await p.click("#rfForm button"); await p.waitForTimeout(250); ok(/10 caractères/.test(await p.textContent("#rfErr")), "remboursement : motif trop court refusé");
  await p.fill("#rfReason", "Je ne peux plus venir à cette date."); await p.click("#rfForm button"); await p.waitForTimeout(500); ok(/en cours d'examen/.test(await p.textContent("#mbList")), "remboursement : demande en cours");
  await login(p, "admin", "admin@kiffevent.ci", "adminpass1"); await p.goto(B + "admin/finances-rapports.html"); await p.waitForTimeout(300); await p.click("[data-rf-ok]"); await p.waitForTimeout(400);
  await p.goto(B + "client/mes-billets.html"); await p.waitForSelector(".mb-card"); ok((await p.$$eval(".mb-badge", e => e.map(x => x.textContent))).includes("Remboursé"), "remboursement : accepté par l'admin, billet « Remboursé »");
  ok(await p.evaluate(() => JSON.parse(localStorage["kiffevent_admin_state_v2"]).transactions.some(t => t.status === "Remboursé")), "remboursement : transaction passée en « Remboursé »");
  fs.writeFileSync(TMP + "/state.json", JSON.stringify(await c.storageState())); await b.close();

  // 8. Staff + scan du billet transféré (caméra simulée)
  const moved = await (async () => { const st = JSON.parse(fs.readFileSync(TMP + "/state.json")); const ls = st.origins[0].localStorage.find(x => x.name === "kiffevent_admin_state_v2"); return JSON.parse(ls.value).tickets.find(t => t.ownerEmail === "moussa@test.ci").number; })();
  const gen = path.join(__dirname, "make-qr-video.js"); execSync(`node ${gen} ${moved} ${TMP}/qr.y4m`);
  b = await chromium.launch({ executablePath: CH, args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--use-file-for-fake-video-capture=" + TMP + "/qr.y4m", "--no-sandbox"] });
  const c2 = await b.newContext({ viewport: { width: 1280, height: 900 }, storageState: TMP + "/state.json", permissions: ["camera"] }); const q = await c2.newPage(); watch(q);
  await q.goto(B + "staff/connexion.html"); ok(!(await q.$("#goReg")), "staff : pas d'inscription libre");
  await q.fill("#l-email", "aya@kp.ci"); await q.fill("#l-password", "faux12345"); await q.click("#loginForm button[type=submit]"); ok(/incorrect/.test(await q.textContent("#loginForm .banner")), "staff : mauvais mot de passe refusé");
  await login(q, "staff", "aya@kp.ci", "staffpass1"); await q.goto(B + "staff/scanner-controle.html"); await q.waitForSelector("#view-result:not([hidden])", { timeout: 9000 }); ok(/Billet valide/.test(await q.textContent("#scan-result-panel .sr-title")), "staff : scan du billet transféré valide");
  await q.goto(B + "client/404.html"); await q.evaluate(() => localStorage.removeItem("kiffevent:session")); await q.goto(B + "client/connexion.html"); await q.fill("#email", "moussa@test.ci"); await q.fill("#password", "motdepasse1"); await q.click("#submitBtn"); await q.waitForURL(u => !/connexion/.test(u.pathname));
  await q.goto(B + "client/mes-billets.html"); await q.waitForSelector(".mb-card"); ok((await q.$$eval(".mb-badge", e => e.map(x => x.textContent))).some(t => /Utilisé/.test(t)), "client B : billet affiché « Utilisé »");
  // 9. Données + suppression
  await q.goto(B + "client/profil.html"); await q.waitForTimeout(400); const [ex] = await Promise.all([q.waitForEvent("download"), q.click("#exportBtn")]); const data = JSON.parse(fs.readFileSync(await ex.path(), "utf8")); ok(data.account.email === "moussa@test.ci" && data.tickets.length === 1, "export des données personnelles");
  await q.click("#delBtn"); await q.fill("#delPwd", "faux"); await q.click("#delForm button"); await q.waitForTimeout(400); ok(/incorrect/.test(await q.textContent("#delErr")), "suppression : mot de passe requis");
  await q.fill("#delPwd", "motdepasse1"); await q.click("#delForm button"); await q.waitForURL(/index\.html|\/$/); ok(await q.evaluate(() => !JSON.parse(localStorage["kiffevent:accounts"]).some(a => a.email === "moussa@test.ci")), "suppression : compte effacé");
  // 10. Mobile
  await q.setViewportSize({ width: 390, height: 844 }); await login(q, "staff", "aya@kp.ci", "staffpass1");
  const pages = ["index.html", "client/evenements.html", "client/evenement.html?id=" + id, "client/connexion.html", "client/inscription.html", "client/mot-de-passe-oublie.html", "client/cgu.html", "client/aide.html", "client/404.html", "admin/connexion.html", "staff/connexion.html", "organisateur/connexion.html", "staff/tableau-de-bord.html", "staff/scanner-controle.html"];
  let over = 0; for (const u of pages) { await q.goto(B + u); await q.waitForTimeout(350); const w = await q.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); if (w[0] > w[1]) { over++; console.log("  débordement", u, w); } } ok(over === 0, "mobile 390 px : aucun débordement horizontal");
  ok(errs.length === 0, "aucune erreur JavaScript " + (errs.length ? JSON.stringify(errs) : "")); await b.close();
  console.log(fails ? "\n" + fails + " ÉCHEC(S)" : "\nTOUT EST OK"); process.exit(fails ? 1 : 0);
})().catch(e => { console.log("ERREUR", e.message.split("\n").slice(0, 3).join(" | ")); console.log(errs); process.exit(1); });
