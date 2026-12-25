// Jamoa logotiplarini avtomatik topish - TheSportsDB (bepul, ochiq) API orqali.
// https://www.thesportsdb.com - "123" bu ommaviy sinov kaliti (eski "3" kaliti o'chirilgan), taxminan
// daqiqasiga 30 so'rovga cheklangan, shuning uchun natijalarni ombor (KV)da uzoq muddat keshlaymiz.
//
// Diqqat: TheSportsDB asosan futbol va yirik xalqaro sport turlarini qamrab oladi.
// Milliy kurash kabi mahalliy sport turlaridagi jamoalar/sportchilar uchun
// logotip odatda topilmaydi - bu holda funksiya shunchaki null qaytaradi va
// interfeys jamoa nomini logotipsiz ko'rsatadi (xato bermaydi).

import { kvGet, kvMget, kvSet } from "./kv";

const API = `https://www.thesportsdb.com/api/v1/json/${process.env.THESPORTSDB_KEY || "123"}/searchteams.php`;
// Prefiks o'zgartirildi: eski "3" kaliti 403 qaytarganda "topilmadi" deb keshlangan yozuvlar endi hisobga olinmaydi.
const CACHE_PREFIX = "team-logo2:";
const NOT_FOUND = "__YOQ__"; // topilmagan nomlarni ham keshlab, har safar qayta so'ramaslik uchun
const CACHE_DAYS = 30;

function cacheKey(name: string) {
  return CACHE_PREFIX + name.trim().toLowerCase();
}

type SearchTeamsResponse = {
  teams: { strTeamBadge?: string | null }[] | null;
};

// ok: false - so'rov muvaffaqiyatsiz (limit, tarmoq, 403...): bunda natija keshlanmaydi, keyingi safar qayta uriniladi.
async function fetchLogo(name: string): Promise<{ ok: boolean; logo: string | null }> {
  try {
    const res = await fetch(`${API}?t=${encodeURIComponent(name)}`, {
      signal: AbortSignal.timeout(5000),
      next: { revalidate: 60 * 60 * 24 * CACHE_DAYS },
    });
    if (!res.ok) return { ok: false, logo: null };
    const data = (await res.json()) as SearchTeamsResponse;
    const badge = data.teams?.[0]?.strTeamBadge;
    return { ok: true, logo: badge ? badge : null };
  } catch {
    return { ok: false, logo: null };
  }
}

// Bitta jamoa nomi uchun logotip manzilini qaytaradi (topilmasa - null).
export async function getTeamLogo(name: string): Promise<string | null> {
  const team = name.trim();
  if (!team) return null;

  const key = cacheKey(team);
  const cached = await kvGet(key).catch(() => null);
  if (cached !== null) return cached === NOT_FOUND ? null : cached;

  const { ok, logo } = await fetchLogo(team);
  // Kesh yozish muvaffaqiyatsiz bo'lsa ham (masalan, baza ulanmagan bo'lsa) sahifa buzilmasin.
  if (ok) await kvSet(key, logo ?? NOT_FOUND).catch(() => {});
  return logo;
}

// Bir nechta jamoa nomi uchun logotiplarni bir vaqtda topadi: { "Pakhtakor": "https://...", "Nasaf": null }
export async function getTeamLogos(names: string[]): Promise<Record<string, string | null>> {
  const unique = Array.from(new Set(names.map((n) => n.trim()).filter(Boolean)));
  const entries = await Promise.all(unique.map(async (n) => [n, await getTeamLogo(n)] as const));
  return Object.fromEntries(entries);
}

// Sahifa uchun: faqat bazada tayyor logotiplar (tashqi so'rov yo'q). Qidirilmagan nomlar `missing`da qaytadi -
// ularni javobdan keyin getTeamLogos bilan to'ldirish mumkin.
export async function getCachedTeamLogos(names: string[]): Promise<{ logos: Record<string, string | null>; missing: string[] }> {
  const unique = Array.from(new Set(names.map((n) => n.trim()).filter(Boolean)));
  const values = await kvMget(unique.map(cacheKey)).catch(() => unique.map(() => null));
  const logos: Record<string, string | null> = {};
  const missing: string[] = [];
  unique.forEach((n, i) => {
    const v = values[i];
    logos[n] = v && v !== NOT_FOUND ? v : null;
    if (v === null) missing.push(n);
  });
  return { logos, missing };
}
