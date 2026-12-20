// Kunlik o'yinlarni (bugun, ertaga, 3- va 4-kun) rasm qilib Telegram kanalga yuborish.
//
// Tartib: 1) tanlangan kunlar uchun o'yinlarni tashqi manbalardan yangilaymiz (3- va 4-kun uchun avtomatik
// yangilash ishlamaydi, shuning uchun shu yerda qo'lda olinadi), 2) har kun uchun rasm chizamiz (lib/games-image.tsx),
// 3) rasmni Telegram'ga yuklaymiz. Izohda: sarlavha ("Bugungi o'yinlar"), sayt va kanal havolalari.
//
// Sozlash: TELEGRAM_BOT_TOKEN va TELEGRAM_CHANNEL_ID (maqola yuborish bilan bir xil).
// Ixtiyoriy: TELEGRAM_CHANNEL_LINK (https://t.me/kanal_nomi) - kanal yopiq (-100...) bo'lsa, rasmda ko'rinadigan havola uchun.

import { siteConfig } from "./config";
import { dateTashkent, formatDate } from "./format";
import { upsertGames } from "./game-sync";
import { syncOpenLeaguesForDate } from "./game-sources";
import { fetchRecentMatchesAllLeagues } from "./football-data";
import { gamesTitle, prepareGamesImages, prepareImagesFor, renderGamesPng, type ImageKind } from "./games-image";
import { pickImportantGames } from "./important-games";
import { upsertMatches, type LeagueMatch } from "./league-store";
import { FOOTBALL_LEAGUES, type FetchedGame, type LeagueKey } from "./sports-api";
import { prepareLeagueImage, renderTablePng } from "./standings-image";
import { cleanChannelId, cleanToken, telegramConfigured } from "./telegram";

export const TG_DAY_OFFSETS = [0, 1, 2, 3] as const;

// Kanal havolasi: avval config.ts'dagi social.telegram, keyin TELEGRAM_CHANNEL_LINK, oxirida @kanal_nomi'dan.
export function channelLink(): string {
  if (siteConfig.social.telegram) return siteConfig.social.telegram;
  const manual = cleanToken(process.env.TELEGRAM_CHANNEL_LINK);
  if (/^https?:\/\//i.test(manual)) return manual;
  const id = cleanChannelId(process.env.TELEGRAM_CHANNEL_ID);
  return id.startsWith("@") ? `https://t.me/${id.slice(1)}` : "";
}

/* ---------- 1) O'yinlarni yangilash ---------- */

// Berilgan kunlar uchun o'yinlarni manbalardan olib, bazaga yozadi. Xatolar yutiladi: qo'lda kiritilgan yoki
// avval yuklangan o'yinlar baribir rasmga tushadi.
export async function syncGamesForDates(dates: string[]): Promise<void> {
  if (dates.length === 0) return;
  const wanted = new Set(dates);
  const sorted = [...dates].sort();

  const footballData = (async () => {
    const res = await fetchRecentMatchesAllLeagues(sorted[0], sorted[sorted.length - 1]);
    if (!res.ok) return;
    const perDate = new Map<string, FetchedGame[]>();
    for (const [key, matches] of Object.entries(res.byLeague)) {
      const def = FOOTBALL_LEAGUES.find((l) => l.key === key);
      if (!def) continue;
      await upsertMatches(key, matches).catch(() => {});
      for (const m of matches as LeagueMatch[]) {
        if (!wanted.has(m.date)) continue;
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
  })().catch(() => {});

  // Boshqa musobaqalar (Superliga, kuboklar, terma, yoshlar...): ESPN -> TheSportsDB. Kunlar ketma-ket (limitni oshirmaslik uchun).
  const openLeagues = (async () => {
    for (const date of dates) {
      const { rateLimited } = await syncOpenLeaguesForDate(date).catch(() => ({ rateLimited: false }));
      if (rateLimited) break;
    }
  })();

  await Promise.all([footballData, openLeagues]);
}

/* ---------- 2) Telegram'ga yuborish ---------- */

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

type TgResponse = { ok: boolean; description?: string };

export async function sendPhotoUpload(
  chat_id: string,
  png: ArrayBuffer,
  caption: string,
  reply_markup: unknown
): Promise<TgResponse> {
  const fd = new FormData();
  fd.append("chat_id", chat_id);
  fd.append("photo", new Blob([png], { type: "image/png" }), "oyinlar.png");
  fd.append("caption", caption);
  fd.append("parse_mode", "HTML");
  fd.append("reply_markup", JSON.stringify(reply_markup));
  const res = await fetch(`https://api.telegram.org/bot${cleanToken(process.env.TELEGRAM_BOT_TOKEN)}/sendPhoto`, {
    method: "POST",
    body: fd,
    cache: "no-store",
  });
  return (await res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }))) as TgResponse;
}

