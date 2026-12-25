// Telegram xabarini "bir marta" yuborish uchun band qilish.
// Avval qisqa muddatga band qilinadi: funksiya vaqt tugab to'xtatilsa, band o'zi ochiladi va xabar keyinroq qayta yuboriladi.
// Faqat muvaffaqiyatli yuborilgandan keyin uzoq muddatga "yuborildi" deb belgilanadi.

import { kvDel, kvIncrEx, kvSetEx } from "./kv";

const PENDING_SEC = 180; // funksiyaning eng uzun ish vaqtidan (60s) katta

export async function claimSend(key: string): Promise<boolean> {
  return (await kvIncrEx(key, PENDING_SEC).catch(() => 2)) === 1;
}

export async function markSent(key: string, ttlSec: number): Promise<void> {
  await kvSetEx(key, "1", ttlSec).catch(() => {});
}

// Xato bo'lsa: 3 martagacha qayta urinishga ruxsat, keyin tashlab ketiladi.
export async function releaseSend(key: string, tryKey: string, tryTtlSec: number, keepTtlSec: number): Promise<void> {
  const tries = await kvIncrEx(tryKey, tryTtlSec).catch(() => 9);
  if (tries < 3) await kvDel(key).catch(() => {});
  else await markSent(key, keepTtlSec);
}
