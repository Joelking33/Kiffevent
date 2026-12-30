import "dotenv/config"
import { defineConfig } from "prisma/config";

// DIRECT_URL : connexion DIRECTE à la base (sans pooler) pour les migrations — indispensable avec Neon.
// DATABASE_URL : connexion de l'application (peut passer par le pooler).
export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: { url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "postgresql://postgres@localhost:5433/kiff" },
});
