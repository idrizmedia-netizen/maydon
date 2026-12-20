// ESPN'ning ochiq natijalar (scoreboard) API'si: kalit va ro'yxatdan o'tish talab qilinmaydi.
// Biz bundan quyidagilar uchun foydalanamiz (TheSportsDB bepul kaliti ishlamay qolganda ham ma'lumot kelishi uchun):
//   - UEFA Yevropa Ligasi (va mavjud bo'lsa boshqa futbol ligalari)
//   - Tennis (ATP va WTA)
//   - MMA (UFC janglari)
// DIQQAT: bu rasmiy, kafolatlangan API emas - ESPN uni istalgan vaqt o'zgartirishi mumkin. Shuning uchun har bir
// qism xatoga chidamli yozilgan: javob kutilgandan boshqacha bo'lsa, o'yinlar bo'sh ro'yxat sifatida qaytadi, sayt buzilmaydi.

import { saveLeagueEmblem, type StandingRow, type StandingTable } from "./league-store";
import { shiftDate } from "./format";
import { tashkentDate, tashkentTime, type FetchedGame, type LeagueDef, type SyncFailReason, type SyncResult } from "./sports-api";
import type { GameStatus } from "./games";

// ESPN'ning "site.api.espn.com" manzili Vercel (data-markaz) serverlariga Akamai orqali 403 "Access Denied" qaytaradi.
// Xuddi shu ma'lumotni "site.web.api.espn.com" manzili beradi va u bloklanmaydi (bir necha mustaqil xabar, 2026-dekabr).
// Shuning uchun avval "web" manzili, keyin eski manzil sinaladi. Har birini ikki xil sarlavha bilan urinib ko'ramiz.
// Qo'lda boshqarish: Vercel'da ESPN_BASE_URL (masalan, o'z proxy manzilingiz) - u eng birinchi sinaladi.
const custom = process.env.ESPN_BASE_URL?.trim().replace(/\/$/, "");
export const ESPN_HOSTS = [
  ...(custom ? [custom] : []),
  "https://site.web.api.espn.com/apis/site/v2/sports",
  "https://site.api.espn.com/apis/site/v2/sports",
];
const HEADER_VARIANTS: Record<string, string>[] = [
  { Accept: "application/json" },
  {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
    Accept: "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
  },
];
export const ESPN_ATTEMPTS = ESPN_HOSTS.flatMap((base) => HEADER_VARIANTS.map((headers) => ({ base, headers })));
let goodAttempt = 0; // oxirgi ishlagan variant (server nusxasi ichida eslab qolinadi)

type Fail = { ok: false; reason: SyncFailReason; detail?: string };

export type EspnDetail = {
  type?: { id?: string; text?: string };
  clock?: { value?: number; displayValue?: string };
  team?: { id?: string };
  scoringPlay?: boolean;
  penaltyKick?: boolean;
  ownGoal?: boolean;
  shootout?: boolean;
  redCard?: boolean;
  athletesInvolved?: { displayName?: string; shortName?: string; fullName?: string }[];
};
export type EspnCompetitor = Competitor;
type Competitor = {
  id?: string;
  homeAway?: string;
  score?: string | number | null;
  winner?: boolean;
  team?: { id?: string; displayName?: string; shortDisplayName?: string; logo?: string; color?: string; alternateColor?: string };
  shootoutScore?: string | number | null;
  athlete?: { displayName?: string; fullName?: string; flag?: { href?: string } };
  linescores?: { value?: number; winner?: boolean }[];
};
type Status = { type?: { state?: string; name?: string } };
type Competition = {
  date?: string;
  startDate?: string;
  competitors?: Competitor[];
  status?: Status;
  details?: EspnDetail[];
  venue?: { fullName?: string; address?: { city?: string } };
  attendance?: number;
  notes?: { headline?: string }[];
};
export type EspnEvent = {
  id?: string;
  name?: string;
  date?: string;
  status?: Status;
  competitions?: Competition[];
  season?: { slug?: string };
  groupings?: { competitions?: Competition[] }[];
};
type Scoreboard = { leagues?: { name?: string; logos?: { href?: string }[] }[]; events?: EspnEvent[] };
export type EspnCompetition = Competition;

