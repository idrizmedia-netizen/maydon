// Bashorat o'yini: foydalanuvchilar yaqin o'yinlarning hisobini bashorat qiladi.
// Ochko: aniq hisob - 3, to'g'ri natija (g'alaba/durang) - 1, noto'g'ri - 0.
// Bashorat faqat o'yin boshlanishidan OLDIN qabul qilinadi va shu vaqtgacha o'zgartirilishi mumkin.
//
// Saqlash:
//   pred:u:<userId>   hash: o'yin id -> JSON {l: liga, a: 1-jamoa hisobi, b: 2-jamoa hisobi, t: vaqt}
//   pred:users        set: bashorat qilgan foydalanuvchilar
// Ochkolar saqlanmaydi, har safar o'yin natijalaridan hisoblanadi (natija tuzatilsa, ochko ham o'z-o'zidan tuzaladi).

import { kvHgetall, kvHset, kvSadd, kvSmembers } from "./kv";
import { getUserById } from "./users";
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

// O'yin tugagan bo'lsa ochko (0, 1 yoki 3), tugamagan bo'lsa null
export function pointsFor(p: Pick<Prediction, "a" | "b">, m: Pick<LeagueMatch, "status" | "score1" | "score2">): number | null {
  if (m.status !== "tugadi" || m.score1 === null || m.score2 === null) return null;
  if (p.a === m.score1 && p.b === m.score2) return 3;
  return outcome(p.a, p.b) === outcome(m.score1, m.score2) ? 1 : 0;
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

export type MyPredictionRow = { matchId: string; match: LeagueMatch | null; pred: Prediction; points: number | null };

export function myRows(preds: Record<string, Prediction>, bundles: LeagueBundle[]): MyPredictionRow[] {
  const rows = Object.entries(preds).map(([matchId, pred]) => {
    const found = findMatch(bundles, matchId);
    return { matchId, match: found?.match ?? null, pred, points: found ? pointsFor(pred, found.match) : null };
  });
  return rows.sort((x, y) => (y.match ? kickoffMs(y.match) : y.pred.t) - (x.match ? kickoffMs(x.match) : x.pred.t));
}

export type Totals = { points: number; exact: number; correct: number; settled: number; total: number };

export function totalsFor(preds: Record<string, Prediction>, bundles: LeagueBundle[], monthPrefix?: string): Totals {
  const t: Totals = { points: 0, exact: 0, correct: 0, settled: 0, total: 0 };
  for (const [matchId, pred] of Object.entries(preds)) {
    const found = findMatch(bundles, matchId);
    if (monthPrefix && !(found?.match.date ?? "").startsWith(monthPrefix)) continue;
    t.total++;
    if (!found) continue;
    const pts = pointsFor(pred, found.match);
    if (pts === null) continue;
    t.settled++;
    t.points += pts;
    if (pts === 3) t.exact++;
    if (pts >= 1) t.correct++;
  }
  return t;
}

export type LeaderRow = Totals & { userId: string; nickname: string; avatar: string };

export async function getLeaderboard(
  bundles: LeagueBundle[],
  opts: { monthPrefix?: string; limit?: number } = {}
): Promise<LeaderRow[]> {
  const ids = (await kvSmembers(USERS_SET).catch(() => [] as string[])).slice(0, 500);
  const all = await Promise.all(
    ids.map(async (userId) => ({ userId, totals: totalsFor(await getUserPredictions(userId), bundles, opts.monthPrefix) }))
  );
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
