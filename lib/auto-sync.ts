// Avtomatik yangilash: admin tugmalarini bosmasdan o'yinlar, hisoblar, jadvallar o'zi yangilanib turadi.
//
// Qanday ishlaydi: tashrifchi o'yinlar bor sahifani ochganda, sahifa javobi yuborilgandan KEYIN
// (tashrifchi kutmaydi) `after()` ichida eskirgan ma'lumotlar tekshiriladi va kerak bo'lsa API'dan
// yangilanadi. Har bir manba uchun "qulf" (muddatli hisoblagich) bor, shuning uchun bir vaqtda ko'p
// tashrifchi kelsa ham API bir marta chaqiriladi va limitlar buzilmaydi:
//
//   football-data.org  o'yinlar/hisob     o'yin vaqtida har 3 daqiqada, aks holda har 15 daqiqada (1 so'rov)
//   liga jadvallari                       har liga uchun 6 soatda bir marta
//   bombardirlar                          har liga uchun 12 soatda bir marta
//   TheSportsDB jadvallari (Superliga...) har 6 soatda (liga raqami ma'lum bo'lsa)
//   TheSportsDB        Superliga, Yevropa Ligasi, tennis, boks   har 30 daqiqada
//   API-Sports (MMA)                      har 6 soatda (bepul reja kuniga 100 so'rov beradi)
//   liga logotiplari (Superliga...)       logotipi yo'q bo'lsa, har 3 soatda bir marta qidiriladi
//
// Tashrifchi kam bo'lgan paytlarda kunlik cron (/api/cron/ligalar) ham yangilab turadi.

import { after } from "next/server";
import { kvDel, kvIncrEx, kvMget, kvMode, kvSet } from "./kv";
import { dateTashkent, todayTashkent } from "./format";
import { getGames } from "./games";
import { upsertGames } from "./game-sync";
import { fetchLeagueScorers, fetchLeagueStandings, fetchRecentMatchesAllLeagues } from "./football-data";
import { fetchTheSportsDbTable } from "./thesportsdb";
import { fetchBoxingGamesAny, fetchLeagueGamesAny, fetchMmaGamesAny, fetchTennisGamesAny } from "./game-sources";
import { getLeagueLogos, getTsdbLeagueMeta, saveScorers, saveStandings, upsertMatches, type LeagueMatch } from "./league-store";
import { ensureLeagueLogos } from "./league-logos";
import { FOOTBALL_LEAGUES, type FetchedGame } from "./sports-api";

const LAST_KEY = "auto:last";
export type AutoSyncSource = "fd" | "st" | "sc" | "tt" | "tsdb" | "mma";

async function lock(name: string, ttlSec: number): Promise<boolean> {
  try {
    return (await kvIncrEx(`auto:lock:${name}`, ttlSec)) === 1;
  } catch {
    return false;
  }
}

// Har manba uchun alohida kalit: bir vaqtda ishlagan yangilashlar bir-birining yozuvini buzmaydi.
async function markDone(source: AutoSyncSource) {
  await kvSet(`${LAST_KEY}:${source}`, String(Date.now())).catch(() => {});
}

// Admin sahifasida "oxirgi yangilanish" ko'rsatish uchun.
export async function getAutoSyncStatus(): Promise<Partial<Record<AutoSyncSource, number>>> {
  const sources: AutoSyncSource[] = ["fd", "st", "sc", "tt", "tsdb", "mma"];
  try {
    const vals = await kvMget(sources.map((s) => `${LAST_KEY}:${s}`), { fresh: true });
    const out: Partial<Record<AutoSyncSource, number>> = {};
    sources.forEach((s, i) => {
      const n = Number(vals[i]);
      if (n) out[s] = n;
    });
    return out;
  } catch {
    return {};
  }
}

// Hozir o'yin ketayotgan yoki yaqin (±2.5 soat) bo'lsa, tez-tez yangilash kerak.
async function gameTimeNow(): Promise<boolean> {
  const games = await getGames(todayTashkent()).catch(() => []);
  if (games.some((g) => g.status === "jonli")) return true;
  const now = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tashkent", hour: "2-digit", minute: "2-digit" }).format(new Date());
  const [nh, nm] = now.split(":").map(Number);
  const nowMin = nh * 60 + nm;
  return games.some((g) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(g.time);
    if (!m || g.status === "tugadi") return false;
    return Math.abs(Number(m[1]) * 60 + Number(m[2]) - nowMin) <= 150;
  });
}

export async function syncFootballData(): Promise<boolean> {
  const ttl = (await gameTimeNow()) ? 180 : 900;
  if (!(await lock("fd", ttl))) return false;

  const yesterday = dateTashkent(-1);
  const tomorrow = dateTashkent(1);
  const res = await fetchRecentMatchesAllLeagues(yesterday, tomorrow);
  if (!res.ok) return false;

  const perDate = new Map<string, FetchedGame[]>();
  for (const [key, matches] of Object.entries(res.byLeague)) {
    const def = FOOTBALL_LEAGUES.find((l) => l.key === key);
    if (!def) continue;
    await upsertMatches(key, matches).catch(() => {});
    for (const m of matches as LeagueMatch[]) {
      if (m.date < yesterday || m.date > tomorrow) continue;
      const list = perDate.get(m.date) ?? [];
      list.push({
        team1: m.team1,
        team2: m.team2,
        time: m.time,
        status: m.status,
        score1: m.score1,
        score2: m.score2,
        league: def.label,
        logo1: m.crest1,
        logo2: m.crest2,
      });
      perDate.set(m.date, list);
    }
  }
  for (const [date, games] of perDate) await upsertGames("futbol", games, date);
  await markDone("fd");
  return true;
}

