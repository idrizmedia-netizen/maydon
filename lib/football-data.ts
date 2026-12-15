// football-data.org orqali yirik Yevropa chempionatlari va Chempionlar Ligasi ma'lumotlarini olish:
// kunlik o'yinlar, liga jadvali va butun mavsum natijalari.
// Bepul reja mangu bepul (to'lov talab qilinmaydi), lekin faqat belgilangan turnirlarni
// qamraydi (O'zbekiston Superligasi va UEFA Yevropa Ligasi bu yerda YO'Q -
// ular lib/thesportsdb.ts orqali olinadi). Limit: 10 so'rov/daqiqa.
//
// Kalitni bepul olish: www.football-data.org/client/register - ro'yxatdan o'tgach
// emailingizga token keladi, uni Vercel'da FOOTBALL_DATA_TOKEN nomi bilan qo'shing.

import {
  FOOTBALL_LEAGUES,
  tashkentDate,
  tashkentTime,
  type FetchedGame,
  type LeagueDef,
  type SyncFailReason,
  type SyncResult,
} from "./sports-api";
import { seasonOf, type LeagueMatch, type Scorer, type StandingRow, type StandingTable } from "./league-store";
import { shiftDate } from "./format";
import type { GameStatus } from "./games";

const TOKEN = process.env.FOOTBALL_DATA_TOKEN;

type FDStatus = "SCHEDULED" | "TIMED" | "IN_PLAY" | "PAUSED" | "FINISHED" | "POSTPONED" | "SUSPENDED" | "CANCELLED" | "AWARDED";

function mapStatus(status: FDStatus): GameStatus {
  if (status === "IN_PLAY" || status === "PAUSED") return "jonli";
  if (status === "FINISHED" || status === "AWARDED") return "tugadi";
  return "rejalashtirilgan";
}

type FDTeam = { id?: number; name: string | null; shortName?: string | null; tla?: string | null; crest?: string | null };
type FDMatch = {
  id: number;
  utcDate: string;
  status: FDStatus;
  matchday?: number | null;
  stage?: string | null;
  season?: { startDate?: string };
  competition?: { code?: string };
  homeTeam: FDTeam;
  awayTeam: FDTeam;
  score: { fullTime: { home: number | null; away: number | null } };
};
type MatchesResponse = { matches: FDMatch[] };

type Fail = { ok: false; reason: SyncFailReason; detail?: string };

// Bitta GET so'rov: xatolarni SyncResult uslubidagi sabablarga aylantiradi.
async function fdGet<T>(path: string): Promise<{ ok: true; data: T } | Fail> {
  if (!TOKEN) return { ok: false, reason: "no_key", detail: "FOOTBALL_DATA_TOKEN topilmadi" };
  try {
    const res = await fetch(`https://api.football-data.org/v4${path}`, {
      headers: { "X-Auth-Token": TOKEN },
      cache: "no-store",
    });
    if (res.status === 429) return { ok: false, reason: "rate_limited" };

    let json: unknown = null;
    try {
      json = await res.json();
    } catch {
      /* javob JSON emas - pastda umumiy xato sifatida qaytariladi */
    }
    if (!res.ok) {
      const detail = (json as { message?: string } | null)?.message;
      return { ok: false, reason: "http_error", detail: detail ? detail.slice(0, 200) : `HTTP ${res.status}` };
    }
    return { ok: true, data: json as T };
  } catch {
    return { ok: false, reason: "network_error" };
  }
}

function toFetchedGame(m: FDMatch, leagueLabel: string): FetchedGame {
  return {
    team1: m.homeTeam.name ?? "?",
    team2: m.awayTeam.name ?? "?",
    time: tashkentTime(m.utcDate),
    status: mapStatus(m.status),
    score1: m.score.fullTime.home,
    score2: m.score.fullTime.away,
    league: leagueLabel,
    extId: String(m.id),
    utcDate: m.utcDate,
    matchday: m.matchday ?? null,
    stage: m.stage ?? null,
    logo1: m.homeTeam.crest ?? null,
    logo2: m.awayTeam.crest ?? null,
  };
}

