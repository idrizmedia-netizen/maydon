// Parolni tiklash havolasi uchun imzolangan token (bazaga hech narsa yozilmaydi).
// Token: "<userId>.<tugash vaqti>.<imzo>". Imzoga joriy parol belgisi (hash) ham kiradi, shuning uchun parol
// o'zgargach havola o'zi bekor bo'ladi (bir martalik). Amal qilish muddati - 1 soat.

import { getUserById, type StoredUser } from "./users";

const TTL_MS = 60 * 60 * 1000;
const enc = new TextEncoder();

function key(): string | null {
  const s = process.env.AUTH_SECRET;
  if (s && s.length >= 16) return s;
  return process.env.NODE_ENV !== "production" ? "maydon-dev-secret-faqat-lokal-uchun" : null;
}

async function sign(data: string, k: string): Promise<string> {
  const ck = await crypto.subtle.importKey("raw", enc.encode(k), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const buf = await crypto.subtle.sign("HMAC", ck, enc.encode(data));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

const same = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};

const material = (u: StoredUser, exp: string) => `reset:${u.id}.${exp}.${u.passwordHash.slice(0, 16)}`;

export async function createResetToken(user: StoredUser): Promise<string | null> {
  const k = key();
  if (!k) return null;
  const exp = String(Date.now() + TTL_MS);
  return `${user.id}.${exp}.${await sign(material(user, exp), k)}`;
}

// Token to'g'ri va muddati tugamagan bo'lsa, foydalanuvchini qaytaradi.
export async function verifyResetToken(token?: string | null): Promise<StoredUser | null> {
  const k = key();
  if (!token || !k) return null;
  const [id, exp, sig] = token.split(".");
  if (!id || !exp || !sig || !Number.isFinite(Number(exp)) || Number(exp) < Date.now()) return null;
  const user = await getUserById(id);
  if (!user) return null;
  return same(sig, await sign(material(user, exp), k)) ? user : null;
}
