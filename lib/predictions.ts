// "Hisobni top" o'yini: foydalanuvchilar yaqin o'yinlarning hisobini topishga harakat qiladi.
// Ochko (aniqroq hisob): aniq hisob - 5; to'g'ri natija va to'plar farqi - 3; faqat to'g'ri natija (g'alaba/durang) - 2;
// natija noto'g'ri, lekin bir jamoaning to'plari to'g'ri - 1; qolgani - 0. Aksiya (lib/promos.ts) bo'lsa, ochko ko'paytiriladi.
// Bashorat faqat o'yin boshlanishidan OLDIN qabul qilinadi va shu vaqtgacha o'zgartirilishi mumkin.
//
// Saqlash:
//   pred:u:<userId>   hash: o'yin id -> JSON {l: liga, a: 1-jamoa hisobi, b: 2-jamoa hisobi, t: vaqt}
//   pred:users        set: bashorat qilgan foydalanuvchilar
// Ochkolar saqlanmaydi, har safar o'yin natijalaridan hisoblanadi (natija tuzatilsa, ochko ham o'z-o'zidan tuzaladi).

import { kvHgetall, kvHset, kvSadd, kvSmembers } from "./kv";
import { getUserById } from "./users";
import { covers, multiplierFor, type Promo } from "./promos";
import type { LeagueBundle } from "./team-data";
import type { LeagueMatch } from "./league-store";

export type Prediction = { l: string; a: number; b: number; t: number };
export const MAX_GOALS = 20;

const userKey = (userId: string) => `pred:u:${userId}`;
const USERS_SET = "pred:users";

export function kickoffMs(m: Pick<LeagueMatch, "date" | "time">): number {
  const time = /^\d{1,2}:\d{2}$/.test(m.time) ? m.time.padStart(5, "0") : "00:00";
  const t = new Date(`${m.date}T${time}:00+05:00`).getTime(); // Toshkent vaqti
  return Number.isFinite(t) ? t : 0;
}

// Bashorat qilish mumkinmi: o'yin hali boshlanmagan va "rejalashtirilgan" holatda
export function isOpen(m: LeagueMatch, now = Date.now()): boolean {
  return m.status === "rejalashtirilgan" && kickoffMs(m) > now;
}

const outcome = (a: number, b: number) => Math.sign(a - b);

export type PointsInfo = { base: number; label: string };

// Asosiy ochko (aksiyasiz). O'yin tugamagan bo'lsa null.
export function pointsInfo(p: Pick<Prediction, "a" | "b">, m: Pick<LeagueMatch, "status" | "score1" | "score2">): PointsInfo | null {
  if (m.status !== "tugadi" || m.score1 === null || m.score2 === null) return null;
  if (p.a === m.score1 && p.b === m.score2) return { base: 5, label: "Aniq hisob" };
  if (outcome(p.a, p.b) === outcome(m.score1, m.score2)) {
    return p.a - p.b === m.score1 - m.score2 ? { base: 3, label: "Natija va to'plar farqi" } : { base: 2, label: "To'g'ri natija" };
  }
  if (p.a === m.score1 || p.b === m.score2) return { base: 1, label: "Bir jamoa to'plari" };
  return { base: 0, label: "Topilmadi" };
}

// O'yin tugagan bo'lsa ochko (aksiya ko'paytirgichi bilan), tugamagan bo'lsa null
export function pointsFor(p: Pick<Prediction, "a" | "b">, m: Pick<LeagueMatch, "status" | "score1" | "score2">, mult = 1): number | null {
  const info = pointsInfo(p, m);
  return info === null ? null : Math.round(info.base * mult * 10) / 10;
}

export function findMatch(bundles: LeagueBundle[], matchId: string): { match: LeagueMatch; league: string } | null {
  for (const b of bundles) {
    const match = b.matches.find((m) => m.id === matchId);
    if (match) return { match, league: b.def.key };
  }
  return null;
}

export function parseScore(v: FormDataEntryValue | null): number | null {
  const s = String(v ?? "").trim();
  if (!/^\d{1,2}$/.test(s)) return null;
  const n = Number(s);
  return n >= 0 && n <= MAX_GOALS ? n : null;
}