export function toLeagueMatch(m: FDMatch | FetchedGame): LeagueMatch {
  // FetchedGame (kunlik yuklash) va FDMatch (mavsum yuklash) bir xil LeagueMatch'ga aylantiriladi.
  if ("homeTeam" in m) {
    const date = tashkentDate(m.utcDate);
    return {
      id: `fd-${m.id}`,
      date,
      time: tashkentTime(m.utcDate),
      season: m.season?.startDate ? m.season.startDate.slice(0, 4) : seasonOf(date),
      matchday: m.matchday ?? null,
      stage: m.stage ?? null,
      team1: m.homeTeam.name ?? "?",
      team2: m.awayTeam.name ?? "?",
      crest1: m.homeTeam.crest ?? null,
      crest2: m.awayTeam.crest ?? null,
      score1: m.score.fullTime.home,
      score2: m.score.fullTime.away,
      status: mapStatus(m.status),
    };
  }
  const date = m.utcDate ? tashkentDate(m.utcDate) : "";
  return {
    id: `fd-${m.extId}`,
    date,
    time: m.time,
    season: seasonOf(date),
    matchday: m.matchday ?? null,
    stage: m.stage ?? null,
    team1: m.team1,
    team2: m.team2,
    crest1: m.logo1 ?? null,
    crest2: m.logo2 ?? null,
    score1: m.score1,
    score2: m.score2,
    status: m.status,
  };
}

// `date`: "YYYY-MM-DD" (Toshkent) - Kecha/Bugun/Ertaga tabidan tanlangan sana.
// API UTC sanalar bilan ishlaydi, Toshkent esa UTC+5, shuning uchun kechki (Toshkent vaqti bilan
// ertasi kunga o'tadigan) o'yinlar ham tushishi uchun bir kun oldindan so'raymiz va Toshkent
// sanasi bo'yicha qayta saralaymiz.
export async function fetchFootballDataLeagueGames(def: LeagueDef, date: string): Promise<SyncResult> {
  if (!TOKEN) return { ok: false, reason: "no_key", detail: "FOOTBALL_DATA_TOKEN topilmadi" };
  if (!def.footballDataCode) return { ok: false, reason: "not_found" };

  const res = await fdGet<MatchesResponse>(
    `/competitions/${def.footballDataCode}/matches?dateFrom=${shiftDate(date, -1)}&dateTo=${date}`
  );
  if (!res.ok) return res;

  const games = (res.data.matches ?? [])
    .filter((m) => tashkentDate(m.utcDate) === date)
    .map((m) => toFetchedGame(m, def.label));
  return { ok: true, games };
}

/* ---------- Liga jadvali ---------- */

type FDStandingsResponse = {
  competition?: { emblem?: string | null };
  standings: {
    stage?: string;
    type?: string;
    group?: string | null;
    table: {
      position: number;
      team: FDTeam;
      playedGames: number;
      won: number;
      draw: number;
      lost: number;
      points: number;
      goalsFor: number;
      goalsAgainst: number;
      goalDifference: number;
      form?: string | null;
    }[];
  }[];
};

function groupTitle(group: string | null | undefined): string | null {
  // Faqat haqiqiy guruhlar ("GROUP_A") sarlavha oladi. Oddiy ligada API "Matchday" kabi texnik
  // nom qaytaradi - uni ko'rsatmaymiz.
  const m = group ? /^GROUP_([A-Z])$/.exec(group) : null;
  return m ? `${m[1]} guruhi` : null;
}

