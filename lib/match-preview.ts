// "O'yin oldidan tahlil" maqolalari: eng kuchli va qiziqarli o'yinlar boshlanishidan oldin (18 soat ichida) to'liq tahlil yoziladi:
// jamoalar reytingi, jadvaldagi o'rni, forma, hujum/himoya, oldingi uchrashuv va statistik prognoz (g'alaba ehtimoli, taxminiy hisob).
// Kuniga eng ko'pi bilan AUTO_PREVIEWS_MAX_DAY (standart 3) ta, ahamiyati eng yuqori o'yinlar. Faqat bazadagi ma'lumotga tayanadi.

import { revalidatePath, revalidateTag } from "next/cache";
import { saveArticle } from "./articles";
import { storeImage } from "./auto-article";
import { isOn } from "./auto-config";
import { siteConfig } from "./config";
import { dateTashkent, formatDate, todayTashkent } from "./format";
import { pickImportantGames } from "./important-games";
import { kvDel, kvGet, kvIncrEx, kvMode } from "./kv";
import { getLeagueLogos } from "./league-store";
import { formText, standingText } from "./match-analysis";
import { forecast, percents } from "./match-model";
import { preparePreviewImage, renderPreviewPng } from "./preview-image";
import { shortTeamName } from "./team-name";
import { buildMatchContext, rateTeam, tierLabel, type TeamRating } from "./team-rating";

const q = (n: string) => `«${shortTeamName(n)}»`;
const slugOf = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function perGame(rt: TeamRating): string | null {
  const r = rt.row;
  if (!r || r.played < 3) return null;
  return `${q(rt.team)} har o'yinda o'rtacha ${(r.gf / r.played).toFixed(1).replace(".", ",")} gol urib, ${(r.ga / r.played).toFixed(1).replace(".", ",")} gol o'tkazib yubormoqda (${r.gf}-${r.ga}, ${r.played} o'yin)`;
}

export type PreviewRunResult = { created: { title: string; slug: string }[]; errors: string[]; skipped?: string };

