// Jamoalar reytingi: o'yin kimlar o'rtasida ekanini (kuchli/o'rta/zaif) aniqlaydi.
//
// Baho ikki manbadan olinadi (qo'shimcha API so'rovisiz, bazadagi jadvallardan):
//   1) Yetakchi klublar ro'yxati (ELITE/TOP): kuboklarda va Chempionlar Ligasida jadvalda ko'rinmagan klublar uchun ham ishlaydi;
//   2) Chempionat jadvalidagi o'rin va so'nggi 5 o'yin formasi (trend): yuqori o'rindagi va yaxshi formadagi jamoa baholanadi.
// Natija 0-100 ball. Telegram tarkiblari/natijalari va avto-maqolalar shu ball bilan saralanadi.

import { getStandings, getStoredMatches, type LeagueMatch, type StandingRow } from "./league-store";
import { FOOTBALL_LEAGUES, type LeagueDef } from "./sports-api";
import { shortTeamName } from "./team-name";
import { isUzbekClub, isUzbekistanNational, plain } from "./uz-players";

// Eng kuchli klublar (96 ball). Nomlar plain() shaklida; ESPN va football-data nomlari ikkalasi ham kiritilgan.
const ELITE = [
  "real madrid", "barcelona", "bayern", "bayern munich", "bayern munchen", "man city", "manchester city", "liverpool", "arsenal",
  "psg", "paris saint germain", "inter", "inter milan", "internazionale",
];
// Yirik klublar (86 ball)
const TOP = [
  "man united", "manchester united", "chelsea", "tottenham", "atletico", "atletico madrid", "juventus", "milan", "ac milan", "napoli",
  "dortmund", "borussia dortmund", "leverkusen", "bayer leverkusen", "newcastle", "aston villa", "roma", "atalanta", "benfica",
  "porto", "sporting cp", "sporting", "ajax", "galatasaray", "fenerbahce", "marseille", "monaco", "lazio", "leipzig", "athletic",
  "villarreal", "real sociedad", "betis", "fiorentina", "psv", "feyenoord", "celtic", "al hilal", "al nassr", "al ittihad",
];

// Faqat to'liq moslik: "inter" -> "Inter Miami" bilan adashmasligi uchun.
const inList = (key: string, list: string[]) => list.includes(key);

export type TeamRating = {
  team: string;
  score: number; // 0-100
  elite: boolean; // ELITE/TOP ro'yxatida
  uz: boolean; // o'zbek futbolchisi bor klub yoki O'zbekiston terma jamoasi
  uzDomestic: boolean; // O'zbekiston Superligasi klubi (AFC kuboklarida ham e'tiborga olinadi)
  leagueKey: string | null;
  leagueLabel: string | null;
  pos: number | null;
  of: number | null;
  row: StandingRow | null;
  formWins: number | null; // so'nggi 5 o'yindagi g'alabalar
};

export const tierLabel = (score: number): string => (score >= 90 ? "Yevropaning yetakchi klublaridan biri" : score >= 78 ? "kuchli jamoa" : score >= 55 ? "o'rta darajadagi jamoa" : "reytingi pastroq jamoa");

/* ---------- Nomlarni moslashtirish ---------- */

const key = (name: string) => plain(shortTeamName(name));

