// Tur yakunlanganda alohida maqola: "Premier Liga: 17-tur yakunlandi".
//
// Chempionatning bir turi (yoki Chempionlar Ligasining bir bosqichi) o'yinlarining HAMMASI tugagach, bir marta yoziladi:
// tur natijalari, statistika (gollar, eng yirik g'alaba, mezbon/mehmon g'alabalari), reyting bo'yicha sensatsiyalar,
// turnir jadvalining yuqori va quyi qismi va keyingi tur o'yinlari. Muqova rasmi avtomatik chiziladi.
// Manba: bazadagi o'yinlar arxivi (football-data.org ligalari: matchday maydoni bor). Telegram'ga: AUTO_ROUNDS_TELEGRAM=on bo'lsa.

import { revalidatePath, revalidateTag } from "next/cache";
import { saveArticle } from "./articles";
import { roundPitch } from "./cta";
import { isOn } from "./auto-config";
import { storeImage } from "./auto-article";
import { siteConfig } from "./config";
import { dateTashkent, formatDate, formatShortDate, todayTashkent } from "./format";
import { kvDel, kvGet, kvIncrEx, kvMode } from "./kv";
import { getLeagueLogos, getStandings, getStoredMatches, type LeagueMatch } from "./league-store";
import { prepareRoundImage, renderRoundPng } from "./round-image";
import { FOOTBALL_LEAGUES, type LeagueDef } from "./sports-api";
import { shortTeamName } from "./team-name";
import { rateTeam } from "./team-rating";
import { channelLink, sendPhotoUpload } from "./telegram-games";
import { postLeagueTableToTelegram } from "./telegram-games";
import { prepareLeagueImage, renderTablePng } from "./standings-image";
import { cleanChannelId, telegramConfigured } from "./telegram";
import { takeTelegramSlot } from "./telegram-quota";

const claimKey = (key: string, season: string, stage: string, md: number) => `auto:round:${key}:${season}:${stage || "-"}:${md}`;
const q = (name: string) => `«${name}»`;
const T = (name: string) => q(shortTeamName(name));

const STAGE_UZ: Record<string, string> = {
  LEAGUE_STAGE: "Liga bosqichi",
  PLAYOFFS: "Pley-off",
  KNOCKOUT_ROUND_PLAY_OFFS: "Pley-off",
  LAST_16: "1/8 final",
  QUARTER_FINALS: "Chorak final",
  SEMI_FINALS: "Yarim final",
  FINAL: "Final",
  GROUP_STAGE: "Guruh bosqichi",
};

export type RoundRunResult = { created: { title: string; slug: string }[]; errors: string[]; skipped?: string };

type Group = { stage: string; md: number; matches: LeagueMatch[]; last: string };

function groupsOf(matches: LeagueMatch[]): Group[] {
  const map = new Map<string, Group>();
  for (const m of matches) {
    if (m.matchday === null) continue;
    const stage = m.stage && m.stage !== "REGULAR_SEASON" ? m.stage : "";
    const k = `${stage}|${m.matchday}`;
    const g = map.get(k) ?? { stage, md: m.matchday, matches: [], last: "" };
    g.matches.push(m);
    if (m.date > g.last) g.last = m.date;
    map.set(k, g);
  }
  return [...map.values()];
}

function titleOf(def: LeagueDef, g: Group): string {
  const stage = STAGE_UZ[g.stage];
  if (!g.stage) return `${def.label}: ${g.md}-tur yakunlandi`;
  if (g.stage === "LEAGUE_STAGE") return `${def.label}: liga bosqichining ${g.md}-turi yakunlandi`;
  return `${def.label}: ${stage ?? "pley-off"}, ${g.md}-o'yin natijalari`;
}

const shortTitle = (def: LeagueDef, g: Group) => (g.stage === "LEAGUE_STAGE" ? `${g.md}-tur yakunlandi` : g.stage ? `${STAGE_UZ[g.stage] ?? "Pley-off"}: ${g.md}-o'yin` : `${g.md}-tur yakunlandi`);

