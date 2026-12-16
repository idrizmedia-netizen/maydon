// Liga jadvallari va o'yinlar arxivi (natijalar). Football-data.org'dan olingan ma'lumotlar bazada
// saqlanadi, shuning uchun sahifani ochgan tashrifchi hech qanday tashqi API'ni chaqirmaydi va
// o'tgan o'yinlar natijalari yo'qolmaydi.
//
// Saqlash: har liga uchun ikkita kalit:
//   lg:st:<liga>  -> jadval (oxirgi yangilangan holati)
//   lg:mt:<liga>  -> o'yinlar ro'yxati (id bo'yicha birlashtiriladi, oxirgi 3 mavsum saqlanadi)

import { kvDel, kvGet, kvMget, kvSet } from "./kv";
import { FOOTBALL_LEAGUES } from "./sports-api";
import { getGames, type GameStatus } from "./games";
import { dateTashkent, shiftDate } from "./format";

export type StandingRow = {
  pos: number;
  team: string;
  crest: string | null;
  played: number;
  won: number;
  draw: number;
  lost: number;
  gf: number;
  ga: number;
  gd: number;
  points: number;
  form: string | null; // masalan "W,D,L,W,W"
};

export type StandingTable = { title: string | null; rows: StandingRow[] };
export type StoredStandings = { updatedAt: number; tables: StandingTable[] };

export type LeagueMatch = {
  id: string;
  date: string; // YYYY-MM-DD, Toshkent vaqti bilan
  time: string; // HH:MM, Toshkent
  season: string; // mavsum boshlangan yil, masalan "2026"
  matchday: number | null;
  stage: string | null;
  team1: string;
  team2: string;
  crest1: string | null;
  crest2: string | null;
  score1: number | null;
  score2: number | null;
  status: GameStatus;
};
export type StoredMatches = { updatedAt: number; matches: LeagueMatch[] };

const stKey = (league: string) => `lg:st:${league}`;
const mtKey = (league: string) => `lg:mt:${league}`;

// Mavsum boshlangan yil: iyuldan keyingi sanalar shu yilning mavsumiga, undan oldingilar oldingi yilnikiga kiradi.
export function seasonOf(date: string): string {
  const [y, m] = date.split("-").map(Number);
  return String(m >= 7 ? y : y - 1);
}

function parse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function getStandings(league: string): Promise<StoredStandings | null> {
  return parse<StoredStandings>(await kvGet(stKey(league)).catch(() => null));
}

