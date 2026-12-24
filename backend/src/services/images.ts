import sharp from "sharp";
import { prisma } from "../db.js";
import { config } from "../config.js";
import { badRequest } from "../lib/errors.js";

export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const DATA_URL = /^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=]+)$/;
const OWN_URL = new RegExp(`^${config.PUBLIC_API_URL.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\/$/, "")}/images/([a-z0-9]{20,40})$`);
export const imageUrl = (id: string) => `${config.PUBLIC_API_URL.replace(/\/$/, "")}/images/${id}`;
const MAX_PER_USER = 300;

/**
 * Ré-encode toute image reçue : on ne garde jamais le fichier d'origine.
 * Le format est lu dans le contenu (pas dans l'en-tête déclaré), les métadonnées (GPS, appareil) sont retirées,
 * la taille est bornée — un fichier piégé (polyglotte, SVG, pixel-flood) est rejeté ou neutralisé.
 */
export async function storeImage(ownerId: string, raw: Buffer): Promise<string> {
  if (raw.length === 0 || raw.length > MAX_IMAGE_BYTES) throw badRequest("IMAGE_SIZE", "Image trop lourde (3 Mo maximum).");
  if ((await prisma.image.count({ where: { ownerId } })) >= MAX_PER_USER) throw badRequest("IMAGE_QUOTA", "Quota d'images atteint. Supprimez-en avant d'en ajouter.");
  let out: Buffer;
  try {
    const img = sharp(raw, { limitInputPixels: 40_000_000, failOn: "error" });
    const meta = await img.metadata();
    if (!meta.format || !["jpeg", "png", "webp"].includes(meta.format)) throw new Error("format");
    out = await img.rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  } catch { throw badRequest("IMAGE_INVALID", "Image invalide. Utilisez un fichier JPG, PNG ou WebP."); }
  const row = await prisma.image.create({ data: { ownerId, mime: "image/webp", bytes: new Uint8Array(out), size: out.length } });
  return imageUrl(row.id);
}

/**
 * Accepte : null, une URL d'image KiffEvent existante, ou une image en data URL (envoyée par le navigateur → convertie).
 * Refuse toute URL externe (pas de pixel espion ni de contenu qui change après validation).
 */
export async function normalizeImage(ownerId: string, v: string | null | undefined, opts: { requireOwner?: boolean } = {}): Promise<string | null> {
  if (v === null || v === undefined || v === "") return null;
  const d = DATA_URL.exec(v);
  if (d) return storeImage(ownerId, Buffer.from(d[2], "base64"));
  const o = OWN_URL.exec(v);
  if (o) {
    const row = await prisma.image.findUnique({ where: { id: o[1] }, select: { ownerId: true } });
    if (!row || (opts.requireOwner !== false && row.ownerId !== ownerId)) throw badRequest("IMAGE_INVALID", "Image inconnue.");
    return v;
  }
  throw badRequest("IMAGE_INVALID", "Téléversez l'image depuis votre appareil (les liens externes ne sont pas acceptés).");
}
