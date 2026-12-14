// O'yinlarni olish uchun manbalarni tartib bilan sinaydi: birinchisi xato bersa yoki bo'sh bo'lsa, keyingisiga o'tadi.
//   O'zbekiston Superligasi, Yevropa Ligasi : ESPN -> TheSportsDB
//   Tennis                                  : ESPN -> TheSportsDB
//   MMA                                     : ESPN (UFC) -> API-Sports
//   Boks                                    : TheSportsDB
//   Chempionlar Ligasi va 5 yirik liga      : football-data.org

import { fetchFootballDataLeagueGames } from "./football-data";
import { fetchEspnMmaGames, fetchEspnSoccerGames, fetchEspnTennisGames } from "./espn";
import { fetchMmaGamesForDate, type LeagueDef, type SyncFailReason, type SyncResult } from "./sports-api";
import { fetchTheSportsDbLeagueGames, fetchTheSportsDbSportGames } from "./thesportsdb";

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
  if (def.theSportsDbMatch) sources.push({ name: "TheSportsDB", run: () => fetchTheSportsDbLeagueGames(def, date) });
  return firstWithGames(sources);
}

export const fetchTennisGamesAny = (date: string) =>
  firstWithGames([
    { name: "ESPN", run: () => fetchEspnTennisGames(date) },
    { name: "TheSportsDB", run: () => fetchTheSportsDbSportGames("Tennis", date) },
  ]);

export const fetchMmaGamesAny = (date: string) =>
  firstWithGames([
    { name: "ESPN", run: () => fetchEspnMmaGames(date) },
    { name: "API-Sports", run: () => fetchMmaGamesForDate(date) },
  ]);

export const fetchBoxingGamesAny = (date: string) => fetchTheSportsDbSportGames("Boxing", date);