export type TgDayResult = { date: string; title: string; games: number; photos: number };
export type TgGamesResult = {
  ok: boolean;
  note?: string; // masalan, liga jadvali yuborilganda liga nomi
  sent: number; // yuborilgan rasmlar soni
  days: TgDayResult[];
  reason?: "not_configured" | "local_url" | "telegram_error";
  detail?: string;
};

export function dayUrl(offset: number, date: string, sport = "all"): string {
  const params: string[] = [];
  if (offset !== 0) params.push(`kun=${date}`);
  // Sport sahifasi: /oyinlar?liga=tennis (futbol va aralash rasmlar umumiy sahifaga olib boradi)
  if (sport !== "all" && sport !== "futbol") params.push(`liga=${encodeURIComponent(sport)}`);
  return `${siteConfig.url}/oyinlar${params.length ? `?${params.join("&")}` : ""}`;
}

// Umumiy tekshiruvlar: Telegram sozlanganmi va sayt manzili haqiqiymi.
function precheck(): TgGamesResult | null {
  if (!telegramConfigured()) return { ok: false, sent: 0, days: [], reason: "not_configured" };
  if (/^https?:\/\/(localhost|127\.|0\.0\.0\.0)/i.test(siteConfig.url)) {
    return {
      ok: false,
      sent: 0,
      days: [],
      reason: "local_url",
      detail: `Sayt manzili lokal (${siteConfig.url}). Vercel'da NEXT_PUBLIC_SITE_URL ni sayt manziliga o'rnating.`,
    };
  }
  return null;
}

function buildCaption(title: string, date: string, url: string, link: string, partNo: number, partTotal: number, important = false): string {
  const suffix = partTotal > 1 ? ` (${partNo}/${partTotal})` : "";
  // "Bugungi/Ertangi o'yinlar" sarlavhasida sana yo'q, shuning uchun alohida qatorda yoziladi; "17 dekabr o'yinlari"da bor.
  const dateLine = /\d/.test(title) ? "" : `\n${esc(formatDate(date))}`;
  let text = `<b>${esc(title)}</b>${suffix}${dateLine}`;
  if (important) text += `\n\n🔥 Eng kuchli va qiziqarli o'yinlar`;
  text += `\n\n🌐 Sayt: ${esc(url)}`;
  if (link) text += `\n📢 Kanal: ${esc(link)}`;
  return text;
}

