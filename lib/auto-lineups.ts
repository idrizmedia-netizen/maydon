// O'yin boshlanishidan oldin asosiy tarkiblarni Telegram kanalga rasm qilib yuboradi (futbol maydoni ustida, sxema bo'yicha).
//
// Hamma o'yin emas, faqat kerakli o'yinlar (qoidalar: lib/team-rating.ts -> decidePost):
//   - O'zbekiston terma jamoasi va o'zbek futbolchisi bor klublar;
//   - Top-5 chempionat va UEFA Chempionlar Ligasi: yuqori reytingli yoki jadvalda yuqori o'rindagi jamoalar
//     (ikkalasi kuchli bo'lsa - ikki jamoa bitta maydonda, bittasi kuchli bo'lsa - faqat o'sha jamoa yakka o'zi);
//   - Superliga yetakchilari; kuboklar va boshqa musobaqalar - faqat yetakchi klublar.
// Klublar tarkibni odatda o'yindan ~1 soat oldin e'lon qiladi. Har 3-5 daqiqada 100 daqiqa ichida boshlanadigan o'yinlar tekshiriladi.
// Cheklov: kuniga AUTO_LINEUPS_MAX_DAY (standart 8), bir ishga tushishda 3 ta; eng ahamiyatli o'yinlar birinchi.

import { isOn } from "./auto-config";
import { siteConfig } from "./config";
import { fetchEspnEvents, fetchEspnLineupsPartial, type EspnEvent } from "./espn";
import { dateTashkent } from "./format";
import { getGames } from "./games";
import { kvDel, kvGet, kvIncrEx, kvMode } from "./kv";
import { getLeagueLogos } from "./league-store";
import { prepareLineupImage, renderLineupPng } from "./lineup-image";
import { lineupCaption, surname } from "./match-report";
import { FOOTBALL_LEAGUES, tashkentTime, type LeagueDef } from "./sports-api";
import { channelLink, sendPhotoUpload } from "./telegram-games";
import { cleanChannelId, telegramConfigured } from "./telegram";
import { decidePost, matchImportance, rateTeam, type PostDecision, type TeamRating } from "./team-rating";
import { shortTeamName } from "./team-name";
import { isUzbekPlayer } from "./uz-players";

const WINDOW_MIN = 100; // o'yin boshlanishiga shuncha daqiqa qolganda tekshirishni boshlaymiz
const PAIR_WAIT_MIN = 20; // juftlik rejimida bitta jamoa tarkibi kechiksa, shuncha daqiqa qolganda faqat e'lon qilingani yuboriladi
const dayKey = (d: string) => `auto:lu:n:${d}`;

export type LineupRunResult = { posted: number; checked: number; errors: string[]; skipped?: string };

type Cand = { def: LeagueDef; ev: EspnEvent; kickoffMs: number; home: string; away: string; homeLogo: string | null; awayLogo: string | null; decision: PostDecision; rh: TeamRating; ra: TeamRating; importance: number };

