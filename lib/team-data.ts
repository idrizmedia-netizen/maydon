// Jamoa ma'lumotlari: football-data.org bazaga yozilgan jadvallar va o'yinlardan yig'iladi (qo'shimcha API so'rovisiz).
// Jamoa shaxsi logotipidagi raqam bilan aniqlanadi (crests.football-data.org/57.png -> 57): jadvalda jamoa
// qisqa nom bilan ("Man City"), o'yinlarda to'liq nom bilan ("Manchester City FC") yozilgani uchun nom bo'yicha
// moslashtirish ishonchsiz, logotip raqami esa ikkalasida ham bir xil.

import { FOOTBALL_LEAGUES, type LeagueDef } from "./sports-api";
import { getStandings, getStoredMatches, type LeagueMatch, type StandingRow, type StoredStandings } from "./league-store";
import { slugify } from "./slug";
import { todayTashkent } from "./format";

export function crestId(url?: string | null): number | null {
  const m = url ? /crests\.football-data\.org\/(\d+)\./.exec(url) : null;
  return m ? Number(m[1]) : null;
}

// Jamoa sahifasi manzili: /jamoa/57-arsenal. Logotip football-data.org'dan bo'lmasa, sahifa yo'q (null).
export function teamHref(crest: string | null | undefined, name: string): string | null {
  const id = crestId(crest);
  return id ? `/jamoa/${id}-${slugify(name)}` : null;
}

export function parseTeamParam(param: string): number | null {
  const m = /^(\d{1,8})(?:-|$)/.exec(param);
  return m ? Number(m[1]) : null;
}

export type LeagueBundle = { def: LeagueDef; standings: StoredStandings | null; matches: LeagueMatch[] };

export async function loadLeagueBundles(): Promise<LeagueBundle[]> {
  const defs = FOOTBALL_LEAGUES.filter((l) => l.footballDataCode);
  return Promise.all(
    defs.map(async (def) => {
      const [standings, stored] = await Promise.all([getStandings(def.key), getStoredMatches(def.key)]);
      return { def, standings, matches: stored?.matches ?? [] };
    })
  );
}

// Hisobni top va aksiya reytingi uchun: barcha futbol musobaqalari (kuboklar, Turkiya, Saudiya va boshqalar ham).
// Jadval faqat football-data.org musobaqalarida bor; qolganlarida faqat saqlangan o'yinlar olinadi.
export async function loadAllBundles(): Promise<LeagueBundle[]> {
  const all = await Promise.all(
    FOOTBALL_LEAGUES.map(async (def) => {
      const [standings, stored] = await Promise.all([def.footballDataCode ? getStandings(def.key) : Promise.resolve(null), getStoredMatches(def.key).catch(() => null)]);
      return { def, standings, matches: stored?.matches ?? [] };
    })
  );
  return all.filter((b) => b.matches.length > 0 || b.def.footballDataCode);
}

const involves = (m: LeagueMatch, id: number) => crestId(m.crest1) === id || crestId(m.crest2) === id;

export type TeamLeague = { def: LeagueDef; row: StandingRow | null; tableTitle: string | null };
export type TeamInfo = {
  id: number;
  name: string; // qisqa nom (jadvaldagidek)
  fullName: string | null; // o'yinlardagi to'liq nom
  crest: string | null;
  leagues: TeamLeague[];
  finished: LeagueMatch[]; // yangisi birinchi
  upcoming: LeagueMatch[]; // yaqini birinchi
};

export function buildTeam(bundles: LeagueBundle[], id: number): TeamInfo | null {
  const today = todayTashkent();
  let name: string | null = null;
  let fullName: string | null = null;
  let crest: string | null = null;
  const leagues: TeamLeague[] = [];
  let all: LeagueMatch[] = [];

  for (const b of bundles) {
    let row: StandingRow | null = null;
    let tableTitle: string | null = null;
    for (const t of b.standings?.tables ?? []) {
      const r = t.rows.find((x) => crestId(x.crest) === id);
      if (r) {
        row = r;
        tableTitle = t.title;
        name = name ?? r.team;
        crest = crest ?? r.crest;
        break;
      }
    }
    const mine = b.matches.filter((m) => involves(m, id));
    for (const m of mine) {
      const home = crestId(m.crest1) === id;
      fullName = fullName ?? (home ? m.team1 : m.team2);
      crest = crest ?? (home ? m.crest1 : m.crest2);
    }
    if (row || mine.length) leagues.push({ def: b.def, row, tableTitle });
    all = all.concat(mine);
  }
  if (leagues.length === 0 && all.length === 0) return null;

  const season = all.reduce((mx, m) => (m.season > mx ? m.season : mx), "");
  const current = all.filter((m) => m.season === season);
  const finished = current
    .filter((m) => m.status === "tugadi")
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  const upcoming = current
    .filter((m) => m.status !== "tugadi" && (m.date >= today || m.status === "jonli"))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

  return { id, name: name ?? fullName ?? "Jamoa", fullName, crest, leagues, finished, upcoming };
}

export async function getTeam(id: number): Promise<TeamInfo | null> {
  return buildTeam(await loadLeagueBundles(), id);
}

// Barcha ma'lum jamoalar (sitemap uchun).
export async function getTeamIndex(): Promise<{ id: number; name: string }[]> {
  const bundles = await loadLeagueBundles();
  const out = new Map<number, string>();
  for (const b of bundles) {
    for (const t of b.standings?.tables ?? []) {
      for (const r of t.rows) {
        const id = crestId(r.crest);
        if (id && !out.has(id)) out.set(id, r.team);
      }
    }
  }
  return Array.from(out, ([id, name]) => ({ id, name }));
}

// Sevimli jamoalar uchun qisqa ma'lumot: keyingi va oxirgi o'yin.
export type TeamBrief = { id: number; name: string; crest: string | null; next: LeagueMatch | null; last: LeagueMatch | null };

export async function getTeamBriefs(favs: { id: number; name: string; crest: string | null }[]): Promise<TeamBrief[]> {
  if (favs.length === 0) return [];
  const bundles = await loadLeagueBundles();
  return favs.map((f) => {
    const t = buildTeam(bundles, f.id);
    return { id: f.id, name: f.name, crest: t?.crest ?? f.crest, next: t?.upcoming[0] ?? null, last: t?.finished[0] ?? null };
  });
}
