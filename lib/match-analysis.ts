// Avto-maqola uchun tahliliy bo'limlar: jamoalar reytingi, jadvaldagi o'rni, formasi, favorit/autsayder tahlili,
// o'yin davomi (bo'limlar bo'yicha gollar), oldingi uchrashuv va keyingi o'yinlar.
// Faqat bazadagi haqiqiy ma'lumotga asoslanadi (jadval, o'yinlar arxivi, gollar): hech narsa o'ylab topilmaydi.

import { formatDate } from "./format";
import type { LeagueMatch, StandingRow } from "./league-store";
import type { MatchReport } from "./match-report";
import { shortTeamName } from "./team-name";
import { sameTeam, tierLabel, type MatchContext, type TeamRating } from "./team-rating";

const q = (name: string) => `«${name}»`;

function pick<T>(key: string, list: T[], salt = 0): T {
  let h = salt;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return list[h % list.length];
}

const FORM_WORD: Record<string, string> = { W: "g'alaba", D: "durang", L: "mag'lubiyat" };

export function formText(row: StandingRow | null): string | null {
  const f = (row?.form ?? "").split(",").filter(Boolean).slice(-5);
  if (f.length < 3) return null;
  const parts = (["W", "D", "L"] as const).map((k) => [k, f.filter((x) => x === k).length] as const).filter(([, n]) => n > 0);
  return `so'nggi ${f.length} o'yinda ${parts.map(([k, n]) => `${n} ta ${FORM_WORD[k]}`).join(", ")}`;
}

// "«Arsenal» Angliya - Premier Liga jadvalida 1-o'rinda (35 ochko; 15 o'yinda 11 g'alaba, 2 durang, 2 mag'lubiyat; to'plar farqi +20)"
export function standingText(name: string, rt: TeamRating): string {
  const n = q(shortTeamName(name));
  if (rt.row && rt.pos && rt.leagueLabel) {
    const r = rt.row;
    const gd = r.gd > 0 ? `+${r.gd}` : String(r.gd);
    return `${n} ${rt.leagueLabel} jadvalida ${rt.pos}-o'rinda (${r.points} ochko; ${r.played} o'yinda ${r.won} g'alaba, ${r.draw} durang, ${r.lost} mag'lubiyat; to'plar farqi ${gd})`;
  }
  if (rt.elite) return `${n} Yevropaning yetakchi klublaridan biri hisoblanadi`;
  return `${n} jamoasi yuqori divizionlar jadvalida uchramaydi (reytingi pastroq)`;
}

