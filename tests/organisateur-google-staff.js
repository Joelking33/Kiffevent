// Test : Google organisateur (jeton simulé), plusieurs staff, fond blanc. Lancer : node tests/organisateur-google-staff.js
const { chromium } = require("playwright-core"); const B = "http://localhost:8781/"; let bad = 0; const ok = (c, m) => { console.log((c ? "OK   " : "FAIL ") + m); if (!c) bad++; };
const jwt = (o) => "x." + Buffer.from(JSON.stringify(o)).toString("base64url") + ".y";
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] }); const ctx = await b.newContext({ viewport: { width: 1100, height: 800 } }); const p = await ctx.newPage(); const errs = []; p.on("pageerror", e => errs.push(e.message));
  await ctx.route("**/client/js/client-config.js", r => r.fulfill({ contentType: "text/javascript", body: 'window.KIFF_CONFIG={googleClientId:"test-cid"};' }));
  await ctx.route("https://accounts.google.com/gsi/client", r => r.fulfill({ contentType: "text/javascript", body: 'window.google={accounts:{id:{initialize:o=>window.__cb=o.callback,renderButton:(el)=>{const b=document.createElement("button");b.id="fakeG";b.textContent="G";b.onclick=()=>window.__cb({credential:window.__TOKEN});el.appendChild(b)}}}};' }));
  await p.goto(B + "organisateur/connexion.html");
  ok(await p.evaluate(() => getComputedStyle(document.body).backgroundColor) === "rgb(255, 255, 255)", "fond de page blanc");
  ok(await p.evaluate(() => getComputedStyle(document.querySelector(".auth-card")).boxShadow !== "none"), "carte avec ombre");
  await p.waitForSelector("#fakeG");
  const tok = (o) => jwt(Object.assign({ iss: "https://accounts.google.com", aud: "test-cid", exp: Math.floor(Date.now() / 1000) + 3600, email_verified: true }, o));
  await p.evaluate(t => window.__TOKEN = t, tok({ email: "ama@gmail.com", name: "Ama Kouassi" })); await p.click("#fakeG"); await p.waitForURL(/organisateur\/index/, { timeout: 6000 }); ok(true, "Google : compte organisateur créé et connecté");
  ok(await p.evaluate(() => { const a = JSON.parse(localStorage["kiffevent:accounts"]).find(x => x.email === "ama@gmail.com"); return a && a.role === "ORGANIZER" && a.provider === "google"; }), "compte ORGANIZER (provider google)");
  // plusieurs staff
  const r = await p.evaluate(async () => { const out = []; for (const n of ["Aya Traoré", "Yao Konan", "Mariam Diallo"]) { await SpaceAuth.createStaff({ name: n }); } const st = SpaceAuth.listStaff(); for (const s of st) out.push(await SpaceAuth.newStaffCode(s.id)); return { n: st.length, links: new Set(out).size }; });
  ok(r.n === 3 && r.links === 3, "3 membres staff, 3 identifiants distincts");
  await p.reload(); await p.click("[data-tab=staff], a[href*=staff], #staff-link").catch(() => {});
  // déconnexion puis reconnexion Google
  await p.evaluate(() => localStorage.removeItem("kiffevent:session:organizer")); await p.goto(B + "organisateur/connexion.html"); await p.waitForSelector("#fakeG");
  await p.evaluate(t => window.__TOKEN = t, tok({ email: "ama@gmail.com", name: "Ama Kouassi" })); await p.click("#fakeG"); await p.waitForURL(/organisateur\/index/); ok(true, "Google : reconnexion au même compte");
  ok(await p.evaluate(() => JSON.parse(localStorage["kiffevent:accounts"]).filter(x => x.email === "ama@gmail.com").length) === 1, "pas de doublon de compte");
  // mauvais jeton
  await p.evaluate(() => localStorage.removeItem("kiffevent:session:organizer")); await p.goto(B + "organisateur/connexion.html"); await p.waitForSelector("#fakeG");
  await p.evaluate(t => window.__TOKEN = t, tok({ email: "x@gmail.com", aud: "autre" })); await p.click("#fakeG"); await p.waitForTimeout(300); ok(/refusée/.test(await p.textContent("#loginForm .banner")), "jeton d'un autre client refusé");
  for (const u of ["admin/connexion.html", "staff/connexion.html"]) { await p.goto(B + u); ok(await p.evaluate(() => getComputedStyle(document.body).backgroundColor) === "rgb(255, 255, 255)", u + " fond blanc"); }
  await p.setViewportSize({ width: 390, height: 800 }); await p.goto(B + "organisateur/connexion.html"); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "mobile sans débordement");
  await p.screenshot({ path: "/tmp/w2/org-login.png" });
  ok(errs.length === 0, "aucune erreur JS " + errs.join("|")); await b.close(); console.log(bad ? bad + " ÉCHEC(S)" : "TOUT EST OK"); process.exit(bad ? 1 : 0);
})();
