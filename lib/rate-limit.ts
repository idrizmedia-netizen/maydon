// Oddiy tezlik cheklovi (rate limit): kalit bo'yicha `windowSec` soniya ichida `max` martagacha ruxsat.
// Baza ulanmagan bo'lsa (kvMode "none") cheklov qo'llanmaydi - sayt baribir ishlayveradi.

import { headers } from "next/headers";
import { kvIncrEx } from "./kv";

export async function clientIp(): Promise<string> {
  const h = await headers();
  const fwd = h.get("x-forwarded-for");
  const ip = (fwd ? fwd.split(",")[0] : h.get("x-real-ip") ?? "").trim();
  return ip || "noma'lum";
}

// true - ruxsat bor; false - limitdan oshdi.
export async function allow(bucket: string, id: string, max: number, windowSec: number): Promise<boolean> {
  try {
    const n = await kvIncrEx(`rl:${bucket}:${id}`, windowSec);
    return n <= max;
  } catch {
    return true; // baza xatosi sababli foydalanuvchini bloklamaymiz
  }
}

export const TOO_MANY = "Juda ko'p urinish. Birozdan keyin qayta urinib ko'ring.";

// Ko'rishlarni sanash uchun anonim tashrifchi belgisi (IP va brauzerdan hisoblangan qisqa hash,
// xom IP saqlanmaydi). Botlar va havola oldindan ko'rish (preview) so'rovlari uchun null.
export async function visitorId(): Promise<string | null> {
  const h = await headers();
  const ua = h.get("user-agent") ?? "";
  if (!ua || /bot|crawl|spider|slurp|preview|facebookexternalhit|telegram|whatsapp|lighthouse|headless/i.test(ua)) {
    return null;
  }
  const ip = await clientIp();
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${ip}|${ua}`));
  return Array.from(new Uint8Array(buf))
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
