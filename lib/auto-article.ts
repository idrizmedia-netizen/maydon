// O'yin tugagach avtomatik saytga maqola (muqova rasmi bilan) yoziladi. Maqola yozishdan oldin jamoalar reytingi, jadvaldagi o'rni,
// formasi va oldingi uchrashuv tekshiriladi (lib/team-rating.ts), shuning uchun matn uzun va tahliliy bo'ladi.
// Telegram'ga har o'yin uchun alohida xabar YUBORILMAYDI: kun natijalari bitta rasm-xabar qilib yuboriladi (lib/daily-digest.ts).
// Eski usulni (har o'yinga alohida natija xabari) qaytarish uchun: AUTO_RESULTS_EACH=on.
//
// Maqola Telegram'ga yuborilmaydi: kanalga natija xabari boradi, maqolalar esa (qo'lda yozilganlar) boshqa mavzularda.
// Natija xabarining tugmasi shu o'yin maqolasiga olib boradi.
//
// Qachon ishlaydi: tashqi chaqiruv (/api/cron/tezkor, har 5 daqiqada), tashrifchi sahifa ochganda (lib/auto-sync.ts) va kunlik cron'larda.
// Cheklovlar (kanal va sayt to'lib ketmasligi uchun):
//   - bir o'yin uchun bir maqola va bir Telegram xabari (qulf kaliti 30 kun saqlanadi);
//   - bir ishga tushishda ko'pi bilan `maxNew` ta o'yin;
//   - kuniga: maqola AUTO_ARTICLES_MAX_DAY (standart 12), Telegram natijalari AUTO_RESULTS_MAX_DAY (standart 25);
//   - eng muhim musobaqalar (lib/sports-api.ts tartibi) birinchi navbatda;
//   - maqola uchun so'nggi 40 soatda tugagan o'yinlar, Telegram natijasi uchun faqat so'nggi 6 soatda tugaganlar.
// Sozlash: admin paneldagi tugmalar yoki Vercel'da AUTO_ARTICLES=off, AUTO_RESULTS_TELEGRAM=off.

import { revalidatePath, revalidateTag } from "next/cache";
import { saveArticle } from "./articles";
import { isOn, setFlag } from "./auto-config";
import { fetchEspnEvents } from "./espn";
import { dateTashkent, todayTashkent } from "./format";
import { getGames } from "./games";
import { kvDel, kvGet, kvIncrEx, kvMode, kvSet } from "./kv";
import { getLeagueLogos } from "./league-store";
import { claimSend, markSent, releaseSend } from "./claim";
import { sendPhotoUpload, channelLink } from "./telegram-games";
import { prepareMatchImage, renderMatchPng } from "./match-image";
import { getTimeline, timelineCaption, timelineMarkdown } from "./match-timeline";
import { buildMatchArticle, reportsFromEvents, resultCaption, type MatchReport } from "./match-report";
import { buildMatchContext, matchImportance, rateTeam } from "./team-rating";
import { articleTelegramEnabled, minImportance, takeTelegramSlot } from "./telegram-quota";
import { siteConfig } from "./config";
import { FOOTBALL_LEAGUES } from "./sports-api";
import { cleanChannelId, postArticleToTelegram, telegramConfigured } from "./telegram";

const LAST_KEY = "auto:art:last";

export const isAutoArticlesOn = () => isOn("articles");
export const setAutoArticles = (on: boolean) => setFlag("articles", on);

export type ArticleRunResult = {
  ok: boolean;
  created: { title: string; slug: string; telegram: boolean }[]; // saytga chiqqan maqolalar
  posted: number; // Telegram'ga yuborilgan natija xabarlari
  checkedLeagues: number;
  candidates: number;
  skipped?: string;
  errors: string[];
};

export type LastRun = { at: number; created: number; posted?: number; skipped?: string; errors: number };
export async function getLastArticleRun(): Promise<LastRun | null> {
  const raw = await kvGet(LAST_KEY, { fresh: true }).catch(() => null);
  try {
    return raw ? (JSON.parse(raw) as LastRun) : null;
  } catch {
    return null;
  }
}

const artDayKey = (date: string) => `auto:art:n:${date}`;
const resDayKey = (date: string) => `auto:res:n:${date}`;
const RESULT_MAX_AGE_H = 6;

