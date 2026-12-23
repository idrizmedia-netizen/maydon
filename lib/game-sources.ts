// O'yinlarni olish uchun manbalarni tartib bilan sinaydi: birinchisi xato bersa yoki bo'sh bo'lsa, keyingisiga o'tadi.
//   football-data ligalari (5 yirik liga, Chempionlar Ligasi, Jahon va Yevropa chempionati...) : football-data.org
//   Boshqa musobaqalar (Superliga, Yevropa va Osiyo kuboklari, yoshlar, olimpiada...)           : ESPN -> TheSportsDB
// ESPN'ning "site.api" manzili Vercel'da bloklanadi; lib/espn.ts avval "site.web.api" manzilini sinaydi.

import { fetchFootballDataLeagueGames } from "./football-data";
import { fetchEspnSoccerGames } from "./espn";
import { fetchApiFootballGames } from "./api-football";
import { dateTashkent } from "./format";
import { upsertGames } from "./game-sync";
import { seasonOf, upsertMatches, type LeagueMatch } from "./league-store";
import { FOOTBALL_LEAGUES, type FetchedGame, type LeagueDef, type SyncFailReason, type SyncResult } from "./sports-api";
import { fetchTheSportsDbLeagueGames } from "./thesportsdb";

type Source = { name: string; run: () => Promise<SyncResult> };

// Birinchi o'yinlari bor natijani qaytaradi; hech biri o'yin bermasa - bo'sh (ok) natijani; hammasi xato bersa -
// har bir manbaning xatosini birlashtirib ko'rsatadi (admin sababini darhol ko'rishi uchun).
async function firstWithGames(sources: Source[]): Promise<SyncResult> {
  let emptyOk: SyncResult | null = null;
  const errors: { name: string; reason: SyncFailReason; detail?: string }[] = [];
  for (const src of sources) {
    const r = await src.run();
    if (r.ok && r.games.length > 0) return r;
    if (r.ok) emptyOk = emptyOk ?? r;
    else errors.push({ name: src.name, reason: r.reason, detail: r.detail });
  }
  if (emptyOk) return emptyOk;
  if (errors.length === 0) return { ok: false, reason: "not_found" };
  const last = errors[errors.length - 1];
  const detail = errors.map((e) => `${e.name}: ${e.detail ?? e.reason}`).join(" | ").slice(0, 240);
  return { ok: false, reason: last.reason, detail };
}

export async function fetchLeagueGamesAny(def: LeagueDef, date: string): Promise<SyncResult> {
  if (def.source === "football-data") return fetchFootballDataLeagueGames(def, date);
  const sources: Source[] = [];
  if (def.espnSlug) sources.push({ name: "ESPN", run: () => fetchEspnSoccerGames(def, date) });
  for (const alt of def.espnAlt ?? []) sources.push({ name: `ESPN(${alt})`, run: () => fetchEspnSoccerGames({ ...def, espnSlug: alt }, date) });
  if (def.apiFootball && process.env.API_FOOTBALL_KEY) sources.push({ name: "API-Football", run: () => fetchApiFootballGames(def, date) });
  if (def.theSportsDbMatch) sources.push({ name: "TheSportsDB", run: () => fetchTheSportsDbLeagueGames(def, date) });
  return firstWithGames(sources);
}

// FetchedGame -> LeagueMatch: liganing "Natijalar" va "Keyingi o'yinlar" ro'yxatlari shu yozuvlardan to'ladi.
const slugOf = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
function toLeagueMatch(def: LeagueDef, date: string, g: FetchedGame): LeagueMatch {
  return {
    id: `o:${def.key}:${date}:${slugOf(g.team1)}-${slugOf(g.team2)}`,
    date,
    time: g.time,
    season: seasonOf(date),
    matchday: null,
    stage: null,
    team1: g.team1,
    team2: g.team2,
    crest1: g.logo1 ?? null,
    crest2: g.logo2 ?? null,
    score1: g.score1,
    score2: g.score2,
    status: g.status,
  };
}

// Bitta musobaqaning bir kunlik o'yinlarini olib, o'yinlar markaziga ("games") va liga sahifasiga ("matches") yozadi.
export async function syncOpenLeagueDate(def: LeagueDef, date: string): Promise<{ saved: number; rateLimited: boolean }> {
  const r = await fetchLeagueGamesAny(def, date).catch(() => ({ ok: false, reason: "network_error" } as SyncResult));
  if (!r.ok) return { saved: 0, rateLimited: r.reason === "rate_limited" };
  if (r.games.length) {
    await upsertGames("futbol", r.games, date);
    await upsertMatches(def.key, r.games.map((g) => toLeagueMatch(def, date, g))).catch(() => {});
  }
  return { saved: r.games.length, rateLimited: false };
}

// football-data bermaydigan musobaqalar (ESPN/TheSportsDB): bir kun uchun hammasini parallel olib, bazaga yozadi.
// Avval parallel so'rov (tez), keyin ketma-ket yozish (bir xil kun yozuvlari to'qnashmasligi uchun).
// rate_limited = true bo'lsa, qolgan urinishlarni to'xtatish kerak.
export async function syncOpenLeaguesForDate(date: string): Promise<{ saved: number; rateLimited: boolean }> {
  const defs = FOOTBALL_LEAGUES.filter((l) => l.source !== "football-data");
  const results: { def: LeagueDef; r: SyncResult }[] = [];
  for (let i = 0; i < defs.length; i += 6) {
    const batch = defs.slice(i, i + 6);
    results.push(...(await Promise.all(batch.map(async (def) => ({ def, r: await fetchLeagueGamesAny(def, date).catch(() => ({ ok: false, reason: "network_error" } as SyncResult)) })))));
  }
  let saved = 0;
  let rateLimited = false;
  for (const { def, r } of results) {
    if (r.ok) {
      if (r.games.length) {
        await upsertGames("futbol", r.games, date);
        await upsertMatches(def.key, r.games.map((g) => toLeagueMatch(def, date, g))).catch(() => {});
      }
      saved += r.games.length;
    } else if (r.reason === "rate_limited") rateLimited = true;
  }
  return { saved, rateLimited };
}

// Tarixni to'ldirish: bir musobaqaning -10 dan +10 kungacha o'yinlarini yig'adi (natijalar va kelgusi o'yinlar ro'yxati to'lishi uchun).
export async function backfillOpenLeague(def: LeagueDef): Promise<number> {
  let saved = 0;
  const offsets = Array.from({ length: 21 }, (_, i) => i - 10);
  for (let i = 0; i < offsets.length; i += 4) {
    const rs = await Promise.all(offsets.slice(i, i + 4).map((o) => syncOpenLeagueDate(def, dateTashkent(o))));
    for (const r of rs) {
      saved += r.saved;
      if (r.rateLimited) return saved;
    }
  }
  return saved;
}