async function buildReport(def: LeagueDef, g: Group, all: LeagueMatch[]) {
  const ms = [...g.matches].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const sc = (m: LeagueMatch) => [m.score1 ?? 0, m.score2 ?? 0] as const;
  const goals = ms.reduce((n, m) => n + sc(m)[0] + sc(m)[1], 0);
  const homeW = ms.filter((m) => sc(m)[0] > sc(m)[1]).length;
  const awayW = ms.filter((m) => sc(m)[0] < sc(m)[1]).length;
  const draws = ms.length - homeW - awayW;
  const zeroDraws = ms.filter((m) => sc(m)[0] === 0 && sc(m)[1] === 0).length;
  const biggest = [...ms].sort((a, b) => Math.abs(sc(b)[0] - sc(b)[1]) - Math.abs(sc(a)[0] - sc(a)[1]))[0];
  const richest = [...ms].sort((a, b) => sc(b)[0] + sc(b)[1] - (sc(a)[0] + sc(a)[1]))[0];
  const stageUz = g.stage ? STAGE_UZ[g.stage] ?? "pley-off" : null;
  const roundName = !g.stage ? `${g.md}-tur` : g.stage === "LEAGUE_STAGE" ? `liga bosqichining ${g.md}-turi` : `${stageUz}, ${g.md}-o'yin`;
  const avg = (goals / ms.length).toFixed(2).replace(".", ",");

  // Reyting bo'yicha sensatsiyalar: past reytingli jamoa yuqori reytinglini yutgan o'yinlar
  const upsets: { m: LeagueMatch; gap: number }[] = [];
  for (const m of ms) {
    const [a, b] = sc(m);
    if (a === b) continue;
    const [r1, r2] = await Promise.all([rateTeam(m.team1, def), rateTeam(m.team2, def)]);
    const winner = a > b ? r1 : r2;
    const loser = a > b ? r2 : r1;
    if (loser.score - winner.score >= 25) upsets.push({ m, gap: loser.score - winner.score });
  }
  upsets.sort((x, y) => y.gap - x.gap);

  const paras: string[] = [];
  paras.push(`${def.label}da ${roundName} yakunlandi. ${ms.length} ta o'yinda jami ${goals} ta gol urildi (o'rtacha ${avg} ta). ${formatDate(ms[0].date)} dan ${formatDate(g.last)} gacha o'tgan uchrashuvlar yakuni quyida.`);
  paras.push(`## Tur natijalari\n\n${ms.map((m) => `- ${formatShortDate(m.date)}: ${T(m.team1)} ${m.score1}:${m.score2} ${T(m.team2)}`).join("\n")}`);

  const stat: string[] = [];
  stat.push(`Mezbonlar ${homeW} ta, mehmonlar ${awayW} ta o'yinda g'alaba qozondi, ${draws} ta uchrashuv durang bilan tugadi${zeroDraws ? ` (shundan ${zeroDraws} tasi gollarsiz)` : ""}.`);
  if (biggest && Math.abs(sc(biggest)[0] - sc(biggest)[1]) >= 2) stat.push(`Eng yirik hisob: ${T(biggest.team1)} ${biggest.score1}:${biggest.score2} ${T(biggest.team2)}.`);
  if (richest && sc(richest)[0] + sc(richest)[1] >= 4) stat.push(`Eng gollarga boy o'yin: ${T(richest.team1)} ${richest.score1}:${richest.score2} ${T(richest.team2)} (jami ${sc(richest)[0] + sc(richest)[1]} gol).`);
  const byTeam = new Map<string, number>();
  for (const m of ms) {
    byTeam.set(m.team1, (byTeam.get(m.team1) ?? 0) + sc(m)[0]);
    byTeam.set(m.team2, (byTeam.get(m.team2) ?? 0) + sc(m)[1]);
  }
  const top = [...byTeam.entries()].sort((a, b) => b[1] - a[1]);
  if (top[0] && top[0][1] >= 3) stat.push(`Turning eng hujumkor jamoasi ${T(top[0][0])} bo'ldi: ${top[0][1]} ta gol urdi.`);
  paras.push(`## Tur statistikasi\n\n${stat.join(" ")}`);

  if (upsets.length) {
    const lines = upsets.slice(0, 3).map(({ m }) => `- ${T(m.team1)} ${m.score1}:${m.score2} ${T(m.team2)} — reytingi pastroq jamoa g'alaba qozondi.`);
    paras.push(`## Turning kutilmagan natijalari\n\nJamoalar reytingi (jadvaldagi o'rni, forma va klub darajasi) bo'yicha quyidagi natijalar kutilmagan bo'ldi:\n\n${lines.join("\n")}`);
  }

  const st = await getStandings(def.key).catch(() => null);
  const table = st?.tables?.[0];
  if (table && table.rows.length >= 6 && !g.stage) {
    const rows = table.rows;
    const line = (r: (typeof rows)[number]) => `${r.pos}. ${shortTeamName(r.team)} — ${r.points} ochko (${r.played} o'yin)`;
    paras.push(`## Turnir jadvali\n\nYetakchilar:\n\n${rows.slice(0, 5).map((r) => `- ${line(r)}`).join("\n")}\n\nJadvalning quyi qismi:\n\n${rows.slice(-3).map((r) => `- ${line(r)}`).join("\n")}\n\nJadval har kuni yangilanadi, so'nggi holat sahifada.`);
  } else if (table && g.stage === "LEAGUE_STAGE") {
    paras.push(`## Turnir jadvali\n\nLiga bosqichi jadvalining yuqori qismi:\n\n${table.rows.slice(0, 8).map((r) => `- ${r.pos}. ${shortTeamName(r.team)} — ${r.points} ochko (${r.played} o'yin)`).join("\n")}`);
  }

  const nextMs = all.filter((m) => m.status !== "tugadi" && m.matchday === g.md + 1 && (m.stage && m.stage !== "REGULAR_SEASON" ? m.stage : "") === g.stage).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  if (nextMs.length) paras.push(`## Keyingi tur\n\n${nextMs.slice(0, 12).map((m) => `- ${formatShortDate(m.date)}${m.time ? `, ${m.time}` : ""}: ${T(m.team1)} — ${T(m.team2)}`).join("\n")}`);

  paras.push(roundPitch(`${def.key}${g.stage}${g.md}`));
  paras.push(`Batafsil: [${def.label} jadvali va natijalari](${siteConfig.url}/oyinlar/ligalar/${def.key})`);

  // Muqova uchun eng muhim 5 natija (reyting bo'yicha)
  const scored = await Promise.all(
    ms.map(async (m) => {
      const [a, b] = await Promise.all([rateTeam(m.team1, def), rateTeam(m.team2, def)]);
      return { m, s: Math.max(a.score, b.score) * 1 + Math.min(a.score, b.score) * 0.5 + (sc(m)[0] + sc(m)[1]) * 3 };
    })
  );
  const rows = scored.sort((x, y) => y.s - x.s).slice(0, 5).map(({ m }) => ({ home: m.team1, away: m.team2, homeLogo: m.crest1, awayLogo: m.crest2, hs: sc(m)[0], as: sc(m)[1] }));

  const tags = Array.from(new Set([def.label, roundName.replace(/^./, (c) => c.toUpperCase()), ...top.slice(0, 1).map(([t]) => shortTeamName(t))])).slice(0, 5);
  const best = top[0];
  const excerpt = `${def.label}: ${roundName} yakunlandi. ${ms.length} ta o'yinda ${goals} ta gol urildi.${best && best[1] >= 3 ? ` Eng ko'p gol urgan jamoa — ${shortTeamName(best[0])}.` : ""}`;
  return { title: titleOf(def, g), shortTitle: shortTitle(def, g), excerpt, content: paras.join("\n\n"), tags, rows, games: ms.length, goals, last: g.last };
}

// Tugagan turlar uchun maqola yozadi. Faqat oxirgi 3 kun ichida yakunlangan turlar (eski turlar uchun yozilmaydi).
export async function runRoundReports(opts: { maxNew?: number } = {}): Promise<RoundRunResult> {
  const out: RoundRunResult = { created: [], errors: [] };
  if (kvMode() === "none") return { ...out, skipped: "baza ulanmagan" };
  if (!(await isOn("articles"))) return { ...out, skipped: "avto-maqolalar o'chirilgan" };
  const limit = opts.maxNew ?? 2;
  const today = todayTashkent();
  const minDate = dateTashkent(-3);
  const logos = await getLeagueLogos().catch(() => ({} as Record<string, string>));

  for (const def of FOOTBALL_LEAGUES.filter((l) => l.footballDataCode)) {
    if (out.created.length >= limit) break;
    const stored = await getStoredMatches(def.key).catch(() => null);
    if (!stored || stored.matches.length === 0) continue;
    const season = stored.matches.reduce((mx, m) => (m.season > mx ? m.season : mx), "");
    const cur = stored.matches.filter((m) => m.season === season);
    const groups = groupsOf(cur);
    const biggest = Math.max(...groups.map((g) => g.matches.length), 0);

    for (const g of groups.sort((a, b) => b.last.localeCompare(a.last))) {
      if (out.created.length >= limit) break;
      if (g.last < minDate || g.last > today) continue;
      // Tur to'liq tugagan va yetarlicha o'yin bor (API bergan qisman ro'yxat emas)
      if (g.matches.length < 4 || g.matches.length < Math.ceil(biggest * 0.8)) continue;
      if (!g.matches.every((m) => m.status === "tugadi" && m.score1 !== null && m.score2 !== null)) continue;
      const claim = claimKey(def.key, season, g.stage, g.md);
      if ((await kvGet(claim, { fresh: true }).catch(() => null)) !== null) continue;
      if ((await kvIncrEx(claim, 60 * 86400).catch(() => 2)) !== 1) continue;

      try {
        const rep = await buildReport(def, g, cur);
        const png = await renderRoundPng(await prepareRoundImage({ def, title: rep.shortTitle, date: rep.last, games: rep.games, goals: rep.goals, rows: rep.rows, leagueLogo: logos[def.key] ?? null }));
        // Saytdagi maqola muqovasi ham o'sha jadval rasmi
        const table = await prepareLeagueImage(def).catch(() => null);
        const image = await storeImage(table?.ok ? await renderTablePng(table.data, channelLink()) : png);
        const slug = await saveArticle({
          title: rep.title,
          date: today,
          category: def.category,
          kind: "yangilik",
          excerpt: rep.excerpt,
          author: siteConfig.name,
          image,
          featured: false,
          draft: false,
          tags: rep.tags,
          content: rep.content,
          media: "none",
        });
        out.created.push({ title: rep.title, slug });

        if (process.env.AUTO_ROUNDS_TELEGRAM?.toLowerCase() !== "off" && telegramConfigured() && (await takeTelegramSlot("tur"))) {
          // Admin paneldagi "Liga jadvali" tugmasi bilan bir xil xabar; o'tmasa, oddiy rasm yuboriladi
          const sent = await postLeagueTableToTelegram(def.key).catch(() => null);
          if (!sent?.ok) {
            const url = `${siteConfig.url}/yangilik/${slug}`;
            await sendPhotoUpload(cleanChannelId(process.env.TELEGRAM_CHANNEL_ID), png, `📊 ${url}`, { inline_keyboard: [] }).catch(() => null);
          }
        }
      } catch (e) {
        out.errors.push(`${def.label} ${g.md}-tur: ${e instanceof Error ? e.message : "xato"}`.slice(0, 160));
        const tries = await kvIncrEx(`auto:round:try:${claim}`, 12 * 3600).catch(() => 9);
        if (tries < 3) await kvDel(claim).catch(() => {});
      }
    }
  }

  if (out.created.length) {
    try {
      revalidateTag("kv");
      revalidatePath("/", "layout");
    } catch {
      /* sahifa keshi 2 daqiqada o'zi yangilanadi */
    }
  }
  return out;
}