export async function saveStandings(league: string, tables: StandingTable[], emblem?: string | null): Promise<void> {
  await kvSet(stKey(league), JSON.stringify({ updatedAt: Date.now(), tables } satisfies StoredStandings));
  if (emblem && /^https:\/\//.test(emblem)) await kvSet(emblemKey(league), emblem);
}

/* ---------- Liga logotiplari ---------- */
// Tartib: admin qo'lda qo'ygan logotip > API'dan kelgan emblema > football-data.org'ning standart manzili.
// Hech biri yuklanmasa, LeagueBadge rangli belgiga qaytadi.

const logoKey = (league: string) => `lg:logo:${league}`; // admin qo'lda
const emblemKey = (league: string) => `lg:emblem:${league}`; // API'dan

export async function getLeagueLogos(): Promise<Record<string, string>> {
  const keys = FOOTBALL_LEAGUES.map((l) => l.key as string);
  const values = await kvMget([...keys.map(logoKey), ...keys.map(emblemKey)]).catch(() => [] as (string | null)[]);
  const out: Record<string, string> = {};
  FOOTBALL_LEAGUES.forEach((l, i) => {
    const manual = values[i];
    const auto = values[keys.length + i];
    const fallback = l.footballDataCode ? `https://crests.football-data.org/${l.footballDataCode}.png` : null;
    const url = manual || auto || fallback;
    if (url) out[l.key] = url;
  });
  return out;
}

// Tashqi manba (masalan ESPN) liga logotipini bergan bo'lsa, avtomatik emblema sifatida saqlanadi.
export async function saveLeagueEmblem(league: string, url: string): Promise<void> {
  if (/^https:\/\/\S+$/.test(url) && url.length <= 500) await kvSet(emblemKey(league), url);
}

// Admin qo'lda logotip manzilini qo'yadi (bo'sh qiymat - o'chirish). Faqat https.
export async function setLeagueLogo(league: string, url: string): Promise<boolean> {
  const clean = url.trim();
  if (!clean) {
    await kvDel(logoKey(league));
    return true;
  }
  // https:// havola yoki admin yuklagan rasm (/api/img/<id>)
  if (clean.length > 500 || !(/^https:\/\/\S+$/.test(clean) || /^\/api\/img\/[a-z0-9]{8,32}$/.test(clean))) return false;
  await kvSet(logoKey(league), clean);
  return true;
}

export async function getStoredMatches(league: string): Promise<StoredMatches | null> {
  return parse<StoredMatches>(await kvGet(mtKey(league)).catch(() => null));
}

// Yangi o'yinlarni mavjudlariga qo'shadi (bir xil id bo'lsa yangilaydi - masalan hisob chiqqanda).
export async function upsertMatches(league: string, incoming: LeagueMatch[]): Promise<number> {
  if (incoming.length === 0) return 0;
  const current = parse<StoredMatches>(await kvGet(mtKey(league), { fresh: true }));
  const map = new Map<string, LeagueMatch>();
  for (const m of current?.matches ?? []) map.set(m.id, m);
  for (const m of incoming) map.set(m.id, m);

  // Joyni tejash: oxirgi 3 mavsumni saqlaymiz.
  const seasons = Array.from(new Set(Array.from(map.values()).map((m) => m.season))).sort().reverse().slice(0, 3);
  const keep = Array.from(map.values()).filter((m) => seasons.includes(m.season));
  keep.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

  await kvSet(mtKey(league), JSON.stringify({ updatedAt: Date.now(), matches: keep } satisfies StoredMatches));
  return incoming.length;
}

// football-data.org'siz ligalar (O'zbekiston Superligasi, Yevropa Ligasi) uchun: kunlik saqlangan
// o'yinlardan oxirgi kunlar va kelgusi kunlar ro'yxatini yig'adi.
export async function getDailyLeagueMatches(label: string, daysBack = 30, daysAhead = 7): Promise<LeagueMatch[]> {
  const today = dateTashkent(0);
  const dates: string[] = [];
  for (let i = -daysBack; i <= daysAhead; i++) dates.push(shiftDate(today, i));
  const perDay = await Promise.all(dates.map((d) => getGames(d).catch(() => [])));
  const out: LeagueMatch[] = [];
  perDay.forEach((games, i) => {
    for (const g of games) {
      if (g.league !== label) continue;
      out.push({
        id: `d-${dates[i]}-${g.id}`,
        date: dates[i],
        time: g.time,
        season: seasonOf(dates[i]),
        matchday: null,
        stage: null,
        team1: g.team1,
        team2: g.team2,
        crest1: g.logo1 ?? null,
        crest2: g.logo2 ?? null,
        score1: g.score1,
        score2: g.score2,
        status: g.status,
      });
    }
  });
  return out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}


/* ---------- Bombardirlar ---------- */

export type Scorer = {
  pos: number;
  player: string;
  team: string;
  crest: string | null;
  played: number | null;
  goals: number;
  assists: number | null;
  penalties: number | null;
};
export type StoredScorers = { updatedAt: number; rows: Scorer[] };

const scKey = (league: string) => `lg:sc:${league}`;

export async function getScorers(league: string): Promise<StoredScorers | null> {
  return parse<StoredScorers>(await kvGet(scKey(league)).catch(() => null));
}

export async function saveScorers(league: string, rows: Scorer[]): Promise<void> {
  await kvSet(scKey(league), JSON.stringify({ updatedAt: Date.now(), rows } satisfies StoredScorers));
}

/* ---------- TheSportsDB ligalari (Superliga, Yevropa Ligasi): jadval uchun liga raqami ---------- */
// Kunlik o'yinlar kelganda TheSportsDB o'yin bilan birga liga raqami (idLeague) va mavsumni ham beradi.
// Shuni eslab qolamiz, keyin jadvalni shu raqam bilan so'raymiz.

export type TsdbLeagueMeta = { id: string; season: string };
const tsdbKey = (league: string) => `lg:tsdb:${league}`;
const savedMeta = new Map<string, string>();

export async function saveTsdbLeagueMeta(league: string, meta: TsdbLeagueMeta): Promise<void> {
  const value = JSON.stringify(meta);
  if (savedMeta.get(league) === value) return;
  savedMeta.set(league, value);
  await kvSet(tsdbKey(league), value);
}

export async function getTsdbLeagueMeta(league: string): Promise<TsdbLeagueMeta | null> {
  return parse<TsdbLeagueMeta>(await kvGet(tsdbKey(league), { fresh: true }).catch(() => null));
}
