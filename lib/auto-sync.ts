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
//   ESPN/TheSportsDB jadvallari (Superliga, kuboklar, yoshlar...) har 6 soatda
//   ESPN/TheSportsDB   Superliga, kuboklar, terma, yoshlar, olimpiada...  har 30 daqiqada
//   avto-maqolalar (tugagan o'yinlar)    har 15 daqiqada (lib/auto-article.ts)
//   kun natijalari (Telegram, bitta xabar) va tur maqolalari  har 5-10 daqiqada tekshiriladi (lib/daily-digest.ts, lib/round-report.ts)
//   liga logotiplari (Superliga...)       logotipi yo'q bo'lsa, har 3 soatda bir marta qidiriladi
//
// Tashrifchi kam bo'lgan paytlarda kunlik cron (/api/cron/ligalar) ham yangilab turadi.

import { after } from "next/server";
import { kvDel, kvLock, kvMget, kvMode, kvSet } from "./kv";
import { dateTashkent, todayTashkent } from "./format";
import { getGames, purgeNonFootballGames } from "./games";
import { upsertGames } from "./game-sync";
import { fetchLeagueScorers, fetchLeagueStandings, fetchRecentMatchesAllLeagues } from "./football-data";
import { fetchTheSportsDbTable } from "./thesportsdb";
import { backfillOpenLeague, syncOpenLeaguesForDate } from "./game-sources";
import { runLineups } from "./auto-lineups";
import { fetchEspnStandings } from "./espn";
import { getLeagueLogos, getTsdbLeagueMeta, saveScorers, saveStandings, upsertMatches, type LeagueMatch } from "./league-store";
import { runMatchArticles } from "./auto-article";
import { runDailyDigest } from "./daily-digest";
import { runMatchPreviews } from "./match-preview";
import { runRoundReports } from "./round-report";
import { ensureLeagueLogos } from "./league-logos";
import { sendMorningPost } from "./morning-post";
import { telegramConfigured } from "./telegram";
import { FOOTBALL_LEAGUES, type FetchedGame } from "./sports-api";

const LAST_KEY = "auto:last";
export type AutoSyncSource = "fd" | "st" | "sc" | "tt" | "tsdb";

// Bazaga so'rovni tejash: qulf band ekani bilinsa, shu server (instance) xotirasida eslab qolinadi va
// keyingi tekshiruvlar bazaga bormaydi. Avval har tashrifda ~100 ta buyruq ketardi.
const localSkip = new Map<string, number>();

function skippedLocally(name: string): boolean {
  return (localSkip.get(name) ?? 0) > Date.now();
}

async function lock(name: string, ttlSec: number): Promise<boolean> {
  if (skippedLocally(name)) return false;
  try {
    const got = await kvLock(`auto:lock:${name}`, ttlSec);
    // Olingan bo'lsa - muddat tugaguncha qayta urinmaymiz; band bo'lsa - qolgan muddat noma'lum, shuning uchun yarmigacha (eng ko'pi 10 daqiqa).
    localSkip.set(name, Date.now() + (got ? ttlSec * 1000 : Math.min(ttlSec * 500, 600_000)));
    return got;
  } catch {
    localSkip.set(name, Date.now() + 60_000); // baza xato bersa (limit va h.k.) - 1 daqiqa so'rov yubormaymiz
    return false;
  }
}

// Har manba uchun alohida kalit: bir vaqtda ishlagan yangilashlar bir-birining yozuvini buzmaydi.
async function markDone(source: AutoSyncSource) {
  await kvSet(`${LAST_KEY}:${source}`, String(Date.now())).catch(() => {});
}

