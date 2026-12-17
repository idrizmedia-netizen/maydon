// Avtomatik o'yin maqolalari: futbol o'yini tugagach, ESPN ma'lumotidan (hisob, gol urganlar, daqiqalar) yangilik yaratib,
// muqova rasmi (lib/match-image.tsx) bilan saytga chiqaradi va (sozlangan bo'lsa) Telegram kanalga yuboradi.
//
// Qachon ishlaydi: tashrifchi sahifa ochganda (lib/auto-sync.ts, har 15 daqiqada) va kunlik cron'larda; admin paneldan qo'lda ham.
// Cheklovlar (kanal va sayt maqolalarga to'lib ketmasligi uchun):
//   - bir o'yin uchun BIR maqola (qulf kaliti 30 kun saqlanadi);
//   - bir ishga tushishda ko'pi bilan `maxNew` ta, kuniga ko'pi bilan AUTO_ARTICLES_MAX_DAY (standart 12) ta;
//   - eng muhim musobaqalar (lib/sports-api.ts tartibi) birinchi navbatda;
//   - faqat so'nggi 40 soatda tugagan o'yinlar.
// Sozlash: admin paneldagi yoqish/o'chirish tugmasi yoki Vercel'da AUTO_ARTICLES=off; Telegram uchun AUTO_ARTICLES_TELEGRAM=off.

import { revalidatePath, revalidateTag } from "next/cache";
import { saveArticle } from "./articles";
import { fetchEspnEvents } from "./espn";
import { dateTashkent, todayTashkent } from "./format";
import { getGames } from "./games";
import { kvDel, kvGet, kvIncrEx, kvMode, kvSet } from "./kv";
import { getLeagueLogos } from "./league-store";
import { prepareMatchImage, renderMatchPng } from "./match-image";
import { buildMatchArticle, reportsFromEvents, type MatchReport } from "./match-report";
import { FOOTBALL_LEAGUES } from "./sports-api";
import { postArticleToTelegram, telegramConfigured } from "./telegram";

const ENABLED_KEY = "cfg:autoarticles";
const LAST_KEY = "auto:art:last";

export async function isAutoArticlesOn(): Promise<boolean> {
  if (process.env.AUTO_ARTICLES?.toLowerCase() === "off") return false;
  const v = await kvGet(ENABLED_KEY, { fresh: true }).catch(() => null);
  return v !== "off";
}

export async function setAutoArticles(on: boolean): Promise<void> {
  await kvSet(ENABLED_KEY, on ? "on" : "off");
}

export type ArticleRunResult = {
  ok: boolean;
  created: { title: string; slug: string; telegram: boolean }[];
  checkedLeagues: number;
  candidates: number;
  skipped?: string;
  errors: string[];
};

export type LastRun = { at: number; created: number; skipped?: string; errors: number };
export async function getLastArticleRun(): Promise<LastRun | null> {
  const raw = await kvGet(LAST_KEY, { fresh: true }).catch(() => null);
  try {
    return raw ? (JSON.parse(raw) as LastRun) : null;
  } catch {
    return null;
  }
}

const dayKey = (date: string) => `auto:art:n:${date}`;

// Rasmni bazaga saqlaydi (maqola rasmlari bilan bir xil usul) va manzilini qaytaradi.
async function storeImage(png: ArrayBuffer): Promise<string> {
  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  await kvSet(`img:${id}`, JSON.stringify({ type: "png", data: Buffer.from(png).toString("base64") }));
  return `/api/img/${id}`;
}

async function publish(r: MatchReport, leagueLogos: Record<string, string>): Promise<{ slug: string; title: string; telegram: boolean }> {
  const draft = buildMatchArticle(r);
  const png = await renderMatchPng(await prepareMatchImage(r, leagueLogos[r.def.key] ?? null));
  const image = await storeImage(png);
  const slug = await saveArticle({
    title: draft.title,
    date: todayTashkent(),
    category: r.def.category,
    kind: "yangilik",
    excerpt: draft.excerpt,
    author: "Maydon",
    image,
    featured: false,
    draft: false,
    tags: draft.tags,
    content: draft.content,
    media: "none",
  });

  let telegram = false;
  if (process.env.AUTO_ARTICLES_TELEGRAM?.toLowerCase() !== "off" && telegramConfigured()) {
    const t = await postArticleToTelegram({ slug, title: draft.title, excerpt: draft.excerpt, image, category: r.def.category, tags: draft.tags }).catch(() => null);
    telegram = Boolean(t && t.ok);
  }
  return { slug, title: draft.title, telegram };
}

