import { execFileSync } from "node:child_process";
import pg from "pg";

// Recrée le schéma de test à partir de prisma/schema.prisma (même SQL que la migration initiale).
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://postgres@localhost:5433/kiff_test";
  const sql = execFileSync("node", ["scripts/schema-to-sql.mjs"], { encoding: "utf8" });
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  await c.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await c.query(sql);
  await c.end();
}
