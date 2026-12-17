// O'yin boshlanishidan oldin asosiy tarkiblarni Telegram kanalga rasm qilib yuboradi.
//
// Klublar tarkibni odatda o'yindan ~1 soat oldin e'lon qiladi. Shu sababli har 5 daqiqada (tashqi chaqiruv, /api/cron/tezkor)
// 100 daqiqa ichida boshlanadigan o'yinlar tekshiriladi: ESPN'da tarkib paydo bo'lgan zahoti yuboriladi (bir o'yinga bir marta).
// Tarkib hali e'lon qilinmagan bo'lsa, hech narsa yuborilmaydi va keyingi safar qayta tekshiriladi.
// Cheklov: kuniga AUTO_LINEUPS_MAX_DAY (standart 12), bir ishga tushishda 4 ta; muhim musobaqalar birinchi.

import { isOn } from "./auto-config";
import { siteConfig } from "./config";
import { fetchEspnEvents, fetchEspnLineups, type EspnEvent } from "./espn";
import { dateTashkent } from "./format";
import { getGames } from "./games";
import { kvGet, kvIncrEx, kvMode, kvDel } from "./kv";
import { getLeagueLogos } from "./league-store";
import { prepareLineupImage, renderLineupPng } from "./lineup-image";
import { lineupCaption } from "./match-report";
import { FOOTBALL_LEAGUES, tashkentTime, type LeagueDef } from "./sports-api";
import { channelLink, sendPhotoUpload } from "./telegram-games";
import { cleanChannelId, telegramConfigured } from "./telegram";

const WINDOW_MIN = 100; // o'yin boshlanishiga shuncha daqiqa qolganda tekshirishni boshlaymiz
const dayKey = (d: string) => `auto:lu:n:${d}`;

export type LineupRunResult = { posted: number; checked: number; errors: string[]; skipped?: string };

export async function runLineups(opts: { maxNew?: number } = {}): Promise<LineupRunResult> {
  const out: LineupRunResult = { posted: 0, checked: 0, errors: [] };
  if (kvMode() === "none") return { ...out, skipped: "baza ulanmagan" };
  if (!telegramConfigured()) return { ...out, skipped: "Telegram sozlanmagan" };
  if (!(await isOn("lineups"))) return { ...out, skipped: "tarkib xabarlari o'chirilgan" };

  const today = dateTashkent(0);
  const cap = Number(process.env.AUTO_LINEUPS_MAX_DAY) || 12;
  const done = Number(await kvGet(dayKey(today), { fresh: true }).catch(() => "0")) || 0;
  if (done >= cap) return { ...out, skipped: `kunlik limit (${cap}) to'ldi` };
  const limit = Math.min(opts.maxNew ?? 4, cap - done);

  // 1) Bazadagi o'yinlardan: 100 daqiqa ichida boshlanadiganlari bor ligalar
  const now = Date.now();
  const dates = [today, dateTashkent(1)];
  const labels = new Set<string>();
  for (const date of dates) {
    for (const g of await getGames(date).catch(() => [])) {
      if (g.status !== "rejalashtirilgan" || !/^\d{2}:\d{2}$/.test(g.time)) continue;
      const diffMin = (Date.parse(`${date}T${g.time}:00+05:00`) - now) / 60_000;
      if (diffMin <= WINDOW_MIN && diffMin >= -10) labels.add(g.league ?? "");
    }
  }
  const defs = FOOTBALL_LEAGUES.filter((l) => l.espnSlug && labels.has(l.label));
  if (defs.length === 0) return { ...out, skipped: "yaqin o'yin yo'q" };
  out.checked = defs.length;

  // 2) ESPN hodisalari: shu oynadagi, hali boshlanmagan o'yinlar
  type Cand = { def: LeagueDef; ev: EspnEvent; kickoffMs: number };
  const cands: Cand[] = [];
  for (const def of defs) {
    const seen = new Set<string>();
    for (const date of dates) {
      const day = await fetchEspnEvents(def.espnSlug!, date).catch(() => null);
      if (!day || !day.ok) continue;
      for (const ev of day.day.events) {
        const comp = ev.competitions?.[0];
        const iso = comp?.date ?? ev.date;
        const t = iso ? Date.parse(iso) : NaN;
        if (!ev.id || seen.has(ev.id) || !Number.isFinite(t)) continue;
        if ((comp?.status ?? ev.status)?.type?.state !== "pre") continue;
        const diffMin = (t - now) / 60_000;
        if (diffMin > WINDOW_MIN || diffMin < -10) continue;
        seen.add(ev.id);
        cands.push({ def, ev, kickoffMs: t });
      }
    }
  }
  const rank = (c: Cand) => FOOTBALL_LEAGUES.findIndex((l) => l.key === c.def.key);
  cands.sort((a, b) => rank(a) - rank(b) || a.kickoffMs - b.kickoffMs);

  const logos = await getLeagueLogos().catch(() => ({} as Record<string, string>));
  const link = channelLink();
  for (const c of cands) {
    if (out.posted >= limit) break;
    const claim = `auto:lu:done:${c.def.espnSlug}:${c.ev.id}`;
    if ((await kvGet(claim, { fresh: true }).catch(() => null)) !== null) continue;
    const lu = await fetchEspnLineups(c.def.espnSlug!, c.ev.id!);
    if (!lu.ok) continue; // tarkib hali e'lon qilinmagan: keyingi safar qayta tekshiramiz
    if ((await kvIncrEx(claim, 5 * 86400).catch(() => 2)) !== 1) continue;
    try {
      const png = await renderLineupPng(await prepareLineupImage(c.def, tashkentTime(new Date(c.kickoffMs).toISOString()), [lu.lineups[0], lu.lineups[1]], logos[c.def.key] ?? null));
      const url = `${siteConfig.url}/oyinlar/ligalar/${c.def.key}`;
      const caption = lineupCaption(c.def, lu.lineups[0].team, lu.lineups[1].team, tashkentTime(new Date(c.kickoffMs).toISOString()), [lu.lineups[0].formation, lu.lineups[1].formation], url);
      const buttons = [{ text: "Batafsil →", url }, ...(link ? [{ text: "Kanalga obuna", url: link }] : [])];
      const res = await sendPhotoUpload(cleanChannelId(process.env.TELEGRAM_CHANNEL_ID), png, caption, { inline_keyboard: [buttons] });
      if (!res.ok) throw new Error(`Telegram: ${res.description ?? "xato"}`);
      out.posted++;
      await kvIncrEx(dayKey(today), 36 * 3600).catch(() => 0);
    } catch (e) {
      out.errors.push(`${c.ev.name ?? c.ev.id}: ${e instanceof Error ? e.message : "xato"}`.slice(0, 160));
      const tries = await kvIncrEx(`auto:lu:try:${c.ev.id}`, 3 * 3600).catch(() => 9);
      if (tries < 3) await kvDel(claim).catch(() => {});
    }
  }
  return out;
}
