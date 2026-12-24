import { hash, verify } from "@node-rs/argon2";

// Argon2id (valeur par défaut de @node-rs/argon2) : 19 Mo, 2 itérations, conforme aux recommandations OWASP.
export const hashPassword = (pw: string) => hash(pw);
export async function verifyPassword(stored: string | null | undefined, pw: string): Promise<boolean> {
  // Même coût que si l'utilisateur existe : limite la fuite par temps de réponse.
  const h = stored ?? DUMMY;
  try { const ok = await verify(h, pw); return stored ? ok : false; } catch { return false; }
}
const DUMMY = "$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHRzb21lc2FsdA$Zm9vYmFyYmF6cXV4Zm9vYmFyYmF6cXV4Zm9vYmFyYmE";