// `offsets`: o'yinlar uchun 0 = bugun, 1 = ertaga, 2 = 3-kun, 3 = 4-kun; natijalar uchun -1 = kecha, 0 = bugun.
// O'yini (yoki natijasi) yo'q kun o'tkazib yuboriladi.
// `sport`: "futbol", "tennis", "mma", "boks", ... (kategoriya slug'i) yoki "all" (hammasi aralash).
// `sync: false` - o'yinlarni manbalardan yangilamaslik (ketma-ket bir nechta rasm yuborilganda, yangilash bir marta oldindan qilingan bo'lsa).
export async function postGamesToTelegram(
  offsets: number[],
  kind: ImageKind = "oyinlar",
  opts: { sport?: string; sync?: boolean; all?: boolean } = {}
): Promise<TgGamesResult> {
  const sport = opts.sport ?? "all";
  const days: TgDayResult[] = [];
  const blocked = precheck();
  if (blocked) return blocked;

  const allowed: readonly number[] = kind === "natijalar" ? [-1, 0] : TG_DAY_OFFSETS;
  const list = Array.from(new Set(offsets.filter((o) => allowed.includes(o)))).sort((a, b) => a - b);
  if (opts.sync !== false) await syncGamesForDates(list.map((o) => dateTashkent(o)));

  const chat_id = cleanChannelId(process.env.TELEGRAM_CHANNEL_ID);
  const link = channelLink();
  let sent = 0;

  for (const offset of list) {
    const date = dateTashkent(offset);
    const title = gamesTitle(offset, date, kind, sport);
    // "O'yinlar" rasmida hamma o'yin emas, faqat eng kuchli va qiziqarlilari (jamoalar reytingi bo'yicha, ko'pi bilan 12 ta).
    // Natijalar va boshqa sportlar uchun, yoki opts.all bo'lsa, avvalgidek hammasi.
    const important = kind === "oyinlar" && !opts.all && (sport === "futbol" || sport === "all") ? (await pickImportantGames(date)).slice(0, 12) : null;
    const { parts, images } = important ? await prepareImagesFor(important.map((p) => p.game), kind, 12) : await prepareGamesImages(date, kind, sport);
    days.push({ date, title, games: parts.reduce((n, p) => n + p.games, 0), photos: 0 });
    const day = days[days.length - 1];

    for (let i = 0; i < parts.length; i++) {
      try {
        const png = await renderGamesPng({ title, date, part: parts[i], partNo: i + 1, partTotal: parts.length, channelLink: link, images, kind, ...(important ? { subtitle: `${important.length} ta eng qiziqarli o'yin` } : {}) });
        const url = dayUrl(offset, date, sport);
        const caption = buildCaption(title, date, url, link, i + 1, parts.length, Boolean(important));
        const buttons = [{ text: "Saytda ko'rish →", url }, ...(link ? [{ text: "Kanalga obuna", url: link }] : [])];
        const res = await sendPhotoUpload(chat_id, png, caption, {
          inline_keyboard: [buttons],
        });
        if (!res.ok) return { ok: false, sent, days, reason: "telegram_error", detail: res.description };
        day.photos++;
        sent++;
        await new Promise((r) => setTimeout(r, 400)); // Telegram tezlik cheklovidan saqlanish uchun
      } catch (e) {
        return { ok: false, sent, days, reason: "telegram_error", detail: e instanceof Error ? e.message : "rasm yaratib bo'lmadi" };
      }
    }
  }
  return { ok: true, sent, days };
}

// Liga jadvali rasmini yuboradi: jadval, oxirgi tur natijalari, eng yaxshi to'purarlar va assistentlar.
export async function postLeagueTableToTelegram(key: LeagueKey): Promise<TgGamesResult> {
  const blocked = precheck();
  if (blocked) return blocked;
  const def = FOOTBALL_LEAGUES.find((l) => l.key === key);
  if (!def) return { ok: false, sent: 0, days: [], reason: "telegram_error", detail: "Liga topilmadi" };

  const prep = await prepareLeagueImage(def);
  if (!prep.ok) return { ok: false, sent: 0, days: [], reason: "telegram_error", detail: prep.reason, note: def.label };

  const link = channelLink();
  const url = `${siteConfig.url}/oyinlar/ligalar/${def.key}`;
  const subtitle = prep.data.played > 0 ? `${prep.data.played}-turdan so'ng jadval` : "Turnir jadvali";
  const caption =
    `<b>${esc(def.label)}</b>\n${esc(subtitle)}` +
    `\n\n🌐 Sayt: ${esc(url)}` +
    (link ? `\n📢 Kanal: ${esc(link)}` : "");
  try {
    const png = await renderTablePng(prep.data, link);
    const buttons = [{ text: "To'liq jadval →", url }, ...(link ? [{ text: "Kanalga obuna", url: link }] : [])];
    const res = await sendPhotoUpload(cleanChannelId(process.env.TELEGRAM_CHANNEL_ID), png, caption, { inline_keyboard: [buttons] });
    if (!res.ok) return { ok: false, sent: 0, days: [], reason: "telegram_error", detail: res.description, note: def.label };
    return { ok: true, sent: 1, days: [], note: `${def.label}: jadval yuborildi` };
  } catch (e) {
    return { ok: false, sent: 0, days: [], reason: "telegram_error", detail: e instanceof Error ? e.message : "rasm yaratib bo'lmadi", note: def.label };
  }
}
