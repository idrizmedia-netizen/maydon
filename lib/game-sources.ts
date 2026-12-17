// O'yinlarni olish uchun manbalarni tartib bilan sinaydi: birinchisi xato bersa yoki bo'sh bo'lsa, keyingisiga o'tadi.
//   football-data ligalari (5 yirik liga, Chempionlar Ligasi, Jahon va Yevropa chempionati...) : football-data.org
//   Boshqa musobaqalar (Superliga, Yevropa va Osiyo kuboklari, yoshlar, olimpiada...)           : ESPN -> TheSportsDB
// ESPN'ning "site.api" manzili Vercel'da bloklanadi; lib/espn.ts avval "site.web.api" manzilini sinaydi.

import { fetchFootballDataLeagueGames } from "./football-data";
import { fetchEspnSoccerGames } from "./espn";
import { upsertGames } from "./game-sync";
import { FOOTBALL_LEAGUES, type LeagueDef, type SyncFailReason, type SyncResult } from "./sports-api";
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
  if (def.theSportsDbMatch) sources.push({ name: "TheSportsDB", run: () => fetchTheSportsDbLeagueGames(def, date) });
  return firstWithGames(sources);
}

// football-data bermaydigan musobaqalar (ESPN/TheSportsDB): bir kun uchun hammasini parallel olib, bazaga yozadi.
// Birinchi navbatda parallel so'rov (tez), keyin ketma-ket yozish (bir xil kun yozuvlari to'qnashmasligi uchun).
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
  for (const { r } of results) {
    if (r.ok) {
      if (r.games.length) await upsertGames("futbol", r.games, date);
      saved += r.games.length;
    } else if (r.reason === "rate_limited") rateLimited = true;
  }
  return { saved, rateLimited };
}
