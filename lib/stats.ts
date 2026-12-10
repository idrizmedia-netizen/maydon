// Sayt statistikasi: kunlik ko'rishlar, tashrifchilar va eng ko'p ochilgan maqola/liga/jamoa sahifalari.
// Saqlash: har kun uchun bitta hash (`stat:d:<sana>`), maydonlar:
//   v - jami ko'rishlar, u - noyob tashrifchilar,
//   a:<slug> - maqola, l:<liga> - liga sahifasi, t:<id> - jamoa sahifasi.
// Bu faqat kuzatuv uchun: baza ulanmagan bo'lsa yoki xato bo'lsa jim o'tkazib yuboriladi, sahifa buzilmaydi.

import { kvHgetall, kvHincr, kvIncrEx, kvMode } from "./kv";
import { dateTashkent, todayTashkent } from "./format";

const dayKey = (date: string) => `stat:d:${date}`;

// Ko'rish allaqachon sanalgan (dedupe qilingan) bo'lsa chaqiriladi: kunlik hisoblagichlarni oshiradi.
export async function recordDayCounts(field: string, visitor: string | null): Promise<void> {
  if (kvMode() === "none" || !visitor) return;
  try {
    const date = todayTashkent();
    await kvHincr(dayKey(date), field, 1);
    await kvHincr(dayKey(date), "v", 1);
    // Noyob tashrifchi: bir tashrifchi kuniga bir marta
    if ((await kvIncrEx(`uv:${date}:${visitor}`, 86400)) === 1) await kvHincr(dayKey(date), "u", 1);
  } catch {
    /* statistika muhim emas */
  }
}

// Liga/jamoa kabi sahifalar uchun: bir tashrifchi bir sahifani 30 daqiqada bir marta sanaladi.
export async function recordView(field: string, visitor: string | null): Promise<void> {
  if (kvMode() === "none" || !visitor) return;
  try {
    if ((await kvIncrEx(`vs:${field}:${visitor}`, 1800)) === 1) await recordDayCounts(field, visitor);
  } catch {
    /* statistika muhim emas */
  }
}

export type DayStat = { date: string; views: number; visitors: number; fields: Record<string, number> };

export async function getDailyStats(days = 14): Promise<DayStat[]> {
  const dates: string[] = [];
  for (let i = days - 1; i >= 0; i--) dates.push(dateTashkent(-i));
  const hashes = await Promise.all(dates.map((d) => kvHgetall(dayKey(d)).catch(() => ({} as Record<string, string>))));
  return dates.map((date, i) => {
    const h = hashes[i];
    const fields: Record<string, number> = {};
    for (const [k, v] of Object.entries(h)) fields[k] = Number(v) || 0;
    return { date, views: fields.v ?? 0, visitors: fields.u ?? 0, fields };
  });
}

// Maydonlarni prefiks bo'yicha kunlar bo'yicha yig'ib, eng ko'plarini qaytaradi.
export function topByPrefix(stats: DayStat[], prefix: string, limit = 10): { id: string; count: number }[] {
  const sum = new Map<string, number>();
  for (const d of stats) {
    for (const [k, v] of Object.entries(d.fields)) {
      if (k.startsWith(prefix)) sum.set(k.slice(prefix.length), (sum.get(k.slice(prefix.length)) ?? 0) + v);
    }
  }
  return Array.from(sum, ([id, count]) => ({ id, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}