export function sameTeam(a: string, b: string): boolean {
  const x = key(a);
  const y = key(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  return s.length >= 6 && s.split(" ")[0] === l.split(" ")[0] && s.split(" ").every((w) => l.split(" ").includes(w));
}

function findRow(team: string, rows: StandingRow[]): StandingRow | null {
  return rows.find((r) => key(r.team) === key(team)) ?? rows.find((r) => sameTeam(r.team, team)) ?? null;
}

/* ---------- Jadvallar (10 daqiqa keshlanadi) ---------- */

type Table = { def: LeagueDef; rows: StandingRow[] };
let cache: { at: number; tables: Table[] } | null = null;

async function loadTables(): Promise<Table[]> {
  if (cache && Date.now() - cache.at < 10 * 60_000) return cache.tables;
  const all = await Promise.all(
    FOOTBALL_LEAGUES.map(async (def) => {
      const st = await getStandings(def.key).catch(() => null);
      return (st?.tables ?? []).map((t) => ({ def, rows: t.rows }));
    })
  );
  const tables = all.flat().filter((t) => t.rows.length > 0);
  cache = { at: Date.now(), tables };
  return tables;
}

// Kubok -> shu mamlakat chempionati(lari): kubok jamoalari reytingi chempionatdagi o'rniga qarab olinadi.
const CUP_HOME: Record<string, string[]> = {
  "copa-del-rey": ["la-liga"],
  "fa-cup": ["premier-league", "championship"],
  "efl-cup": ["premier-league", "championship"],
  "dfb-pokal": ["bundesliga"],
  "coppa-italia": ["serie-a"],
  "coupe-de-france": ["ligue-1"],
  "turkish-cup": ["super-lig"],
  supercoppa: ["serie-a"],
  "community-shield": ["premier-league"],
  "supercopa-espana": ["la-liga"],
  "dfl-supercup": ["bundesliga"],
  "trophee-champions": ["ligue-1"],
  "turkish-super-cup": ["super-lig"],
  "portugal-supertaca": ["primeira-liga"],
  "johan-cruyff-shield": ["eredivisie"],
};

const DOMESTIC_GROUPS = new Set(["top", "boshqa", "uzbekiston"]);

export function leagueWeight(def: LeagueDef): number {
  if (def.key === "champions-league") return 1;
  if (def.group === "top") return 1;
  return 0.8;
}

export async function rateTeam(team: string, def?: LeagueDef): Promise<TeamRating> {
  const tables = await loadTables();
  const k = key(team);
  const national = isUzbekistanNational(team);
  const uz = national || isUzbekClub(team);

  // Qaysi jadvallardan qidiramiz: avval shu musobaqaning o'zi (chempionat bo'lsa), keyin kubok mamlakati, keyin boshqa chempionatlar.
  const own = def && DOMESTIC_GROUPS.has(def.group) ? [def.key as string] : [];
  const home = def ? CUP_HOME[def.key] ?? [] : [];
  const order = [...own, ...home];
  const ranked = [
    ...order.flatMap((lk) => tables.filter((t) => t.def.key === lk)),
    ...tables.filter((t) => !order.includes(t.def.key) && DOMESTIC_GROUPS.has(t.def.group)),
    ...tables.filter((t) => !DOMESTIC_GROUPS.has(t.def.group) && t.def.key === "champions-league"),
  ];
  let found: { table: Table; row: StandingRow } | null = null;
  for (const t of ranked) {
    const row = findRow(team, t.rows);
    if (row) {
      found = { table: t, row };
      break;
    }
  }

  let score = 35; // jadvalda ham, ro'yxatda ham yo'q (quyi liga jamoasi)
  let formWins: number | null = null;
  if (found) {
    const n = found.table.rows.length;
    const pos = found.row.pos;
    score = (100 - ((pos - 1) * 60) / Math.max(1, n - 1)) * leagueWeight(found.table.def);
    const form = (found.row.form ?? "").split(",").filter(Boolean).slice(-5);
    if (form.length >= 3) {
      formWins = form.filter((x) => x === "W").length;
      score += formWins >= 4 ? 6 : formWins === 3 ? 3 : 0;
    }
  }
  const elite = inList(k, ELITE) || inList(k, TOP);
  if (inList(k, ELITE)) score = Math.max(score, 96);
  else if (inList(k, TOP)) score = Math.max(score, 86);
  if (uz) score = Math.max(score, 80);

  return {
    team,
    score: Math.round(Math.min(100, score)),
    elite,
    uz,
    uzDomestic: found?.table.def.key === "uzbekistan",
    leagueKey: found?.table.def.key ?? null,
    leagueLabel: found?.table.def.label ?? null,
    pos: found?.row.pos ?? null,
    of: found?.table.rows.length ?? null,
    row: found?.row ?? null,
    formWins,
  };
}

export const NOTABLE = 78;
export const isNotable = (r: TeamRating): boolean => r.score >= NOTABLE;

/* ---------- Musobaqa ahamiyati va tanlov qoidalari ---------- */

// Musobaqaning asosiy og'irligi (o'yinlarni ahamiyat tartibida saralash uchun)
export function competitionWeight(def: LeagueDef): number {
  if (def.key === "champions-league") return 40;
  if (def.group === "top") return 35;
  if (def.key === "uzbekistan") return 32;
  if (def.group === "milliy-kuboklar") return 26;
  if (def.group === "terma") return 30;
  if (def.group === "kuboklar") return 24;
  return 12;
}

export function matchImportance(def: LeagueDef, a: TeamRating, b: TeamRating): number {
  const hi = Math.max(a.score, b.score);
  const lo = Math.min(a.score, b.score);
  return Math.round(competitionWeight(def) + hi * 0.6 + lo * 0.3 + (a.uz || b.uz ? 40 : 0));
}

export type PostDecision = { post: boolean; mode: "pair" | "single"; side?: "home" | "away"; reason: string };

// Telegramga yuborish qoidasi (tarkib va natijalar uchun bir xil):
//   - O'zbekiston terma jamoasi yoki o'zbek futbolchisi bor klub o'yini: har doim;
//   - Top-5 chempionat va Chempionlar Ligasi: kamida bitta jamoa yetakchi yoki jadvalda yuqori o'rinda (ikkalasi shunday bo'lsa - juftlik, aks holda yakka);
//   - O'zbekiston Superligasi: jadvaldagi eng yuqori jamoalar o'yini;
//   - Boshqa chempionat va kuboklar: faqat yetakchi (ELITE/TOP) klub o'ynasa.
export function decidePost(def: LeagueDef, home: TeamRating, away: TeamRating, forDigest = false): PostDecision {
  if (home.uz || away.uz || (def.key !== "uzbekistan" && (home.uzDomestic || away.uzDomestic))) return { post: true, mode: "pair", reason: "o'zbek futbolchisi" };
  const hn = isNotable(home);
  const an = isNotable(away);
  const eliteAny = home.elite || away.elite;

  if (def.group === "top" || def.key === "champions-league") {
    if (hn && an) return { post: true, mode: "pair", reason: "yuqori reytingli ikki jamoa" };
    if (hn || an) return { post: true, mode: forDigest ? "pair" : "single", side: hn ? "home" : "away", reason: "yuqori reytingli jamoa" };
    return { post: false, mode: "pair", reason: "reytingi past" };
  }
  if (def.key === "uzbekistan") {
    const top = (r: TeamRating) => r.pos !== null && r.pos <= 4;
    if (forDigest) return { post: true, mode: "pair", reason: "Superliga" };
    if (top(home) || top(away)) return { post: true, mode: top(home) && top(away) ? "pair" : "single", side: top(home) ? "home" : "away", reason: "Superliga yetakchilari" };
    return { post: false, mode: "pair", reason: "Superliga: yetakchi emas" };
  }
  if (eliteAny) {
    if (home.elite && away.elite) return { post: true, mode: "pair", reason: "yetakchi klublar" };
    return { post: true, mode: forDigest ? "pair" : "single", side: home.elite ? "home" : "away", reason: "yetakchi klub" };
  }
  return { post: false, mode: "pair", reason: "yetakchi klub yo'q" };
}

/* ---------- Maqola uchun kontekst ---------- */

export type MatchContext = {
  home: TeamRating;
  away: TeamRating;
  h2h: LeagueMatch[]; // shu mavsumdagi oldingi uchrashuvlar (yangisi birinchi)
  nextHome: LeagueMatch | null;
  nextAway: LeagueMatch | null;
};

export async function buildMatchContext(def: LeagueDef, home: string, away: string, date: string): Promise<MatchContext> {
  const [rh, ra] = await Promise.all([rateTeam(home, def), rateTeam(away, def)]);
  const keys = Array.from(new Set([def.key as string, ...(rh.leagueKey ? [rh.leagueKey] : []), ...(ra.leagueKey ? [ra.leagueKey] : [])]));
  const stored = (await Promise.all(keys.map((k) => getStoredMatches(k).catch(() => null)))).flatMap((s) => s?.matches ?? []);
  const uniq = new Map<string, LeagueMatch>();
  for (const m of stored) uniq.set(m.id, m);
  const all = [...uniq.values()];

  const involves = (m: LeagueMatch, t: string) => sameTeam(m.team1, t) || sameTeam(m.team2, t);
  const h2h = all
    .filter((m) => m.status === "tugadi" && m.date < date && involves(m, home) && involves(m, away))
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))
    .slice(0, 2);
  const next = (t: string) =>
    all
      .filter((m) => m.status !== "tugadi" && m.date > date && involves(m, t))
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0] ?? null;
  return { home: rh, away: ra, h2h, nextHome: next(home), nextAway: next(away) };
}
