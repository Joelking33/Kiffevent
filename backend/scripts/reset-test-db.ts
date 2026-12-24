import { execFileSync } from "node:child_process";
import pg from "pg";
// Recrée la base de test (DESTRUCTIF — uniquement TEST_DATABASE_URL, refuse toute base dont le nom ne finit pas par _test).
const url = process.env.TEST_DATABASE_URL ?? "postgresql://postgres@localhost:5433/kiff_test";
if (!/_test(\?|$)/.test(url)) throw new Error("Refus : l'URL de test doit viser une base se terminant par _test.");
const c = new pg.Client({ connectionString: url });
await c.connect();
await c.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
await c.query(execFileSync("node", ["scripts/schema-to-sql.mjs"], { encoding: "utf8" }));
await c.end();
console.log("Base de test recréée.");