export async function runMatchPreviews(opts: { maxNew?: number } = {}): Promise<PreviewRunResult> {
  const out: PreviewRunResult = { created: [], errors: [] };
  if (kvMode() === "none") return { ...out, skipped: "baza ulanmagan" };
  if (!(await isOn("articles"))) return { ...out, skipped: "avto-maqolalar o'chirilgan" };
  const today = todayTashkent();
  const cap = Number(process.env.AUTO_PREVIEWS_MAX_DAY) || 3;
  const dayKey = `auto:preview:n:${today}`;
  const done = Number(await kvGet(dayKey, { fresh: true }).catch(() => "0")) || 0;
  if (done >= cap) return { ...out, skipped: `kunlik limit (${cap}) to'ldi` };
  const limit = Math.min(opts.maxNew ?? 1, cap - done);

  const now = Date.now();
  const logos = await getLeagueLogos().catch(() => ({} as Record<string, string>));
  const picks = [];
  for (const date of [today, dateTashkent(1)]) {
    for (const p of await pickImportantGames(date)) {
      if (p.game.status !== "rejalashtirilgan" || !/^\d{1,2}:\d{2}$/.test(p.game.time)) continue;
      const t = Date.parse(`${date}T${p.game.time.padStart(5, "0")}:00+05:00`);
      const diffH = (t - now) / 3_600_000;
      if (diffH < 0.5 || diffH > 18) continue;
      picks.push({ ...p, date });
    }
  }
  picks.sort((a, b) => b.importance - a.importance);

  for (const p of picks) {
    if (out.created.length >= limit) break;
    const g = p.game;
    const claim = `auto:preview:${p.date}:${slugOf(g.team1)}-${slugOf(g.team2)}`;
    if ((await kvGet(claim, { fresh: true }).catch(() => null)) !== null) continue;
    if ((await kvIncrEx(claim, 5 * 86400).catch(() => 2)) !== 1) continue;
    try {
      const def = p.def;
      const [ctx, rh, ra] = await Promise.all([buildMatchContext(def, g.team1, g.team2, p.date), rateTeam(g.team1, def), rateTeam(g.team2, def)]);
      const f = forecast(rh, ra);
      const [ph, pd, pa] = percents(f);
      const home = shortTeamName(g.team1);
      const away = shortTeamName(g.team2);
      const when = `${formatDate(p.date)}, soat ${g.time} (Toshkent vaqti)`;
      const round = g.round ? `${g.round}-tur` : null;

      const paras: string[] = [];
      paras.push(
        `${def.label}${round ? `, ${round}` : ""}: ${when} ${q(g.team1)} va ${q(g.team2)} uchrashadi. Bu o'yin Maydon News tahlilchilari tanlagan eng kuchli va qiziqarli uchrashuvlardan biri. Quyida jamoalar reytingi, jadvaldagi o'rni, formasi va statistik prognoz keltirilgan.`
      );
      paras.push(`## O'yin ma'lumotlari\n\n- Musobaqa: ${def.label}${round ? ` (${round})` : ""}\n- Boshlanish vaqti: ${when}\n- Mezbon: ${home}\n- Mehmon: ${away}`);

      const lines = [`${standingText(g.team1, rh)}.`, `${standingText(g.team2, ra)}.`];
      paras.push(`## Jamoalar reytingi va jadvaldagi o'rni\n\n${lines.join(" ")} Maydon News reyting tizimida (100 ballik) ${q(g.team1)} ${rh.score} ball (${tierLabel(rh.score)}), ${q(g.team2)} esa ${ra.score} ball (${tierLabel(ra.score)}) oldi.`);

      const form: string[] = [];
      const hf = formText(rh.row);
      const af = formText(ra.row);
      if (hf) form.push(`${q(g.team1)} ${hf} qayd etgan`);
      if (af) form.push(`${q(g.team2)} ${af} qayd etgan`);
      const goalsLines = [perGame(rh), perGame(ra)].filter((x): x is string => Boolean(x));
      if (form.length || goalsLines.length) {
        paras.push(`## Forma, hujum va himoya\n\n${[form.length ? `Joriy forma: ${form.join("; ")}.` : "", goalsLines.length ? `${goalsLines.join(". ")}.` : ""].filter(Boolean).join(" ")}`);
      }

      const prev = ctx.h2h[0];
      if (prev && prev.score1 !== null && prev.score2 !== null) {
        paras.push(`## Oldingi uchrashuv\n\nShu mavsumda jamoalar ${formatDate(prev.date)} kuni to'qnashgan edi: ${q(prev.team1)} ${prev.score1}:${prev.score2} ${q(prev.team2)}.`);
      }

      const fav = f.pHome >= f.pAway ? home : away;
      const gap = Math.abs(rh.score - ra.score);
      const verdict =
        gap < 12 && Math.abs(ph - pa) < 12
          ? `Jamoalar kuchi deyarli teng, shuning uchun natijani oldindan aytish qiyin.`
          : `Statistik modelga ko'ra ${q(fav)} sal ustun turibdi (reyting farqi ${gap} ball).`;
      paras.push(
        `## Prognoz\n\n${verdict} Reyting, jadval va hujum/himoya ko'rsatkichlari asosida hisoblangan ehtimollar: ${home} g'alabasi — ${ph}%, durang — ${pd}%, ${away} g'alabasi — ${pa}%. Eng ehtimoliy hisob: ${f.likely[0]}:${f.likely[1]} (kutiladigan gollar: ${f.xgHome.toFixed(1).replace(".", ",")} va ${f.xgAway.toFixed(1).replace(".", ",")}). Bu kafolat emas, faqat statistik taxmin: futbolda natijani ko'pincha bitta epizod hal qiladi.`
      );
      paras.push(`## Siz nima deb o'ylaysiz?\n\nO'yin boshlanishidan oldin hisobni o'zingiz ham taxmin qiling: [Bashorat o'yini](${siteConfig.url}/bashorat) da aniq hisob uchun 5 ochko beriladi, aksiya davrida ochko ko'payadi.`);
      paras.push(`Batafsil: [${def.label} jadvali va natijalari](${siteConfig.url}/oyinlar/ligalar/${def.key})`);

      const png = await renderPreviewPng(
        await preparePreviewImage({ def, date: p.date, time: g.time, home: g.team1, away: g.team2, homeLogo: g.logo1 ?? null, awayLogo: g.logo2 ?? null, pct: [ph, pd, pa], likely: `${f.likely[0]}:${f.likely[1]}`, leagueLogo: logos[def.key] ?? null })
      );
      const image = await storeImage(png);
      const title = `${home} — ${away}: o'yin oldidan tahlil va prognoz`;
      const slug = await saveArticle({
        title,
        date: today,
        category: def.category,
        kind: "yangilik",
        excerpt: `${def.label}: ${when}. ${home} va ${away} o'yini oldidan reyting, forma va prognoz: ${home} ${ph}%, durang ${pd}%, ${away} ${pa}%.`,
        author: siteConfig.name,
        image,
        featured: false,
        draft: false,
        tags: [def.label, home, away, "Oldindan tahlil"],
        content: paras.join("\n\n"),
        media: "none",
      });
      out.created.push({ title, slug });
      await kvIncrEx(dayKey, 36 * 3600).catch(() => 0);
    } catch (e) {
      out.errors.push(`${g.team1} - ${g.team2}: ${e instanceof Error ? e.message : "xato"}`.slice(0, 160));
      const tries = await kvIncrEx(`auto:preview:try:${claim}`, 6 * 3600).catch(() => 9);
      if (tries < 3) await kvDel(claim).catch(() => {});
    }
  }

  if (out.created.length) {
    try {
      revalidateTag("kv");
      revalidatePath("/", "layout");
    } catch {
      /* sahifa keshi o'zi yangilanadi */
    }
  }
  return out;
}