const minuteNum = (m: string) => Number(m.replace(/'/g, "").split("+")[0]) || 0;

function nextText(team: string, m: LeagueMatch | null): string | null {
  if (!m) return null;
  const opp = sameTeam(m.team1, team) ? m.team2 : m.team1;
  const when = `${formatDate(m.date)}${m.time ? `, ${m.time}` : ""}`;
  return `${q(shortTeamName(team))} keyingi uchrashuvini ${when} kuni ${q(shortTeamName(opp))} bilan o'tkazadi.`;
}

export function analysisParagraphs(r: MatchReport, ctx: MatchContext): string[] {
  const out: string[] = [];
  const home = shortTeamName(r.home);
  const away = shortTeamName(r.away);
  const hs = r.homeScore;
  const as = r.awayScore;
  const draw = hs === as;
  const homeWon = hs > as;
  const W = homeWon ? home : away;
  const L = homeWon ? away : home;
  const wr = homeWon ? ctx.home : ctx.away;
  const lr = homeWon ? ctx.away : ctx.home;
  const k = r.key;

  /* --- 1) Reyting va jadvaldagi o'rin --- */
  const h2 = `## Jamoalar reytingi va jadvaldagi o'rni`;
  const stand: string[] = [`${standingText(r.home, ctx.home)}.`, `${standingText(r.away, ctx.away)}.`];
  const hf = formText(ctx.home.row);
  const af = formText(ctx.away.row);
  const forms: string[] = [];
  if (hf) forms.push(`${q(home)} ${hf}`);
  if (af) forms.push(`${q(away)} ${af}`);
  const formLine = forms.length ? `Joriy forma: ${forms.join("; ")} qayd etgan.` : "";
  out.push([h2, "", stand.join(" "), formLine].filter((x) => x !== "").join("\n"));

  /* --- 2) Favorit va natija --- */
  const diff = ctx.home.score - ctx.away.score;
  const fav = diff >= 0 ? home : away;
  const dog = diff >= 0 ? away : home;
  const favRt = diff >= 0 ? ctx.home : ctx.away;
  const dogRt = diff >= 0 ? ctx.away : ctx.home;
  const gap = Math.abs(diff);
  let verdict: string;
  if (gap < 18) {
    verdict = pick(k, [
      `Reyting bo'yicha ikki jamoa bir-biriga yaqin turadi (${q(home)} — ${ctx.home.score}, ${q(away)} — ${ctx.away.score} ball, 100 ballik tizimda), shuning uchun bahs tengma-teng o'tishi kutilgan edi.`,
      `Jamoalar kuchi deyarli teng baholanadi (${ctx.home.score} va ${ctx.away.score} ball), natija har qanday bo'lishi mumkin edi.`,
    ]);
    if (draw) verdict += " Durang shu kutilmalarga mos keldi.";
  } else {
    const favWon = !draw && W === fav;
    const upset = !draw && W === dog;
    const fv = `${q(fav)} (${favRt.score} ball)`;
    const dv = `${q(dog)} (${dogRt.score} ball)`;
    if (favWon) verdict = `Reyting bo'yicha ustun turgan ${fv} o'z ustunligini ${dv} ustidan maydonda ham tasdiqladi.`;
    else if (draw) verdict = `Reyting bo'yicha ${fv} kuchliroq baholanadi, ${q(dog)} esa ${dogRt.score} ball bilan ortda turardi. Shunga qaramay favorit g'alabaga erisha olmay, ochko yo'qotdi.`;
    else verdict = gap >= 35 ? `Bu natijani sensatsiya deyish mumkin: reytingi ancha past ${dv} yuqori baholangan ${fv} ustidan g'alaba qozondi.` : `Natija kutilmagan bo'ldi: reytingi pastroq ${dv} favorit hisoblangan ${fv} ustidan g'alaba qozondi.`;
    if (upset && lr.elite && !wr.row) verdict += ` ${q(W)} jadvalning yuqori qismida joylashmagan jamoa bo'lgani uchun bu g'alaba alohida e'tirofga loyiq.`;
  }
  out.push(verdict);

  /* --- 3) O'yin davomi: bo'limlar bo'yicha gollar --- */
  if (r.goals.length > 0 && r.goals.length >= hs + as) {
    const first = r.goals.filter((g) => minuteNum(g.minute) <= 45).length;
    const second = r.goals.length - first;
    const early = r.goals.filter((g) => minuteNum(g.minute) <= 10);
    const late = r.goals.filter((g) => minuteNum(g.minute) >= 85);
    const sb: string[] = [];
    if (first === 0 && second > 0) sb.push(`Birinchi bo'lim gollarsiz o'tdi, barcha ${second} ta gol ikkinchi bo'limda urildi.`);
    else if (second === 0 && first > 0) sb.push(`Barcha ${first} ta gol birinchi bo'limda urildi, ikkinchi bo'lim gollarsiz o'tdi.`);
    else sb.push(`Birinchi bo'limda ${first} ta, ikkinchi bo'limda ${second} ta gol urildi.`);
    if (early.length) sb.push(`Hisob juda erta, ${early[0].minute.replace("'", "")}-daqiqada ochildi.`);
    if (late.length) sb.push(`O'yin yakuniga yaqin, ${late[late.length - 1].minute.replace("'", "")}-daqiqada ham gol urildi.`);
    const scorers = new Set(r.goals.map((g) => g.player)).size;
    if (scorers >= 3) sb.push(`Gollar ${scorers} xil futbolchi tomonidan urildi: hujum yuki bir necha futbolchi o'rtasida taqsimlandi.`);
    out.push(`## O'yin davomi\n${sb.join(" ")}`);
  }

  /* --- 4) Kubok bosqichi --- */
  const cup = r.def.group === "milliy-kuboklar";
  if (cup || (r.note && /final|pley-off/i.test(r.note))) {
    const stage = r.note ?? "kubok bosqichi";
    const pens = r.penHome !== null && r.penAway !== null && r.penHome !== r.penAway;
    if (/^final$/i.test(stage)) out.push(`Bu — ${r.def.label} finali: g'olib mavsumning asosiy kubogini qo'lga kiritish huquqini oldi.`);
    else if (!draw || pens) {
      const winner = pens ? (r.penHome! > r.penAway! ? home : away) : W;
      out.push(`${r.def.label}, ${stage}: ${q(winner)} ${pens ? "penaltilar seriyasida kuchliroq chiqib" : "g'alaba qozonib"} keyingi bosqich sari katta qadam tashladi.`);
    }
  }

  /* --- 5) Oldingi uchrashuv --- */
  const prev = ctx.h2h[0];
  if (prev && prev.score1 !== null && prev.score2 !== null) {
    out.push(`## Oldingi uchrashuv\nBu jamoalar shu mavsumda ${formatDate(prev.date)} kuni ham to'qnashgan edi: ${q(shortTeamName(prev.team1))} ${prev.score1}:${prev.score2} ${q(shortTeamName(prev.team2))}.`);
  }

  /* --- 6) Keyingi o'yinlar --- */
  const nx = [nextText(r.home, ctx.nextHome), nextText(r.away, ctx.nextAway)].filter((x): x is string => Boolean(x));
  if (nx.length) out.push(`## Keyingi o'yinlar\n${nx.join(" ")}`);
  return out;
}