export async function getUserPredictions(userId: string): Promise<Record<string, Prediction>> {
  const h = await kvHgetall(userKey(userId)).catch(() => ({} as Record<string, string>));
  const out: Record<string, Prediction> = {};
  for (const [id, raw] of Object.entries(h)) {
    try {
      const p = JSON.parse(raw) as Prediction;
      if (Number.isInteger(p.a) && Number.isInteger(p.b)) out[id] = p;
    } catch {
      /* buzilgan yozuv */
    }
  }
  return out;
}

export async function savePrediction(userId: string, matchId: string, league: string, a: number, b: number): Promise<void> {
  await kvHset(userKey(userId), matchId, JSON.stringify({ l: league, a, b, t: Date.now() } satisfies Prediction));
  await kvSadd(USERS_SET, [userId]);
}

export type MyPredictionRow = { matchId: string; match: LeagueMatch | null; pred: Prediction; points: number | null; mult: number; label: string | null };

export function myRows(preds: Record<string, Prediction>, bundles: LeagueBundle[], promos: Promo[] = []): MyPredictionRow[] {
  const rows = Object.entries(preds).map(([matchId, pred]) => {
    const found = findMatch(bundles, matchId);
    const mult = found ? multiplierFor(promos, found.match.date, found.league) : 1;
    return { matchId, match: found?.match ?? null, pred, points: found ? pointsFor(pred, found.match, mult) : null, mult, label: found ? pointsInfo(pred, found.match)?.label ?? null : null };
  });
  return rows.sort((x, y) => (y.match ? kickoffMs(y.match) : y.pred.t) - (x.match ? kickoffMs(x.match) : x.pred.t));
}

export type Totals = { points: number; exact: number; correct: number; settled: number; total: number };

// Hisoblash oynasi: butun vaqt, oy (monthPrefix), davr (from/to) yoki aksiya (promo: shu aksiya davri va musobaqasi)
export type Window = { monthPrefix?: string; from?: string; to?: string; promo?: Promo };

export function totalsFor(preds: Record<string, Prediction>, bundles: LeagueBundle[], win: Window = {}, promos: Promo[] = []): Totals {
  const t: Totals = { points: 0, exact: 0, correct: 0, settled: 0, total: 0 };
  for (const [matchId, pred] of Object.entries(preds)) {
    const found = findMatch(bundles, matchId);
    const date = found?.match.date ?? "";
    if (win.monthPrefix && !date.startsWith(win.monthPrefix)) continue;
    if (win.from && date < win.from) continue;
    if (win.to && date > win.to) continue;
    if (win.promo && !(found && covers(win.promo, date, found.league))) continue;
    t.total++;
    if (!found) continue;
    const info = pointsInfo(pred, found.match);
    if (info === null) continue;
    t.settled++;
    t.points += info.base * multiplierFor(promos, date, found.league);
    if (info.base === 5) t.exact++;
    if (info.base >= 2) t.correct++;
  }
  t.points = Math.round(t.points * 10) / 10;
  return t;
}

export type LeaderRow = Totals & { userId: string; nickname: string; avatar: string };

export async function getLeaderboard(
  bundles: LeagueBundle[],
  opts: Window & { limit?: number; promos?: Promo[]; onlyUsers?: string[] } = {}
): Promise<LeaderRow[]> {
  const ids = opts.onlyUsers ?? (await kvSmembers(USERS_SET).catch(() => [] as string[])).slice(0, 500);
  const win: Window = { monthPrefix: opts.monthPrefix, from: opts.from, to: opts.to, promo: opts.promo };
  const all = await Promise.all(ids.map(async (userId) => ({ userId, totals: totalsFor(await getUserPredictions(userId), bundles, win, opts.promos ?? []) })));
  const ranked = all
    .filter((x) => x.totals.settled > 0)
    .sort((a, b) => b.totals.points - a.totals.points || b.totals.exact - a.totals.exact || a.totals.total - b.totals.total)
    .slice(0, opts.limit ?? 50);
  const users = await Promise.all(ranked.map((r) => getUserById(r.userId)));
  return ranked.map((r, i) => ({
    ...r.totals,
    userId: r.userId,
    nickname: users[i]?.nickname ?? "Foydalanuvchi",
    avatar: users[i]?.avatar ?? "",
  }));
}
