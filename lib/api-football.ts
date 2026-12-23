// Zaxira manba: API-Football (api-sports.io), rasmiy API. Bepul reja: kuniga 100 so'rov, hamma musobaqalar ochiq.
// Kalitni https://dashboard.api-football.com da oling va Vercel'da API_FOOTBALL_KEY qilib qo'ying.
// Bitta so'rov butun kunning hamma o'yinlarini beradi; natija bazada keshlanadi, shuning uchun kuniga ~40 so'rov ketadi.
// Faqat LeagueDef.apiFootball (liga raqami + nom tekshiruvi) bor musobaqalar olinadi: noto'g'ri liga aralashib qolmasligi uchun.

import { kvGet, kvSet } from "./kv";
import { dateTashkent } from "./format";
import { FOOTBALL_LEAGUES, tashkentDate, tashkentTime, type FetchedGame, type LeagueDef, type SyncResult } from "./sports-api";
import type { GameStatus } from "./games";

type Fixture = {
  fixture?: { date?: string; status?: { short?: string } };
  league?: { id?: number; name?: string };
  teams?: { home?: { name?: string; logo?: string }; away?: { name?: string; logo?: string } };
  goals?: { home?: number | null; away?: number | null };
};
type Cached = { at: number; byKey: Record<string, FetchedGame[]> };

const status = (s?: string): GameStatus | "skip" => {
  if (!s) return "rejalashtirilgan";
  if (/^(PST|CANC|SUSP|ABD|AWD|WO)$/.test(s)) return "skip";
  if (/^(FT|AET|PEN)$/.test(s)) return "tugadi";
  if (/^(1H|HT|2H|ET|BT|P|LIVE|INT)$/.test(s)) return "jonli";
  return "rejalashtirilgan";
};

// Kesh muddati: bugun - 60 daqiqa, ertaga - 3 soat, kecha - 6 soat (so'rovlarni tejash uchun).
function ttlMs(date: string): number {
  if (date === dateTashkent(0)) return 60 * 60_000;
  if (date > dateTashkent(0)) return 3 * 3_600_000;
  return 6 * 3_600_000;
}

async function loadDay(date: string): Promise<Cached | null> {
  const key = process.env.API_FOOTBALL_KEY?.trim();
  if (!key) return null;
  const cacheKey = `apif:day:${date}`;
  try {
    const c = JSON.parse((await kvGet(cacheKey, { fresh: true })) ?? "") as Cached;
    if (Date.now() - c.at < ttlMs(date)) return c;
  } catch {
    /* keshda yo'q */
  }
  try {
    const res = await fetch(`https://v3.football.api-sports.io/fixtures?date=${date}&timezone=Asia/Tashkent`, {
      headers: { "x-apisports-key": key, Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { response?: Fixture[]; errors?: unknown };
    if (!Array.isArray(json.response)) return null; // limit tugagan yoki kalit xato: errors maydonida
    const byKey: Record<string, FetchedGame[]> = {};
    for (const f of json.response) {
      const def = FOOTBALL_LEAGUES.find((l) => l.apiFootball && l.apiFootball.id === f.league?.id && l.apiFootball.name.test(f.league?.name ?? ""));
      const iso = f.fixture?.date;
      const t1 = f.teams?.home?.name;
      const t2 = f.teams?.away?.name;
      if (!def || !iso || !t1 || !t2 || tashkentDate(iso) !== date) continue;
      const st = status(f.fixture?.status?.short);
      if (st === "skip") continue;
      const played = st !== "rejalashtirilgan";
      (byKey[def.key] ??= []).push({
        team1: t1,
        team2: t2,
        time: tashkentTime(iso),
        status: st,
        score1: played ? (f.goals?.home ?? null) : null,
        score2: played ? (f.goals?.away ?? null) : null,
        league: def.label,
        logo1: f.teams?.home?.logo ?? null,
        logo2: f.teams?.away?.logo ?? null,
      });
    }
    const out: Cached = { at: Date.now(), byKey };
    await kvSet(cacheKey, JSON.stringify(out)).catch(() => {});
    return out;
  } catch {
    return null;
  }
}

export async function fetchApiFootballGames(def: LeagueDef, date: string): Promise<SyncResult> {
  if (!def.apiFootball) return { ok: false, reason: "not_found" };
  const day = await loadDay(date);
  if (!day) return { ok: false, reason: "network_error", detail: process.env.API_FOOTBALL_KEY ? "so'rov bajarilmadi (limit yoki kalit)" : "API_FOOTBALL_KEY yo'q" };
  return { ok: true, games: day.byKey[def.key] ?? [] };
}