// Rasmni bazaga saqlaydi (maqola rasmlari bilan bir xil usul) va manzilini qaytaradi.
export async function storeImage(png: ArrayBuffer): Promise<string> {
  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  await kvSet(`img:${id}`, JSON.stringify({ type: "png", data: Buffer.from(png).toString("base64") }));
  return `/api/img/${id}`;
}

async function publishArticle(r: MatchReport, png: ArrayBuffer, importance = 0): Promise<{ slug: string; title: string; telegram: boolean }> {
  // Maqoladan oldin jamoalar reytingi va kontekstni yig'amiz; xato bo'lsa, oddiy (qisqaroq) maqola yoziladi.
  const ctx = await buildMatchContext(r.def, r.home, r.away, r.date).catch(() => undefined);
  const draft = buildMatchArticle(r, ctx);
  const timeline = timelineMarkdown(await getTimeline(r));
  if (timeline) draft.content += `\n\n${timeline}`;
  const image = await storeImage(png);
  const slug = await saveArticle({
    title: draft.title,
    date: todayTashkent(),
    category: r.def.category,
    kind: "yangilik",
    excerpt: draft.excerpt,
    author: "Maydon News",
    image,
    featured: false,
    draft: false,
    tags: draft.tags,
    content: draft.content,
    media: "none",
  });

  // Eng qiziqarli o'yinlar maqolasi (ahamiyati yuqori, kunlik chegaradan oshmagan) Telegram kanalga ham yuboriladi.
  // O'chirish: AUTO_ARTICLES_TELEGRAM=off. Qolgan o'yinlar natijasi kun natijalari xabarida (lib/daily-digest.ts) chiqadi.
  let telegram = false;
  if (articleTelegramEnabled() && telegramConfigured() && importance >= minImportance() && (await takeTelegramSlot("natija"))) {
    const t = await postArticleToTelegram({ slug, title: draft.title, excerpt: draft.excerpt, image, category: r.def.category, tags: draft.tags }).catch(() => null);
    telegram = Boolean(t && t.ok);
  }
  return { slug, title: draft.title, telegram };
}

// Natija xabari: o'yin kartochkasi rasmi + sarlavha + gollar + havola, tugmalar bilan.
async function postResult(r: MatchReport, png: ArrayBuffer, url: string): Promise<void> {
  const link = channelLink();
  const buttons = [{ text: "Batafsil →", url }, ...(link ? [{ text: "Kanalga obuna", url: link }] : [])];
  const res = await sendPhotoUpload(cleanChannelId(process.env.TELEGRAM_CHANNEL_ID), png, timelineCaption(resultCaption(r, url), await getTimeline(r)), { inline_keyboard: [buttons] });
  if (!res.ok) throw new Error(`Telegram: ${res.description ?? "xato"}`);
}

