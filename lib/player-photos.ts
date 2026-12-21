// Futbolchi rasmi: ESPN'da rasm bo'lmasa, TheSportsDB'dan qidiriladi. Topilgan manzil bazada saqlanadi.
// Noto'g'ri odam rasmi chiqmasligi uchun ism to'liq mos kelishi shart; topilmasa rasmda forma raqami qoladi.

import { kvGet, kvSet } from "./kv";

type Found = { u: string; at: number }; // u: "" - rasm topilmagan
type Player = { strPlayer?: string; strPlayerAlternate?: string; strSport?: string; strTeam?: string; strCutout?: string; strThumb?: string };

const DAY = 86_400_000;
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const words = (s: string) => norm(s).split(" ").filter((w) => w.length > 3);

// undefined - so'rov bajarilmadi (limit yoki tarmoq), "" - rasm yo'q.
export async function findPlayerPhoto(name: string, team: string): Promise<string | undefined> {
  const full = norm(name);
  if (!full) return "";
  const cacheKey = `player-photo:${full.replace(/ /g, "-")}:${norm(team).replace(/ /g, "-")}`;
  try {
    const c = JSON.parse((await kvGet(cacheKey, { fresh: true })) ?? "") as Found;
    if (Date.now() - c.at < (c.u ? 30 : 3) * DAY) return c.u;
  } catch {
    /* keshda yo'q */
  }
  try {
    const key = process.env.THESPORTSDB_KEY?.trim() || "123";
    const res = await fetch(`https://www.thesportsdb.com/api/v1/json/${key}/searchplayers.php?p=${encodeURIComponent(name)}`, {
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
    });
    if (!res.ok) return undefined;
    const list = ((await res.json()) as { player?: Player[] | null }).player ?? [];
    const same = list.filter((p) => p.strSport === "Soccer" && [p.strPlayer, ...(p.strPlayerAlternate ?? "").split(/[,;]/)].some((n) => norm(n ?? "") === full));
    const teamWords = words(team);
    const hit = same.find((p) => words(p.strTeam ?? "").some((w) => teamWords.includes(w))) ?? (same.length === 1 && full.includes(" ") ? same[0] : undefined);
    const src = hit?.strCutout || hit?.strThumb || "";
    const url = src.startsWith("https://") ? `${src}/small` : "";
    await kvSet(cacheKey, JSON.stringify({ u: url, at: Date.now() } satisfies Found)).catch(() => {});
    return url;
  } catch {
    return undefined;
  }
}
