// TheSportsDB orqali football-data.org qamramaydigan turnirlarni olish:
// O'zbekiston Superligasi va UEFA Yevropa Ligasi.
//
// Bepul, ochiq test kaliti ("123") ishlatiladi - ro'yxatdan o'tish shart emas, lekin
// limit past (~30 so'rov/daqiqa umumiy). Xohlasangiz patreon.com/thesportsdb orqali
// shaxsiy bepul/pullik kalit olib, Vercel'da THESPORTSDB_KEY qilib qo'yishingiz mumkin -
// shunda limit yuqoriroq bo'ladi.
//
// DIQQAT: bu ma'lumotlar foydalanuvchilar tomonidan to'ldiriladigan (crowd-sourced)
// ochiq bazadan kelgani uchun sifat notekis bo'lishi mumkin - ayrim kunlar uchun
// ma'lumot umuman bo'lmasligi yoki kechroq qo'shilishi mumkin. Bepul reja "jonli"
// hisobni real vaqtda yangilamaydi (faqat pullik Premium V2'da bor) - shuning uchun
// hisob mavjud bo'lsa "tugadi", aks holda "rejalashtirilgan" deb belgilanadi.

import type { FetchedGame, LeagueDef, SyncFailReason, SyncResult } from "./sports-api";
import type { GameStatus } from "./games";
import { saveTsdbLeagueMeta, type StandingRow } from "./league-store";

const CUSTOM_KEY = process.env.THESPORTSDB_KEY;
// Shaxsiy kalit bo'lmasa, ochiq test kaliti "123" ishlatiladi. Eski "3" kaliti TheSportsDB tomonidan
// butunlay o'chirilgan (403 qaytaradi), shuning uchun u endi sinalmaydi.
const KEYS = CUSTOM_KEY ? [CUSTOM_KEY] : ["123"];
const KEY = KEYS[0];
const HEADERS = { "User-Agent": "Mozilla/5.0 (compatible; MaydonBot/1.0)", Accept: "application/json" };

type TSDBEvent = {
  idLeague?: string | null;
  strSeason?: string | null;
  strLeague: string | null;
  strHomeTeam: string | null;
  strAwayTeam: string | null;
  intHomeScore: string | null;
  intAwayScore: string | null;
  strTime: string | null;
  strTimestamp: string | null;
  strStatus: string | null;
};

type EventsDayResponse = { events: TSDBEvent[] | null };

function mapStatus(status: string | null, hasScore: boolean): GameStatus {
  const s = (status ?? "").toUpperCase().trim();
  if (["FT", "FINISHED", "MATCH FINISHED", "AET", "AP", "FT_PEN"].includes(s)) return "tugadi";
  if (["1H", "2H", "HT", "LIVE", "IN PLAY", "ET"].includes(s)) return "jonli";
  if (!s && hasScore) return "tugadi";
  return "rejalashtirilgan";
}

function eventTime(e: TSDBEvent): string {
  if (e.strTimestamp) {
    try {
      return new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Tashkent",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(e.strTimestamp));
    } catch {
      /* pastdagi strTime fallback ishlatiladi */
    }
  }
  return (e.strTime ?? "").slice(0, 5);
}

// `date`: "YYYY-MM-DD" — Kecha/Bugun/Ertaga tabidan tanlangan sana.
export async function fetchTheSportsDbLeagueGames(def: LeagueDef, date: string): Promise<SyncResult> {
  if (!def.theSportsDbMatch) return { ok: false, reason: "not_found" };
  const res = await tsdbEventsDay(date, "Soccer");
  if (!res.ok) return res;
  const matched = res.events.filter((e) => def.theSportsDbMatch!.test(e.strLeague ?? ""));
  // Liga raqami va mavsumni eslab qolamiz: keyin jadvalni shu bilan so'raymiz.
  const withId = matched.find((e) => e.idLeague && e.strSeason);
  if (withId) await saveTsdbLeagueMeta(def.key, { id: String(withId.idLeague), season: String(withId.strSeason) }).catch(() => {});
  return { ok: true, games: matched.map((e) => toFetchedGame(e, def.label)) };
}

// Tennis va boks kabi sport turlarida "liga" tushunchasi yo'q (turnirlar har hafta
// o'zgaradi) - shuning uchun kunlik BARCHA o'yin/janglarni bitta so'rov bilan olamiz,
// har birining o'z turniri nomi (strLeague) "league" maydoniga yoziladi (guruhlash uchun).
export async function fetchTheSportsDbSportGames(sport: string, date: string): Promise<SyncResult> {
  const res = await tsdbEventsDay(date, sport);
  if (!res.ok) return res;
  return { ok: true, games: res.events.map((e) => toFetchedGame(e, e.strLeague ?? undefined)) };
}