export async function runLineups(opts: { maxNew?: number } = {}): Promise<LineupRunResult> {
  const out: LineupRunResult = { posted: 0, checked: 0, errors: [] };
  if (kvMode() === "none") return { ...out, skipped: "baza ulanmagan" };
  if (!telegramConfigured()) return { ...out, skipped: "Telegram sozlanmagan" };
  if (!(await isOn("lineups"))) return { ...out, skipped: "tarkib xabarlari o'chirilgan" };

  const today = dateTashkent(0);
  const cap = Number(process.env.AUTO_LINEUPS_MAX_DAY) || 8;
  const done = Number(await kvGet(dayKey(today), { fresh: true }).catch(() => "0")) || 0;
  if (done >= cap) return { ...out, skipped: `kunlik limit (${cap}) to'ldi` };
  const limit = Math.min(opts.maxNew ?? 3, cap - done);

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

  // 2) ESPN hodisalari: shu oynadagi, hali boshlanmagan o'yinlar; reyting bo'yicha kerakmi-yo'qmi hal qilinadi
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
        const cs = comp?.competitors ?? [];
        const h = cs.find((c) => c.homeAway === "home") ?? cs[0];
        const a = cs.find((c) => c.homeAway === "away") ?? cs[1];
        const home = h?.team?.displayName;
        const away = a?.team?.displayName;
        if (!home || !away) continue;
        seen.add(ev.id);
        const [rh, ra] = await Promise.all([rateTeam(home, def), rateTeam(away, def)]);
        const decision = decidePost(def, rh, ra);
        if (!decision.post) continue;
        cands.push({ def, ev, kickoffMs: t, home, away, homeLogo: h?.team?.logo ?? null, awayLogo: a?.team?.logo ?? null, decision, rh, ra, importance: matchImportance(def, rh, ra) });
      }
    }
  }
  cands.sort((a, b) => b.importance - a.importance || a.kickoffMs - b.kickoffMs);

  const logos = await getLeagueLogos().catch(() => ({} as Record<string, string>));
  const link = channelLink();
  for (const c of cands) {
    if (out.posted >= limit) break;
    const claim = `auto:lu:done:${c.def.espnSlug}:${c.ev.id}`;
    if ((await kvGet(claim, { fresh: true }).catch(() => null)) !== null) continue;
    const lu = await fetchEspnLineupsPartial(c.def.espnSlug!, c.ev.id!);
    if (!lu.ok) continue; // tarkib hali e'lon qilinmagan: keyingi safar qayta tekshiramiz

    const diffMin = (c.kickoffMs - Date.now()) / 60_000;
    let mode = c.decision.mode;
    let focus: "home" | "away" = c.decision.side ?? (lu.home ? "home" : "away");
    if (mode === "pair" && !(lu.home && lu.away)) {
      // Ikkinchi jamoa tarkibi kechiksa: o'yin yaqinlashganda e'lon qilingan jamoani yakka yuboramiz.
      if (diffMin > PAIR_WAIT_MIN) continue;
      focus = lu.home ? "home" : "away";
      mode = "single";
    }
    if (mode === "single" && !(focus === "home" ? lu.home : lu.away)) continue; // kerakli jamoa tarkibi hali yo'q
    if ((await kvIncrEx(claim, 5 * 86400).catch(() => 2)) !== 1) continue;

    try {
      const kickoff = tashkentTime(new Date(c.kickoffMs).toISOString());
      const png = await renderLineupPng(
        await prepareLineupImage(
          c.def,
          kickoff,
          { home: { name: c.home, logo: c.homeLogo }, away: { name: c.away, logo: c.awayLogo } },
          { home: lu.home, away: lu.away },
          mode,
          focus,
          logos[c.def.key] ?? null
        )
      );
      const url = `${siteConfig.url}/oyinlar/ligalar/${c.def.key}`;
      const shown = mode === "single" ? [focus === "home" ? lu.home : lu.away] : [lu.home, lu.away];
      const uz = shown.flatMap((l) => (l ? l.players.filter((p) => isUzbekPlayer(p.name)).map((p) => `${surname(p.name)} («${shortTeamName(l.team)}»)`) : []));
      const caption = lineupCaption(c.def, c.home, c.away, kickoff, [lu.home?.formation ?? null, lu.away?.formation ?? null], url, {
        uz,
        focus: mode === "single" ? (focus === "home" ? c.home : c.away) : null,
      });
      const buttons = [{ text: "Batafsil →", url }, ...(link ? [{ text: "Kanalga obuna", url: link }] : [])];
      const res = await sendPhotoUpload(cleanChannelId(process.env.TELEGRAM_CHANNEL_ID), png, caption, { inline_keyboard: [buttons] });
      if (!res.ok) throw new Error(`Telegram: ${res.description ?? "xato"}`);
      out.posted++;
      await kvIncrEx(dayKey(today), 36 * 3600).catch(() => 0);
    } catch (e) {
      console.error("[lineups]", c.ev.id, e);
      out.errors.push(`${c.ev.name ?? c.ev.id}: ${e instanceof Error ? e.message : "xato"}`.slice(0, 160));
      const tries = await kvIncrEx(`auto:lu:try:${c.ev.id}`, 3 * 3600).catch(() => 9);
      if (tries < 3) await kvDel(claim).catch(() => {});
    }
  }
  return out;
}
