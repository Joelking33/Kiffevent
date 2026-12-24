import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import { allowedOrigins, config } from "./config.js";
import { AppError, errorHandler, notFound } from "./lib/errors.js";
import { defaultMailer, type Mailer } from "./lib/mailer.js";
import { loadUser } from "./middleware/auth.js";
import { globalLimiter, originCheck } from "./middleware/security.js";
import { authRoutes, type GoogleVerifier } from "./routes/auth.js";
import { meRoutes } from "./routes/me.js";
import { eventRoutes } from "./routes/events.js";
import { orderRoutes } from "./routes/orders.js";
import { staffRoutes } from "./routes/staff.js";
import { financeRoutes } from "./routes/finance.js";
import { imageRoutes } from "./routes/images.js";
import { designRoutes } from "./routes/designs.js";
import { prisma } from "./db.js";
import { noStore, requestLog } from "./middleware/observability.js";
import { makeNotifier } from "./services/notify.js";

export interface AppDeps { mailer?: Mailer; googleVerify?: GoogleVerifier }

export function createApp(deps: AppDeps = {}) {
  const app = express();
  app.disable("x-powered-by");
  if (config.TRUST_PROXY) app.set("trust proxy", config.TRUST_PROXY);
  app.use(requestLog);
  // API pure : aucune ressource n'est chargée depuis une réponse de l'API, et elle ne peut pas être mise en iframe.
  app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } }, strictTransportSecurity: { maxAge: 31536000, includeSubDomains: true }, referrerPolicy: { policy: "no-referrer" } }));
  app.use(noStore); // les réponses personnelles ne sont jamais mises en cache (les images fixent leur propre cache)
  app.use(cors({ origin: (o, cb) => cb(null, !o || allowedOrigins.includes(o)), credentials: true, methods: ["GET", "POST", "PATCH", "PUT", "DELETE"], maxAge: 600 }));
  app.use(globalLimiter);
  const keep = (req: any, _res: any, buf: Buffer) => { req.rawBody = buf; };
  const small = express.json({ limit: "100kb", verify: keep }), big = express.json({ limit: "1.5mb", verify: keep });
  // Seules les routes qui portent des images (créées en data URL par le navigateur) acceptent un corps plus gros.
  const withImages = /^\/organizer\/events(\/[a-z0-9-]+(\/design)?)?$/;
  app.use((req, res, next) => (withImages.test(req.path) && ["POST", "PATCH", "PUT"].includes(req.method) ? big : small)(req, res, next));
  app.use(cookieParser());
  // Postgres refuse l'octet nul (\u0000) : on le rejette partout en 400 plutôt que de laisser fuiter une erreur 500.
  app.use((req, _res, next) => (JSON.stringify([req.query, req.body ?? null]).includes("\\u0000") ? next(new AppError(400, "INVALID_INPUT", "Caractère interdit dans la requête.")) : next()));
  app.use(originCheck);
  app.use(loadUser);

  app.get("/ready", async (_req, res) => { await prisma.$queryRaw`SELECT 1`; res.json({ ready: true }); });
  app.get("/health", async (_req, res) => { await prisma.$queryRaw`SELECT 1`; res.json({ ok: true }); });
  const mailer = deps.mailer ?? defaultMailer();
  const notify = makeNotifier(mailer);
  app.use(authRoutes({ notify, googleVerify: deps.googleVerify }));
  app.use(meRoutes());
  app.use(eventRoutes({ notify }));
  app.use(orderRoutes({ notify }));
  app.use(staffRoutes());
  app.use(financeRoutes({ notify }));
  app.use(imageRoutes());
  app.use(designRoutes());

  app.use((_req, _res, next) => next(notFound("Route inconnue.")));
  app.use(errorHandler);
  return app;
}