export async function fetchLeagueStandings(
  def: LeagueDef
): Promise<{ ok: true; tables: StandingTable[]; emblem: string | null } | Fail> {
  if (!def.footballDataCode) return { ok: false, reason: "not_found" };
  const res = await fdGet<FDStandingsResponse>(`/competitions/${def.footballDataCode}/standings`);
  if (!res.ok) return res;

  const tables: StandingTable[] = [];
  for (const s of res.data.standings ?? []) {
    if (s.type && s.type !== "TOTAL") continue; // uy/mehmon jadvallarini o'tkazib yuboramiz
    const rows: StandingRow[] = (s.table ?? []).map((r) => ({
      pos: r.position,
      team: r.team.shortName || r.team.name || "?",
      crest: r.team.crest ?? null,
      played: r.playedGames,
      won: r.won,
      draw: r.draw,
      lost: r.lost,
      gf: r.goalsFor,
      ga: r.goalsAgainst,
      gd: r.goalDifference,
      points: r.points,
      form: r.form ?? null,
    }));
    if (rows.length) tables.push({ title: groupTitle(s.group), rows });
  }
  if (tables.length === 0) return { ok: false, reason: "not_found", detail: "Jadval bo'sh" };
  return { ok: true, tables, emblem: res.data.competition?.emblem ?? null };
}

/* ---------- Butun mavsum o'yinlari (natijalar arxivi) ---------- */

export async function fetchLeagueSeasonMatches(
  def: LeagueDef
): Promise<{ ok: true; matches: LeagueMatch[] } | Fail> {
  if (!def.footballDataCode) return { ok: false, reason: "not_found" };
  const res = await fdGet<MatchesResponse>(`/competitions/${def.footballDataCode}/matches`);
  if (!res.ok) return res;
  return { ok: true, matches: (res.data.matches ?? []).map(toLeagueMatch) };
}

// Barcha football-data ligalarining o'yinlarini BITTA so'rov bilan oladi (oxirgi/kelgusi kunlar).
// Kunlik avtomatik yangilash (cron) shundan foydalanadi: natijalar tez va kam so'rov bilan saqlanadi.
export async function fetchRecentMatchesAllLeagues(
  fromDate: string,
  toDate: string
): Promise<{ ok: true; byLeague: Record<string, LeagueMatch[]> } | Fail> {
  const codeToKey = new Map(
    FOOTBALL_LEAGUES.filter((l) => l.footballDataCode).map((l) => [l.footballDataCode!, l.key as string])
  );
  const codes = Array.from(codeToKey.keys()).join(",");
  const res = await fdGet<MatchesResponse>(
    `/matches?dateFrom=${shiftDate(fromDate, -1)}&dateTo=${toDate}&competitions=${codes}`
  );
  if (!res.ok) return res;

  const byLeague: Record<string, LeagueMatch[]> = {};
  for (const m of res.data.matches ?? []) {
    const key = m.competition?.code ? codeToKey.get(m.competition.code) : undefined;
    if (!key) continue;
    (byLeague[key] ??= []).push(toLeagueMatch(m));
  }
  return { ok: true, byLeague };
}

/* ---------- Bombardirlar ---------- */

type FDScorersResponse = {
  scorers?: {
    player: { name: string | null };
    team: FDTeam;
    playedMatches?: number | null;
    goals?: number | null;
    assists?: number | null;
    penalties?: number | null;
  }[];
};

export async function fetchLeagueScorers(def: LeagueDef, limit = 30): Promise<{ ok: true; rows: Scorer[] } | Fail> {
  if (!def.footballDataCode) return { ok: false, reason: "not_found" };
  const res = await fdGet<FDScorersResponse>(`/competitions/${def.footballDataCode}/scorers?limit=${limit}`);
  if (!res.ok) return res;
  const rows: Scorer[] = (res.data.scorers ?? [])
    .filter((x) => x.player?.name)
    .map((x, i) => ({
      pos: i + 1,
      player: x.player.name!,
      team: x.team.shortName || x.team.name || "?",
      crest: x.team.crest ?? null,
      played: x.playedMatches ?? null,
      goals: x.goals ?? 0,
      assists: x.assists ?? null,
      penalties: x.penalties ?? null,
    }));
  if (rows.length === 0) return { ok: false, reason: "not_found", detail: "Bombardirlar ro'yxati bo'sh" };
  return { ok: true, rows };
}