// Admin sahifasida "oxirgi yangilanish" ko'rsatish uchun.
export async function getAutoSyncStatus(): Promise<Partial<Record<AutoSyncSource, number>>> {
  const sources: AutoSyncSource[] = ["fd", "st", "sc", "tt", "tsdb"];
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
  if (skippedLocally("fd")) return false;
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
  if (reason === "rate_limited" || reason === "network_error") {
    localSkip.delete(name);
    await kvDel(`auto:lock:${name}`).catch(() => {});
  }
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

// football-data bermaydigan musobaqalar jadvali (Superliga, kuboklar, jahon/Osiyo turnirlari...): avval ESPN, keyin TheSportsDB.
export async function syncTsdbTables(): Promise<boolean> {
  let done = 0;
  for (const def of FOOTBALL_LEAGUES.filter((l) => l.source !== "football-data")) {
    if (done >= 4) break; // qolganlari keyingi ishga tushishlarda
    if (!(await lock(`tt:${def.key}`, 6 * 3600))) continue;
    let saved = false;
    if (def.espnSlug) {
      const e = await fetchEspnStandings(def.espnSlug);
      if (e.ok) {
        await saveStandings(def.key, e.tables).catch(() => {});
        saved = true;
      }
    }
    if (!saved) {
      const meta = await getTsdbLeagueMeta(def.key);
      if (meta) {
        const r = await fetchTheSportsDbTable(meta.id, meta.season);
        if (r.ok) {
          await saveStandings(def.key, [{ title: null, rows: r.rows }]).catch(() => {});
          saved = true;
        } else {
          await unlockIfTransient(`tt:${def.key}`, r.reason);
        }
      }
    }
    if (saved) done++;
  }
  if (done) await markDone("tt");
  return done > 0;
}

// football-data bermaydigan musobaqalar o'yinlari (ESPN, zaxirada TheSportsDB): kecha va bugun.
export async function syncOpenSports(): Promise<boolean> {
  if (!(await lock("tsdb", 1800))) return false;
  for (const date of [dateTashkent(0), dateTashkent(-1), dateTashkent(1)]) {
    const { rateLimited } = await syncOpenLeaguesForDate(date);
    if (rateLimited) return false;
  }
  await markDone("tsdb");
  return true;
}

// Tugagan o'yinlar uchun avtomatik maqola (muqova rasmi bilan). Kamida 15 daqiqada bir marta, bir ishga tushishda 2 tagacha.
export async function syncMatchArticles(): Promise<boolean> {
  if (!(await lock("matcharticles", 4 * 60))) return false;
  const r = await runMatchArticles({ maxNew: 3 });
  return r.created.length > 0 || r.posted > 0;
}

// Kun natijalari (Telegram): kunning muhim o'yinlari tugagach, BITTA rasm-xabar. 5 daqiqada bir tekshiriladi, kunga bir marta yuboriladi.
export async function syncDailyDigest(): Promise<boolean> {
  if (!(await lock("digest", 5 * 60))) return false;
  return (await runDailyDigest()).posted > 0;
}

// Eng kuchli o'yinlar oldidan tahlil maqolalari. 20 daqiqada bir tekshiriladi.
export async function syncMatchPreviews(): Promise<boolean> {
  if (!(await lock("previews", 20 * 60))) return false;
  return (await runMatchPreviews({ maxNew: 1 })).created.length > 0;
}

// Tur yakunlanganda alohida maqola. 10 daqiqada bir tekshiriladi.
export async function syncRoundReports(): Promise<boolean> {
  if (!(await lock("rounds", 10 * 60))) return false;
  return (await runRoundReports({ maxNew: 2 })).created.length > 0;
}

// O'yin boshlanishidan oldin asosiy tarkiblar (Telegram). 3 daqiqada bir marta.
export async function syncLineups(): Promise<boolean> {
  if (!(await lock("lineups", 3 * 60))) return false;
  return (await runLineups({ maxNew: 4 })).posted > 0;
}

// ESPN musobaqalari tarixini to'ldirish: navbat bilan har safar bitta musobaqa (-10..+10 kun), har biri 12 soatda bir marta.
// Natijada "Natijalar" va "Keyingi o'yinlar" ro'yxatlari ham to'lib boradi.
export async function syncBackfill(): Promise<boolean> {
  for (const def of FOOTBALL_LEAGUES.filter((l) => l.source !== "football-data")) {
    if (!(await lock(`bf:${def.key}`, 12 * 3600))) continue;
    await backfillOpenLeague(def);
    return true; // bir ishga tushishda bitta musobaqa
  }
  return false;
}

// Eski sport turlari (tennis, MMA, boks) o'yinlarini bazadan tozalash: kuniga bir marta.
export async function syncPurgeOldSports(): Promise<boolean> {
  if (!(await lock("purgesports", 24 * 3600))) return false;
  return (await purgeNonFootballGames()) > 0;
}

// Cron ishlamay qolsa ham ertalabki xabar ketishi uchun zaxira: Toshkent 08:00-13:00.
export async function syncMorningPost(): Promise<boolean> {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tashkent", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  if (hour < 8 || hour >= 13 || !telegramConfigured()) return false;
  if (!(await lock("morning", 10 * 60))) return false;
  return (await sendMorningPost()).sent > 0;
}

let lastRun = 0;

// Logotipi yo'q ligalar (Superliga, Yevropa Ligasi) uchun logotipni topib saqlaydi. Hammasi topilgan bo'lsa, hech narsa qilmaydi.
export async function syncLogos(): Promise<boolean> {
  if (skippedLocally("logos")) return false;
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
  // AVVAL Telegram (bazadagi tayyor ma'lumot bilan): ma'lumot yangilash uzoq davom etib, funksiya to'xtatilsa ham xabar ketadi.
  await Promise.allSettled([syncMorningPost()]);
  await Promise.allSettled([syncLineups(), syncDailyDigest()]);
  // Keyin o'yinlar (liga raqami shu yerda eslab qolinadi), keyin jadval/bombardirlar.
  await Promise.allSettled([syncFootballData(), syncOpenSports()]);
  await Promise.allSettled([syncStandings(), syncScorers(), syncTsdbTables(), syncLogos()]);
  // O'yinlar yangilangandan keyin: tugaganlar uchun maqola
  await Promise.allSettled([syncMatchArticles(), syncRoundReports(), syncMatchPreviews(), syncBackfill(), syncPurgeOldSports()]);
}

// Sahifa ichidan chaqiriladi: javob yuborilgandan keyin yangilashni ishga tushiradi.
export function scheduleAutoSync(): void {
  after(() => runAutoSync().catch(() => {}));
}