function snippet(text: string): string {
  return text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 140);
}

async function tsdbEventsDay(
  date: string,
  sport: string
): Promise<{ ok: true; events: TSDBEvent[] } | { ok: false; reason: SyncFailReason; detail?: string }> {
  let last: { ok: false; reason: SyncFailReason; detail?: string } = { ok: false, reason: "network_error" };
  for (const key of KEYS) {
    try {
      const res = await fetch(
        `https://www.thesportsdb.com/api/v1/json/${key}/eventsday.php?d=${date}&s=${encodeURIComponent(sport)}`,
        { headers: HEADERS, cache: "no-store" }
      );
      if (res.status === 429) return { ok: false, reason: "rate_limited" };
      const text = await res.text().catch(() => "");
      if (!res.ok) {
        last = { ok: false, reason: "http_error", detail: `HTTP ${res.status}${text ? `: ${snippet(text)}` : ""}` };
        if (res.status === 401 || res.status === 403) continue; // boshqa kalitni sinaymiz
        return last;
      }
      let json: unknown = null;
      try {
        json = JSON.parse(text);
      } catch {
        /* JSON emas - bo'sh ro'yxat deb olinadi */
      }
      const events = ((json as EventsDayResponse | null)?.events ?? []).filter((e) => e.strHomeTeam && e.strAwayTeam);
      return { ok: true, events };
    } catch {
      last = { ok: false, reason: "network_error" };
    }
  }
  return last;
}

function toFetchedGame(e: TSDBEvent, league: string | undefined): FetchedGame {
  const score1 = e.intHomeScore !== null ? Number(e.intHomeScore) : null;
  const score2 = e.intAwayScore !== null ? Number(e.intAwayScore) : null;
  return {
    team1: e.strHomeTeam!,
    team2: e.strAwayTeam!,
    time: eventTime(e),
    status: mapStatus(e.strStatus, score1 !== null),
    score1,
    score2,
    league,
  };
}

/* ---------- Liga jadvali ---------- */

type TSDBTableRow = {
  intRank?: string | null;
  strTeam?: string | null;
  strBadge?: string | null;
  strTeamBadge?: string | null;
  intPlayed?: string | null;
  intWin?: string | null;
  intDraw?: string | null;
  intLoss?: string | null;
  intGoalsFor?: string | null;
  intGoalsAgainst?: string | null;
  intGoalDifference?: string | null;
  intPoints?: string | null;
  strForm?: string | null;
};

const num = (v: string | null | undefined) => (v !== null && v !== undefined && v !== "" ? Number(v) || 0 : 0);

// Bepul kalitda bu so'rov hamma liga uchun ham ishlamasligi mumkin - shunda jadval yo'q deb hisoblanadi.
export async function fetchTheSportsDbTable(
  leagueId: string,
  season: string
): Promise<{ ok: true; rows: StandingRow[] } | { ok: false; reason: SyncFailReason; detail?: string }> {
  try {
    const res = await fetch(
      `https://www.thesportsdb.com/api/v1/json/${KEY}/lookuptable.php?l=${encodeURIComponent(leagueId)}&s=${encodeURIComponent(season)}`,
      { cache: "no-store" }
    );
    if (res.status === 429) return { ok: false, reason: "rate_limited" };
    if (!res.ok) return { ok: false, reason: "http_error", detail: `HTTP ${res.status}` };
    const json = (await res.json().catch(() => null)) as { table?: TSDBTableRow[] | null } | null;
    const rows: StandingRow[] = (json?.table ?? [])
      .filter((r) => r.strTeam)
      .map((r, i) => ({
        pos: num(r.intRank) || i + 1,
        team: r.strTeam!,
        crest: r.strBadge || r.strTeamBadge || null,
        played: num(r.intPlayed),
        won: num(r.intWin),
        draw: num(r.intDraw),
        lost: num(r.intLoss),
        gf: num(r.intGoalsFor),
        ga: num(r.intGoalsAgainst),
        gd: num(r.intGoalDifference),
        points: num(r.intPoints),
        form: r.strForm || null,
      }))
      .sort((a, b) => a.pos - b.pos);
    if (rows.length === 0) return { ok: false, reason: "not_found", detail: "Jadval bo'sh" };
    return { ok: true, rows };
  } catch {
    return { ok: false, reason: "network_error" };
  }
}