// Limit tugab qolsa, qulf ochiladi - keyingi safar qayta uriniladi. Boshqa xatolarda (masalan tarif bu turnirni
// bermaydi) qulf saqlanadi, shunda har tashrifda behuda so'rov ketmaydi.
async function unlockIfTransient(name: string, reason: string) {
  if (reason === "rate_limited" || reason === "network_error") await kvDel(`auto:lock:${name}`).catch(() => {});
}

// Daqiqasiga 10 ta so'rov limiti uchun har ishga tushishda eng ko'pi bilan 3 ta liga jadvali yangilanadi;
// qolganlari keyingi ishga tushishlarda (har liganing o'z qulfi bor).
export async function syncStandings(): Promise<boolean> {
  let done = 0;
  for (const def of FOOTBALL_LEAGUES.filter((l) => l.footballDataCode)) {
    if (done >= 3) break;
    if (!(await lock(`st:${def.key}`, 6 * 3600))) continue;
    const r = await fetchLeagueStandings(def);
    if (!r.ok) {
      await unlockIfTransient(`st:${def.key}`, r.reason);
      if (r.reason === "rate_limited") break;
      continue;
    }
    await saveStandings(def.key, r.tables, r.emblem).catch(() => {});
    done++;
  }
  if (done) await markDone("st");
  return done > 0;
}

export async function syncScorers(): Promise<boolean> {
  let done = 0;
  for (const def of FOOTBALL_LEAGUES.filter((l) => l.footballDataCode)) {
    if (done >= 2) break;
    if (!(await lock(`sc:${def.key}`, 12 * 3600))) continue;
    const r = await fetchLeagueScorers(def);
    if (!r.ok) {
      await unlockIfTransient(`sc:${def.key}`, r.reason);
      if (r.reason === "rate_limited") break;
      continue;
    }
    await saveScorers(def.key, r.rows).catch(() => {});
    done++;
  }
  if (done) await markDone("sc");
  return done > 0;
}

// O'zbekiston Superligasi va Yevropa Ligasi jadvali: liga raqami kunlik o'yinlar kelganda eslab qolingan bo'ladi.
export async function syncTsdbTables(): Promise<boolean> {
  let done = 0;
  for (const def of FOOTBALL_LEAGUES.filter((l) => l.source === "thesportsdb")) {
    const meta = await getTsdbLeagueMeta(def.key);
    if (!meta) continue;
    if (!(await lock(`tt:${def.key}`, 6 * 3600))) continue;
    const r = await fetchTheSportsDbTable(meta.id, meta.season);
    if (!r.ok) {
      await unlockIfTransient(`tt:${def.key}`, r.reason);
      continue;
    }
    await saveStandings(def.key, [{ title: null, rows: r.rows }]).catch(() => {});
    done++;
  }
  if (done) await markDone("tt");
  return done > 0;
}

// Football-data bermaydigan musobaqalar: O'zbekiston Superligasi, Yevropa Ligasi, tennis, boks (ESPN va TheSportsDB orqali).
export async function syncOpenSports(): Promise<boolean> {
  if (!(await lock("tsdb", 1800))) return false;
  for (const date of [dateTashkent(-1), dateTashkent(0)]) {
    for (const def of FOOTBALL_LEAGUES.filter((l) => l.source === "thesportsdb")) {
      const r = await fetchLeagueGamesAny(def, date);
      if (r.ok) await upsertGames("futbol", r.games, date);
      else if (r.reason === "rate_limited") return false;
    }
    const tennis = await fetchTennisGamesAny(date);
    if (tennis.ok) await upsertGames("tennis", tennis.games, date);
    const boxing = await fetchBoxingGamesAny(date);
    if (boxing.ok) await upsertGames("boks", boxing.games, date);
  }
  await markDone("tsdb");
  return true;
}

// MMA: ESPN (UFC) birinchi, API-Sports (kalit bo'lsa) zaxira. Kam so'rov: har 6 soatda.
export async function syncMma(): Promise<boolean> {
  if (!(await lock("mma", 6 * 3600))) return false;
  for (const date of [dateTashkent(-1), dateTashkent(0)]) {
    const r = await fetchMmaGamesAny(date);
    if (r.ok) await upsertGames("mma", r.games, date);
    else if (r.reason === "rate_limited") return false;
  }
  await markDone("mma");
  return true;
}

let lastRun = 0;

// Logotipi yo'q ligalar (Superliga, Yevropa Ligasi) uchun logotipni topib saqlaydi. Hammasi topilgan bo'lsa, hech narsa qilmaydi.
export async function syncLogos(): Promise<boolean> {
  const have = await getLeagueLogos();
  if (FOOTBALL_LEAGUES.every((l) => have[l.key])) return false;
  if (!(await lock("logos", 3 * 3600))) return false;
  await ensureLeagueLogos();
  return true;
}

export async function runAutoSync(): Promise<void> {
  if (kvMode() === "none") return;
  // Bir serverda 30 soniyadan tez-tez bazani tekshirmaymiz.
  if (Date.now() - lastRun < 30_000) return;
  lastRun = Date.now();
  // Avval o'yinlar (liga raqami shu yerda eslab qolinadi), keyin jadval/bombardirlar.
  await Promise.allSettled([syncFootballData(), syncOpenSports(), syncMma()]);
  await Promise.allSettled([syncStandings(), syncScorers(), syncTsdbTables(), syncLogos()]);
}

// Sahifa ichidan chaqiriladi: javob yuborilgandan keyin yangilashni ishga tushiradi.
export function scheduleAutoSync(): void {
  after(() => runAutoSync().catch(() => {}));
}
