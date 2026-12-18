// Kunlik natijalar: bir kunning muhim o'yinlari natijasi BITTA rasm va BITTA Telegram xabari qilib, kun yakunlangach yuboriladi.
// (Har o'yin uchun alohida xabar yuborilmaydi: Telegram limitiga yetib qolmaslik uchun.)
//
// Qaysi o'yinlar kiradi (qoidalar lib/team-rating.ts -> decidePost, "digest" rejimi):
//   top-5 chempionat va Chempionlar Ligasida yuqori reytingli jamoa o'ynagan o'yinlar, O'zbekiston Superligasining hamma o'yini,
//   O'zbekiston terma jamoasi va o'zbek futbolchisi bor klublar, kuboklarda va boshqa musobaqalarda yetakchi klublar.
// Qachon yuboriladi: shu kunning tanlangan o'yinlari hammasi tugagach (yoki boshlanganiga 3,5 soat o'tgach). Bir kunga bir marta.
// Cheklov: rasmda eng ko'pi bilan DIGEST_MAX_GAMES (standart 12) ta o'yin, ahamiyat tartibida.

import { isOn } from "./auto-config";
import { dateTashkent, formatDate } from "./format";
import { getGames, type Game } from "./games";
import { gamesTitle, offsetOf, prepareImagesFor, renderGamesPng } from "./games-image";
import { kvDel, kvGet, kvIncrEx, kvMode } from "./kv";
import { FOOTBALL_LEAGUES, type LeagueDef } from "./sports-api";
import { shortTeamName } from "./team-name";
import { decidePost, matchImportance, rateTeam } from "./team-rating";
import { channelLink, dayUrl, sendPhotoUpload } from "./telegram-games";
import { cleanChannelId, telegramConfigured } from "./telegram";

const STALE_MS = 3.5 * 3_600_000;
const claimKey = (date: string) => `auto:digest:${date}`;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const q = (s: string) => `«${s}»`;

export type DigestResult = { posted: number; dates: string[]; errors: string[]; skipped?: string };

type Picked = { game: Game; def: LeagueDef; importance: number };

const defOf = (label?: string): LeagueDef | undefined => FOOTBALL_LEAGUES.find((l) => l.label === label);
const kickoffMs = (date: string, time: string) => (/^\d{1,2}:\d{2}$/.test(time) ? Date.parse(`${date}T${time.padStart(5, "0")}:00+05:00`) : NaN);

// Kunning "muhim" o'yinlarini tanlaydi (tugaganlar ham, tugamaganlar ham: tugamaganlarni kutish uchun).
export async function pickDigestGames(date: string): Promise<Picked[]> {
  const games = await getGames(date).catch(() => []);
  const picked: Picked[] = [];
  for (const g of games) {
    const def = defOf(g.league);
    if (!def) continue;
    const [rh, ra] = await Promise.all([rateTeam(g.team1, def), rateTeam(g.team2, def)]);
    if (!decidePost(def, rh, ra, true).post) continue;
    picked.push({ game: g, def, importance: matchImportance(def, rh, ra) });
  }
  return picked.sort((a, b) => b.importance - a.importance);
}

function captionFor(title: string, date: string, shown: Picked[], total: number, goals: number, url: string): string {
  const head = `📊 <b>${esc(title)}</b>\n${esc(formatDate(date))}`;
  const foot = `\n\n⚽️ Jami: ${total} ta o'yin, ${goals} ta gol\n🌐 ${esc(url)}`;
  const byLeague = new Map<string, Picked[]>();
  for (const p of shown) byLeague.set(p.def.label, [...(byLeague.get(p.def.label) ?? []), p]);
  let body = "";
  let used = 0;
  for (const [label, list] of byLeague) {
    const block = `\n\n🏆 ${esc(label)}\n` + list.map((p) => `${esc(q(shortTeamName(p.game.team1)))} ${p.game.score1}:${p.game.score2} ${esc(q(shortTeamName(p.game.team2)))}`).join("\n");
    if (head.length + body.length + block.length + foot.length + 40 > 1020) break;
    body += block;
    used += list.length;
  }
  const more = total - used;
  return `${head}${body}${more > 0 ? `\n\n…va yana ${more} ta o'yin natijasi saytda` : ""}${foot}`;
}

export async function runDailyDigest(): Promise<DigestResult> {
  const out: DigestResult = { posted: 0, dates: [], errors: [] };
  if (kvMode() === "none") return { ...out, skipped: "baza ulanmagan" };
  if (!telegramConfigured()) return { ...out, skipped: "Telegram sozlanmagan" };
  if (!(await isOn("results"))) return { ...out, skipped: "kunlik natijalar o'chirilgan" };

  const maxGames = Number(process.env.DIGEST_MAX_GAMES) || 12;
  const link = channelLink();
  for (const date of [dateTashkent(-1), dateTashkent(0)]) {
    if ((await kvGet(claimKey(date), { fresh: true }).catch(() => null)) !== null) continue;
    const picked = await pickDigestGames(date);
    if (picked.length === 0) continue;

    const finished = picked.filter((p) => p.game.status === "tugadi" && p.game.score1 !== null && p.game.score2 !== null);
    const pending = picked.filter((p) => !finished.includes(p));
    // Tugamagan o'yin bor bo'lsa kutamiz (lekin 3,5 soatdan oshib qolgan bo'lsa - to'xtab qolgan/bekor qilingan, kutmaymiz).
    const waiting = pending.some((p) => {
      const t = kickoffMs(date, p.game.time);
      return Number.isNaN(t) || Date.now() - t < STALE_MS;
    });
    if (finished.length === 0 || waiting) continue;
    if ((await kvIncrEx(claimKey(date), 4 * 86400).catch(() => 2)) !== 1) continue;

    try {
      const shown = finished.slice(0, maxGames);
      const goals = finished.reduce((n, p) => n + (p.game.score1 ?? 0) + (p.game.score2 ?? 0), 0);
      const offset = offsetOf(date);
      const title = gamesTitle(offset, date, "natijalar");
      const { parts, images } = await prepareImagesFor(
        shown.map((p) => p.game),
        "natijalar",
        maxGames
      );
      if (parts.length === 0) throw new Error("rasm uchun o'yin yo'q");
      const png = await renderGamesPng({
        title,
        date,
        part: parts[0],
        partNo: 1,
        partTotal: 1,
        channelLink: link,
        images,
        kind: "natijalar",
        subtitle: `${finished.length} ta o'yin  ·  ${goals} ta gol`,
      });
      const url = dayUrl(offset === 0 ? 0 : 1, date);
      const caption = captionFor(title, date, shown, finished.length, goals, url);
      const buttons = [{ text: "Barcha natijalar →", url }, ...(link ? [{ text: "Kanalga obuna", url: link }] : [])];
      const res = await sendPhotoUpload(cleanChannelId(process.env.TELEGRAM_CHANNEL_ID), png, caption, { inline_keyboard: [buttons] });
      if (!res.ok) throw new Error(`Telegram: ${res.description ?? "xato"}`);
      out.posted++;
      out.dates.push(date);
    } catch (e) {
      out.errors.push(`${date}: ${e instanceof Error ? e.message : "xato"}`.slice(0, 160));
      const tries = await kvIncrEx(`auto:digest:try:${date}`, 6 * 3600).catch(() => 9);
      if (tries < 3) await kvDel(claimKey(date)).catch(() => {});
    }
  }
  return out;
}