export async function runMatchArticles(opts: { maxNew?: number; force?: boolean } = {}): Promise<ArticleRunResult> {
  const result: ArticleRunResult = { ok: true, created: [], checkedLeagues: 0, candidates: 0, errors: [] };
  const finish = async (r: ArticleRunResult) => {
    await kvSet(LAST_KEY, JSON.stringify({ at: Date.now(), created: r.created.length, skipped: r.skipped, errors: r.errors.length } satisfies LastRun)).catch(() => {});
    return r;
  };
  if (kvMode() === "none") return finish({ ...result, ok: false, skipped: "baza ulanmagan" });
  if (!opts.force && !(await isAutoArticlesOn())) return finish({ ...result, skipped: "avto-maqolalar o'chirilgan" });

  const today = dateTashkent(0);
  const cap = Number(process.env.AUTO_ARTICLES_MAX_DAY) || 12;
  const doneToday = Number(await kvGet(dayKey(today), { fresh: true }).catch(() => "0")) || 0;
  const limit = Math.min(opts.maxNew ?? 3, cap - doneToday);
  if (limit <= 0) return finish({ ...result, skipped: `kunlik limit (${cap}) to'ldi` });

  // Qaysi ligalarni tekshiramiz: bazada tugagan o'yini bor ligalar (qo'lda ishga tushirilganda - hammasi).
  let defs = FOOTBALL_LEAGUES.filter((l) => l.espnSlug);
  if (!opts.force) {
    const games = (await Promise.all([dateTashkent(-1), today].map((d) => getGames(d).catch(() => [])))).flat();
    const labels = new Set(games.filter((g) => g.status === "tugadi").map((g) => g.league));
    defs = defs.filter((l) => labels.has(l.label));
  }
  if (defs.length === 0) return finish({ ...result, skipped: "tugagan o'yin yo'q" });
  result.checkedLeagues = defs.length;

  const reports: MatchReport[] = [];
  for (let i = 0; i < defs.length; i += 5) {
    const batch = defs.slice(i, i + 5);
    const days = await Promise.all(batch.map((d) => fetchEspnEvents(d.espnSlug!, today).catch(() => null)));
    batch.forEach((def, j) => {
      const day = days[j];
      if (day && day.ok) reports.push(...reportsFromEvents(def, day.day.events));
    });
  }
  // Ahamiyat tartibi (ligalar ro'yxati tartibi), keyin eng yangi o'yin birinchi.
  const rank = (r: MatchReport) => FOOTBALL_LEAGUES.findIndex((l) => l.key === r.def.key);
  reports.sort((a, b) => rank(a) - rank(b) || b.kickoffMs - a.kickoffMs);
  result.candidates = reports.length;

  const leagueLogos = await getLeagueLogos().catch(() => ({} as Record<string, string>));
  for (const r of reports) {
    if (result.created.length >= limit) break;
    // Gol urganlar hali ESPN'da yangilanmagan bo'lsa (hisob bor, gollar ro'yxati to'liq emas), biroz kutamiz.
    const ageH = (Date.now() - r.kickoffMs) / 3_600_000;
    if (r.goals.length < r.homeScore + r.awayScore && ageH < 4) continue;

    const claimKey = `auto:art:done:${r.key}`;
    if ((await kvIncrEx(claimKey, 30 * 86400).catch(() => 2)) !== 1) continue; // allaqachon yaratilgan yoki boshqa jarayon olgan
    try {
      const made = await publish(r, leagueLogos);
      result.created.push(made);
      await kvIncrEx(dayKey(today), 36 * 3600).catch(() => 0);
    } catch (e) {
      result.errors.push(`${r.home} - ${r.away}: ${e instanceof Error ? e.message : "xato"}`.slice(0, 160));
      // 3 martagacha qayta uriniladi, keyin tashlab ketiladi.
      const tries = await kvIncrEx(`auto:art:try:${r.key}`, 12 * 3600).catch(() => 9);
      if (tries < 3) await kvDel(claimKey).catch(() => {});
    }
  }

  if (result.created.length > 0) {
    try {
      revalidateTag("kv");
      revalidatePath("/", "layout");
    } catch {
      /* sahifa keshi 2 daqiqada o'zi yangilanadi */
    }
  }
  result.ok = result.errors.length === 0;
  return finish(result);
}