// Javob matnidan HTML teglarini olib tashlab, qisqa ko'rinishga keltiradi (xato xabarlari uchun).
export function snippet(text: string): string {
  return text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 140);
}

async function espnGet<T = Scoreboard>(path: string, v2 = false): Promise<{ ok: true; json: T } | Fail> {
  // Ishlagan variantdan boshlaymiz, keyin qolganlarini sinaymiz.
  const order = [goodAttempt, ...ESPN_ATTEMPTS.map((_, i) => i).filter((i) => i !== goodAttempt)];
  let last: Fail = { ok: false, reason: "network_error" };
  for (const i of order) {
    const { base, headers } = ESPN_ATTEMPTS[i];
    try {
      const root = v2 ? base.replace("/apis/site/v2/sports", "/apis/v2/sports") : base; // jadval: /apis/v2/sports/... (site emas)
      const res = await fetch(`${root}/${path}`, { headers, cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (res.status === 429) {
        last = { ok: false, reason: "rate_limited" };
        continue;
      }
      const text = await res.text().catch(() => "");
      if (!res.ok) {
        last = { ok: false, reason: "http_error", detail: `HTTP ${res.status}${text ? `: ${snippet(text)}` : ""}` };
        continue; // 403 va boshqa xatolarda keyingi variantni sinaymiz
      }
      try {
        const json = JSON.parse(text) as T;
        goodAttempt = i;
        return { ok: true, json };
      } catch {
        last = { ok: false, reason: "http_error", detail: "ESPN javobi JSON emas" };
      }
    } catch {
      last = { ok: false, reason: "network_error" };
    }
  }
  return last;
}

const ymd = (d: string) => d.replace(/-/g, "");
// UTC va Toshkent sanalari farq qilgani uchun bir kun oldingidan boshlab so'raymiz, keyin Toshkent sanasi bo'yicha saralaymiz.

// ESPN futbol scoreboard'i kunlar ORALIG'ini ("20261214-20261215") qabul qilmaydi: noto'g'ri liga nomiga o'xshash bir xil
// 400 "Failed to get events endpoint" qaytaradi. Shuning uchun har kunni alohida so'raymiz va natijalarni birlashtiramiz.
async function espnDays(path: string, date: string): Promise<{ ok: true; json: Scoreboard } | Fail> {
  const days = [ymd(shiftDate(date, -1)), ymd(date)];
  const results = await Promise.all(days.map((d) => espnGet(`${path}/scoreboard?dates=${d}`)));
  const good = results.filter((r): r is { ok: true; json: Scoreboard } => r.ok);
  if (good.length === 0) return results[0] as Fail;
  const seen = new Set<string>();
  const events: EspnEvent[] = [];
  for (const g of good)
    for (const ev of g.json.events ?? []) {
      const key = `${ev.name ?? ""}|${ev.competitions?.[0]?.date ?? ev.date ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      events.push(ev);
    }
  return { ok: true, json: { ...good[0].json, events } };
}

// Liga logotipini ESPN'dan oladi (scoreboard javobidagi liga ma'lumoti; o'yin bo'lmagan kunda ham keladi).
export async function espnLeagueLogoSafe(slug: string): Promise<string | null> {
  const r = await espnGet(`soccer/${slug}/scoreboard`).catch(() => null);
  const logo = r && r.ok ? r.json.leagues?.[0]?.logos?.[0]?.href : null;
  return logo && logo.startsWith("https://") ? logo : null;
}

function mapState(st?: Status): GameStatus | "skip" {
  const name = (st?.type?.name ?? "").toUpperCase();
  if (/POSTPONED|CANCEL|SUSPENDED|ABANDON/.test(name)) return "skip";
  const s = st?.type?.state;
  if (s === "in") return "jonli";
  if (s === "post") return "tugadi";
  return "rejalashtirilgan";
}

function toNum(v: string | number | null | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

const nameOf = (c: Competitor | undefined) =>
  c?.team?.displayName ?? c?.team?.shortDisplayName ?? c?.athlete?.displayName ?? c?.athlete?.fullName ?? null;

const logoOf = (c: Competitor | undefined) => c?.team?.logo ?? c?.athlete?.flag?.href ?? null;

/* ---------- Futbol ---------- */

export async function fetchEspnSoccerGames(def: LeagueDef, date: string): Promise<SyncResult> {
  if (!def.espnSlug) return { ok: false, reason: "not_found" };
  const r = await espnDays(`soccer/${def.espnSlug}`, date);
  if (!r.ok) return r;

  // Liga logotipi (bo'lsa) avtomatik saqlanadi: Yevropa Ligasi logotipi shu yerdan keladi.
  const logo = r.json.leagues?.[0]?.logos?.[0]?.href;
  if (logo && logo.startsWith("https://")) await saveLeagueEmblem(def.key, logo).catch(() => {});

  const games: FetchedGame[] = [];
  for (const ev of r.json.events ?? []) {
    const comp = ev.competitions?.[0];
    const cs = comp?.competitors ?? [];
    const home = cs.find((c) => c.homeAway === "home") ?? cs[0];
    const away = cs.find((c) => c.homeAway === "away") ?? cs[1];
    const iso = comp?.date ?? ev.date;
    const t1 = nameOf(home);
    const t2 = nameOf(away);
    if (!iso || !t1 || !t2 || tashkentDate(iso) !== date) continue;
    const status = mapState(comp?.status ?? ev.status);
    if (status === "skip") continue;
    const played = status !== "rejalashtirilgan";
    games.push({
      team1: t1,
      team2: t2,
      time: tashkentTime(iso),
      status,
      score1: played ? toNum(home?.score) : null,
      score2: played ? toNum(away?.score) : null,
      league: def.label,
      logo1: logoOf(home),
      logo2: logoOf(away),
    });
  }
  return { ok: true, games };
}

/* ---------- Avto-maqola uchun: kunlik hodisalar (gollar va daqiqalar bilan) ---------- */

export type EspnDay = { events: EspnEvent[]; leagueName: string | null; leagueLogo: string | null };

// Berilgan kun (va oldingi kun, vaqt mintaqasi farqi uchun) hodisalarini qaytaradi. Tugagan o'yinlarda `details` (gollar) bo'ladi.
export async function fetchEspnEvents(slug: string, date: string): Promise<{ ok: true; day: EspnDay } | Fail> {
  const r = await espnDays(`soccer/${slug}`, date);
  if (!r.ok) return r;
  const lg = r.json.leagues?.[0];
  const logo = lg?.logos?.[0]?.href;
  return { ok: true, day: { events: r.json.events ?? [], leagueName: lg?.name ?? null, leagueLogo: logo && logo.startsWith("https://") ? logo : null } };
}

/* ---------- Jadval (faqat ESPN'dan: football-data bermagan musobaqalar uchun) ---------- */

type StandingEntry = {
  team?: { displayName?: string; shortDisplayName?: string; logos?: { href?: string }[] };
  stats?: { name?: string; value?: number; displayValue?: string }[];
};
type StandingsJson = {
  children?: { name?: string; standings?: { entries?: StandingEntry[] } }[];
  standings?: { entries?: StandingEntry[] };
};

function rowsOf(entries: StandingEntry[]): StandingRow[] {
  const rows = entries.map((e, i) => {
    const st = (n: string) => {
      const x = e.stats?.find((v) => v.name === n);
      const v = x?.value ?? Number(x?.displayValue);
      return Number.isFinite(v) ? Number(v) : 0;
    };
    const rank = st("rank");
    return {
      pos: rank > 0 ? rank : i + 1,
      team: e.team?.shortDisplayName ?? e.team?.displayName ?? "?",
      crest: e.team?.logos?.[0]?.href ?? null,
      played: st("gamesPlayed"),
      won: st("wins"),
      draw: st("ties"),
      lost: st("losses"),
      gf: st("pointsFor"),
      ga: st("pointsAgainst"),
      gd: st("pointDifferential") || st("pointsFor") - st("pointsAgainst"),
      points: st("points"),
      form: null,
    } satisfies StandingRow;
  });
  return rows.sort((a, b) => a.pos - b.pos);
}

export async function fetchEspnStandings(slug: string): Promise<{ ok: true; tables: StandingTable[] } | Fail> {
  const r = await espnGet<StandingsJson>(`soccer/${slug}/standings`, true);
  if (!r.ok) return r;
  const groups = r.json.children?.length ? r.json.children : [{ name: undefined, standings: r.json.standings }];
  const tables: StandingTable[] = [];
  for (const g of groups) {
    const entries = g.standings?.entries ?? [];
    if (entries.length === 0) continue;
    tables.push({ title: g.name && groups.length > 1 ? g.name : null, rows: rowsOf(entries) });
  }
  return tables.length > 0 ? { ok: true, tables } : { ok: false, reason: "not_found" };
}

/* ---------- Asosiy tarkiblar (o'yindan oldin) ---------- */

export type LineupPlayer = { name: string; jersey: string; pos: string; photo?: string | null };
export type TeamLineup = { side: "home" | "away"; team: string; logo: string | null; color: string | null; formation: string | null; players: LineupPlayer[] };

type SummaryJson = {
  rosters?: {
    homeAway?: string;
    formation?: string | { name?: string };
    team?: { displayName?: string; logo?: string; logos?: { href?: string }[]; color?: string };
    roster?: {
      starter?: boolean;
      jersey?: string | number;
      formationPlace?: string | number;
      athlete?: { id?: string | number; displayName?: string; shortName?: string; fullName?: string; headshot?: { href?: string } };
      position?: { abbreviation?: string };
    }[];
  }[];
};

// O'yin tarkiblari (odatda o'yindan ~1 soat oldin e'lon qilinadi). Har tomon uchun kamida 11 ta asosiy futbolchi bo'lsagina qaytariladi.
// Bir jamoaning tarkibi e'lon qilingan, ikkinchisiniki hali yo'q bo'lishi mumkin: shuning uchun har tomon alohida (null bo'lishi mumkin).
export async function fetchEspnLineupsPartial(slug: string, eventId: string): Promise<{ ok: true; home: TeamLineup | null; away: TeamLineup | null } | Fail> {
  const r = await espnGet<SummaryJson>(`soccer/${slug}/summary?event=${encodeURIComponent(eventId)}`);
  if (!r.ok) return r;
  const out: TeamLineup[] = [];
  for (const ro of r.json.rosters ?? []) {
    const starters = (ro.roster ?? [])
      .filter((p) => p.starter)
      .sort((a, b) => (Number(a.formationPlace) || 99) - (Number(b.formationPlace) || 99));
    const name = ro.team?.displayName;
    if (!name || starters.length < 11) continue;
    const logo = ro.team?.logo ?? ro.team?.logos?.[0]?.href ?? null;
    out.push({
      side: ro.homeAway === "away" ? "away" : "home",
      team: name,
      logo: logo && logo.startsWith("https://") ? logo : null,
      color: ro.team?.color ? `#${ro.team.color.replace(/^#/, "")}` : null,
      formation: typeof ro.formation === "string" ? ro.formation : ro.formation?.name ?? null,
      players: starters.slice(0, 11).map((p) => ({
        name: p.athlete?.displayName ?? p.athlete?.fullName ?? p.athlete?.shortName ?? "?",
        jersey: p.jersey !== undefined && p.jersey !== null ? String(p.jersey) : "",
        pos: p.position?.abbreviation ?? "",
        // Futbolchi rasmi: ESPN bergan manzil, bo'lmasa ESPN'ning standart rasm manzili (topilmasa, tarkib rasmida raqam chiqadi)
        photo: p.athlete?.headshot?.href?.startsWith("https://")
          ? p.athlete.headshot.href
          : p.athlete?.id !== undefined
          ? `https://a.espncdn.com/i/headshots/soccer/players/full/${p.athlete.id}.png`
          : null,
      })),
    });
  }
  const home = out.find((l) => l.side === "home") ?? null;
  const away = out.find((l) => l.side === "away") ?? null;
  if (!home && !away) return { ok: false, reason: "not_found" };
  return { ok: true, home, away };
}

// Ikkala jamoaning tarkibi ham e'lon qilingan bo'lsagina qaytaradi.
export async function fetchEspnLineups(slug: string, eventId: string): Promise<{ ok: true; lineups: TeamLineup[] } | Fail> {
  const r = await fetchEspnLineupsPartial(slug, eventId);
  if (!r.ok) return r;
  if (!r.home || !r.away) return { ok: false, reason: "not_found" };
  return { ok: true, lineups: [r.home, r.away] };
}
