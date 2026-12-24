// Renseigne l'URL de l'API de production dans shared/config.src.js puis recopie dans chaque espace.
// Usage : node scripts/set-api-url.mjs https://api.kiffevent.ci
import fs from "node:fs"; import { execFileSync } from "node:child_process";
const url = (process.argv[2] || "").replace(/\/+$/, "");
if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(url)) { console.error("Donnez une URL https, ex. https://api.kiffevent.ci"); process.exit(1); }
const f = "shared/config.src.js"; const s = fs.readFileSync(f, "utf8");
const prev = (/var PROD_API_BASE = "(.*?)";/.exec(s) || [])[1] || "http://localhost:4000";
fs.writeFileSync(f, s.replace(/var PROD_API_BASE = ".*?";/, `var PROD_API_BASE = "${url}";`));
execFileSync("node", ["scripts/sync-api.mjs"], { stdio: "inherit" });
// La politique de sécurité (CSP) de chaque page doit autoriser exactement cette API (connexions + images).
import { readdirSync, statSync } from "node:fs";
const walk = (d) => readdirSync(d).flatMap((n) => (["node_modules", ".git", "tests", "backend"].includes(n) ? [] : statSync(`${d}/${n}`).isDirectory() ? walk(`${d}/${n}`) : n.endsWith(".html") ? [`${d}/${n}`] : []));
let n = 0;
for (const f of walk(".")) { const h = fs.readFileSync(f, "utf8"); if (!h.includes("Content-Security-Policy")) continue; const t = h.replaceAll("http://localhost:4000", url).replaceAll(prev, url); if (t !== h) { fs.writeFileSync(f, t); n++; } }
// Production : plus aucune simulation de paiement proposée dans l'interface client.
const cc = "client/js/client-config.js"; if (fs.existsSync(cc)) fs.writeFileSync(cc, fs.readFileSync(cc, "utf8").replace("production: false", "production: true"));
console.log(`CSP mise à jour dans ${n} page(s).`);
