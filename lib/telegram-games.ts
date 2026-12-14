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
import { fetchBoxingGamesAny, fetchLeagueGamesAny, fetchMmaGamesAny, fetchTennisGamesAny } from "./game-sources";
import { fetchRecentMatchesAllLeagues } from "./football-data";
import { buildParts, gamesTitle, renderGamesImage } from "./games-image";
import { getGames } from "./games";
import { upsertMatches, type LeagueMatch } from "./league-store";
import { FOOTBALL_LEAGUES, type FetchedGame } from "./sports-api";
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

  const openSports = dates.map((date) =>
    (async () => {
      for (const def of FOOTBALL_LEAGUES.filter((l) => l.source === "thesportsdb")) {
        const r = await fetchLeagueGamesAny(def, date);
        if (r.ok) await upsertGames("futbol", r.games, date);
        else if (r.reason === "rate_limited") return;
      }
      const tennis = await fetchTennisGamesAny(date);
      if (tennis.ok) await upsertGames("tennis", tennis.games, date);
      const boxing = await fetchBoxingGamesAny(date);
      if (boxing.ok) await upsertGames("boks", boxing.games, date);
      const mma = await fetchMmaGamesAny(date);
      if (mma.ok) await upsertGames("mma", mma.games, date);
    })().catch(() => {})
  );

  await Promise.all([footballData, ...openSports]);
}

/* ---------- 2) Telegram'ga yuborish ---------- */

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

type TgResponse = { ok: boolean; description?: string };

async function sendPhotoUpload(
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
  sent: number; // yuborilgan rasmlar soni
  days: TgDayResult[];
  reason?: "not_configured" | "local_url" | "telegram_error";
  detail?: string;
};

export function dayUrl(offset: number, date: string): string {
  return offset === 0 ? `${siteConfig.url}/oyinlar` : `${siteConfig.url}/oyinlar?kun=${date}`;
}

function buildCaption(title: string, date: string, url: string, link: string, partNo: number, partTotal: number): string {
  const suffix = partTotal > 1 ? ` (${partNo}/${partTotal})` : "";
  // "Bugungi/Ertangi o'yinlar" sarlavhasida sana yo'q, shuning uchun alohida qatorda yoziladi; "17 dekabr o'yinlari"da bor.
  const dateLine = /\d/.test(title) ? "" : `\n${esc(formatDate(date))}`;
  let text = `<b>${esc(title)}</b>${suffix}${dateLine}`;
  text += `\n\n🌐 Sayt: ${esc(url)}`;
  if (link) text += `\n📢 Kanal: ${esc(link)}`;
  return text;
}

// `offsets`: 0 = bugun, 1 = ertaga, 2 = 3-kun, 3 = 4-kun. O'yini yo'q kun o'tkazib yuboriladi.
export async function postGamesToTelegram(offsets: number[]): Promise<TgGamesResult> {
  const days: TgDayResult[] = [];
  if (!telegramConfigured()) return { ok: false, sent: 0, days, reason: "not_configured" };
  if (/^https?:\/\/(localhost|127\.|0\.0\.0\.0)/i.test(siteConfig.url)) {
    return {
      ok: false,
      sent: 0,
      days,
      reason: "local_url",
      detail: `Sayt manzili lokal (${siteConfig.url}). Vercel'da NEXT_PUBLIC_SITE_URL ni sayt manziliga o'rnating.`,
    };
  }

  const list = Array.from(new Set(offsets.filter((o) => (TG_DAY_OFFSETS as readonly number[]).includes(o)))).sort((a, b) => a - b);
  await syncGamesForDates(list.map((o) => dateTashkent(o)));

  const chat_id = cleanChannelId(process.env.TELEGRAM_CHANNEL_ID);
  const link = channelLink();
  let sent = 0;

  for (const offset of list) {
    const date = dateTashkent(offset);
    const title = gamesTitle(offset, date);
    const parts = buildParts(await getGames(date));
    days.push({ date, title, games: parts.reduce((n, p) => n + p.games, 0), photos: 0 });
    const day = days[days.length - 1];

    for (let i = 0; i < parts.length; i++) {
      try {
        const img = await renderGamesImage({ title, date, part: parts[i], partNo: i + 1, partTotal: parts.length, channelLink: link });
        const png = await img.arrayBuffer();
        const url = dayUrl(offset, date);
        const buttons = [{ text: "Saytda ko'rish →", url }, ...(link ? [{ text: "Kanalga obuna", url: link }] : [])];
        const res = await sendPhotoUpload(chat_id, png, buildCaption(title, date, url, link, i + 1, parts.length), {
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
