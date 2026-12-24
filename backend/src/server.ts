import { createApp } from "./app.js";
import { config } from "./config.js";
import { prisma } from "./db.js";
import { maintenance } from "./services/maintenance.js";

const app = createApp();
const server = app.listen(config.PORT, () => console.log(JSON.stringify({ level: "info", msg: "API démarrée", port: config.PORT, env: config.NODE_ENV })));

// Libère les réservations non payées (15 min) et purge les données périmées, une fois par minute.
const timer = setInterval(() => { maintenance().catch((e) => console.error(JSON.stringify({ level: "error", msg: "maintenance", error: e.message }))); }, 60_000);
timer.unref();

process.on("unhandledRejection", (e) => console.error(JSON.stringify({ level: "error", msg: "unhandledRejection", error: String((e as Error)?.message ?? e) })));
const stop = async () => { clearInterval(timer); server.close(async () => { await prisma.$disconnect(); process.exit(0); }); setTimeout(() => process.exit(1), 10_000).unref(); };
process.on("SIGTERM", stop); process.on("SIGINT", stop);