export async function runMatchArticles(opts: { maxNew?: number; force?: boolean } = {}): Promise<ArticleRunResult> {
  const result: ArticleRunResult = { ok: true, created: [], posted: 0, checkedLeagues: 0, candidates: 0, errors: [] };
  const finish = async (r: ArticleRunResult) => {
    await kvSet(LAST_KEY, JSON.stringify({ at: Date.now(), created: r.created.length, posted: r.posted, skipped: r.skipped, errors: r.errors.length } satisfies LastRun)).catch(() => {});
    return r;
  };
  if (kvMode() === "none") return finish({ ...result, ok: false, skipped: "baza ulanmagan" });

  // Qo'lda ishga tushirilganda (force) maqola yoqilmagan bo'lsa ham yaratiladi; Telegram esa faqat yoqilgan bo'lsa yuboriladi.
  const articlesOn = opts.force || (await isOn("articles"));
  // Har o'yinga alohida Telegram natijasi faqat AUTO_RESULTS_EACH=on bo'lsa; aks holda kun natijalari bitta xabar bo'lib ketadi.
  const resultsOn = process.env.AUTO_RESULTS_EACH?.toLowerCase() === "on" && (await isOn("results")) && telegramConfigured();
  if (!articlesOn && !resultsOn) return finish({ ...result, skipped: "avto-maqolalar va Telegram natijalari o'chirilgan" });

  const today = dateTashkent(0);
  const artCap = Number(process.env.AUTO_ARTICLES_MAX_DAY) || 12;
  const resCap = Number(process.env.AUTO_RESULTS_MAX_DAY) || 25;
  const artDone = Number(await kvGet(artDayKey(today), { fresh: true }).catch(() => "0")) || 0;
  const resDone = Number(await kvGet(resDayKey(today), { fresh: true }).catch(() => "0")) || 0;
  const artLeft = articlesOn && (opts.force || artDone < artCap);
  const resLeft = resultsOn && resDone < resCap;
  if (!artLeft && !resLeft) return finish({ ...result, skipped: "kunlik limit to'ldi" });
  const limit = opts.maxNew ?? 3;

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
  // Ahamiyat tartibi: musobaqa darajasi va jamoalar reytingi (yuqori reytingli jamoalar o'yini birinchi), keyin eng yangi o'yin.
  const importance = new Map<string, number>();
  for (const r of reports) {
    const [rh, ra] = await Promise.all([rateTeam(r.home, r.def), rateTeam(r.away, r.def)]);
    importance.set(r.key, matchImportance(r.def, rh, ra));
  }
  reports.sort((a, b) => (importance.get(b.key) ?? 0) - (importance.get(a.key) ?? 0) || b.kickoffMs - a.kickoffMs);
  result.candidates = reports.length;

  const leagueLogos = await getLeagueLogos().catch(() => ({} as Record<string, string>));
  let processed = 0;
  for (const r of reports) {
    if (processed >= limit) break;
    // Gol urganlar hali ESPN'da yangilanmagan bo'lsa (hisob bor, gollar ro'yxati to'liq emas), biroz kutamiz.
    const ageH = (Date.now() - r.kickoffMs) / 3_600_000;
    if (r.goals.length < r.homeScore + r.awayScore && ageH < 4) continue;

    // Nima qilish kerak: maqola, Telegram natijasi yoki ikkalasi (har biri o'z qulfi bilan, bir marta)
    const wantArticle = artLeft && (await kvGet(`auto:art:done:${r.key}`, { fresh: true }).catch(() => null)) === null;
    const wantResult = resLeft && ageH <= RESULT_MAX_AGE_H && (await kvGet(`auto:res:done:${r.key}`, { fresh: true }).catch(() => null)) === null;
    if (!wantArticle && !wantResult) continue;
    processed++;

    let png: ArrayBuffer | null = null;
    let articleSlug: string | null = null;
    try {
      png = await renderMatchPng(await prepareMatchImage(r, leagueLogos[r.def.key] ?? null));

      if (wantArticle && (await kvIncrEx(`auto:art:done:${r.key}`, 30 * 86400).catch(() => 2)) === 1) {
        try {
          const made = await publishArticle(r, png, importance.get(r.key) ?? 0);
          result.created.push(made);
          articleSlug = made.slug;
          await kvIncrEx(artDayKey(today), 36 * 3600).catch(() => 0);
        } catch (e) {
          // 3 martagacha qayta uriniladi, keyin tashlab ketiladi.
          const tries = await kvIncrEx(`auto:art:try:${r.key}`, 12 * 3600).catch(() => 9);
          if (tries < 3) await kvDel(`auto:art:done:${r.key}`).catch(() => {});
          throw e;
        }
      }

      if (wantResult && (await claimSend(`auto:res:done:${r.key}`))) {
        try {
          const url = articleSlug ? `${siteConfig.url}/yangilik/${articleSlug}` : `${siteConfig.url}/oyinlar/ligalar/${r.def.key}`;
          await postResult(r, png, url);
          await markSent(`auto:res:done:${r.key}`, 30 * 86400);
          result.posted++;
          await kvIncrEx(resDayKey(today), 36 * 3600).catch(() => 0);
        } catch (e) {
          await releaseSend(`auto:res:done:${r.key}`, `auto:res:try:${r.key}`, 12 * 3600, 30 * 86400);
          throw e;
        }
      }
    } catch (e) {
      result.errors.push(`${r.home} - ${r.away}: ${e instanceof Error ? e.message : "xato"}`.slice(0, 160));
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
