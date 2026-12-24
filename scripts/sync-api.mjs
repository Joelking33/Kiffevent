// Copie shared/api.src.js et shared/config.src.js dans chaque espace (chaque espace reste autonome).
// Usage : node scripts/sync-api.mjs          (écrit les copies)
//         node scripts/sync-api.mjs --check  (échoue si une copie est périmée — utilisé en CI)
import fs from "node:fs";
const spaces = ["client", "organisateur", "staff", "admin"];
const files = [["shared/api.src.js", "api.js"], ["shared/config.src.js", "config.js"]];
const check = process.argv.includes("--check");
let bad = 0;
for (const sp of spaces) for (const [src, name] of files) {
  const dst = `${sp}/js/${name}`; const want = fs.readFileSync(src, "utf8");
  const have = fs.existsSync(dst) ? fs.readFileSync(dst, "utf8") : null;
  if (have === want) continue;
  if (check) { console.error(`périmé : ${dst}`); bad++; } else { fs.mkdirSync(`${sp}/js`, { recursive: true }); fs.writeFileSync(dst, want); console.log(`écrit : ${dst}`); }
}
process.exit(bad ? 1 : 0);
