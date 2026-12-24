// Génère le SQL PostgreSQL (CREATE TYPE / TABLE / INDEX / FK) à partir de prisma/schema.prisma.
// Sert à créer la base de test sans moteur de migration. Pour la production : `npx prisma migrate dev` (voir README).
// Usage : node scripts/schema-to-sql.mjs > prisma/migrations/0_init/migration.sql
import { createRequire } from "node:module";
import fs from "node:fs";
const require = createRequire(import.meta.url);
const w = require("@prisma/prisma-schema-wasm");
const dmmf = JSON.parse(w.get_dmmf(JSON.stringify({ prismaSchema: fs.readFileSync(new URL("../prisma/schema.prisma", import.meta.url), "utf8"), noColor: true }))).datamodel;
const q = (s) => `"${s}"`;
const TYPE = { String: "TEXT", Int: "INTEGER", Boolean: "BOOLEAN", DateTime: "TIMESTAMP(3)", Float: "DOUBLE PRECISION", BigInt: "BIGINT", Json: "JSONB", Bytes: "BYTEA" };
const out = [];
for (const e of dmmf.enums) out.push(`CREATE TYPE ${q(e.name)} AS ENUM (${e.values.map((v) => `'${v.name}'`).join(", ")});`);
const defaultSql = (f) => {
  if (!f.hasDefaultValue || f.default === undefined) return "";
  const d = f.default;
  if (typeof d === "object" && !Array.isArray(d)) return d.name === "now" ? " DEFAULT CURRENT_TIMESTAMP" : "";
  if (f.kind === "enum") return ` DEFAULT '${d}'`;
  if (typeof d === "string") return ` DEFAULT '${d.replace(/'/g, "''")}'`;
  return ` DEFAULT ${d}`;
};
const fks = [], idx = [];
for (const m of dmmf.models) {
  const cols = [];
  for (const f of m.fields) {
    if (f.kind === "object") continue;
    const t = f.kind === "enum" ? q(f.type) : TYPE[f.type];
    cols.push(`  ${q(f.name)} ${t}${f.isRequired ? " NOT NULL" : ""}${defaultSql(f)}`);
  }
  const pk = dmmf.indexes.find((i) => i.model === m.name && i.type === "id");
  cols.push(`  CONSTRAINT ${q(m.name + "_pkey")} PRIMARY KEY (${pk.fields.map((x) => q(x.name)).join(", ")})`);
  out.push(`CREATE TABLE ${q(m.name)} (\n${cols.join(",\n")}\n);`);
  for (const i of dmmf.indexes.filter((i) => i.model === m.name && (i.type === "unique" || i.type === "normal"))) {
    const names = i.fields.map((x) => x.name);
    idx.push(`CREATE ${i.type === "unique" ? "UNIQUE " : ""}INDEX ${q(m.name + "_" + names.join("_") + (i.type === "unique" ? "_key" : "_idx"))} ON ${q(m.name)}(${names.map(q).join(", ")});`);
  }
  for (const f of m.fields.filter((f) => f.kind === "object" && f.relationFromFields?.length)) {
    const target = f.type;
    const onDel = /onDelete:\s*Cascade/.test(f.relationOnDelete || "") || f.relationOnDelete === "Cascade" ? "CASCADE" : (f.isRequired ? "RESTRICT" : "SET NULL");
    fks.push(`ALTER TABLE ${q(m.name)} ADD CONSTRAINT ${q(m.name + "_" + f.relationFromFields.join("_") + "_fkey")} FOREIGN KEY (${f.relationFromFields.map(q).join(", ")}) REFERENCES ${q(target)}(${f.relationToFields.map(q).join(", ")}) ON DELETE ${onDel} ON UPDATE CASCADE;`);
  }
}
console.log([...out, ...idx, ...fks].join("\n\n"));
