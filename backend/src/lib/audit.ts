import type { Request } from "express";
import { prisma, type Db } from "../db.js";

/** Journal d'audit : qui a fait quoi. Jamais de mot de passe, jeton ou donnée de paiement dans `details`. */
export async function audit(req: Request | null, actor: { id?: string; name: string } | null, action: string, details: string, ok = true, db: Db = prisma) {
  try {
    await db.activityLog.create({
      data: { userId: actor?.id, userName: actor?.name ?? "Anonyme", action, details: details.slice(0, 500), device: (req?.get("user-agent") ?? "serveur").slice(0, 120), ok },
    });
  } catch (e) { console.error("[audit] écriture impossible", (e as Error).message); }
}
