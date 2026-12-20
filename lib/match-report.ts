// Tugagan futbol o'yinidan hisobot (jamoalar, hisob, gollar va daqiqalar) olib, o'zbekcha yangilik matnini tuzadi.
//
// Ma'lumot ESPN'ning kunlik scoreboard javobidan olinadi (lib/espn.ts: fetchEspnEvents). Matn FAQAT shu ma'lumotga asoslanadi:
// hech narsa o'ylab topilmaydi (jadval o'rni, jarohat, fikr va hokazo yozilmaydi). Gap shakllari o'yin kaliti bo'yicha
// barqaror tanlanadi, shuning uchun bir xil o'yin har safar bir xil matn beradi.

import { siteConfig } from "./config";
import { formatDate } from "./format";
import type { EspnCompetitor, EspnDetail, EspnEvent } from "./espn";
import { tashkentDate, type LeagueDef } from "./sports-api";
import { resultPitch } from "./cta";
import { analysisParagraphs } from "./match-analysis";
import type { MatchContext } from "./team-rating";
import { shortTeamName } from "./team-name";

export type Goal = { minute: string; player: string; side: "home" | "away"; kind: "goal" | "penalty" | "own" };

export type MatchReport = {
  key: string; // `${espnSlug}:${eventId}` - bir o'yin uchun bir maqola
  def: LeagueDef;
  date: string; // YYYY-MM-DD (Toshkent)
  kickoffMs: number;
  home: string;
  away: string;
  homeLogo: string | null;
  awayLogo: string | null;
  homeColor: string | null; // jamoa rangi (kartochka foni uchun), masalan "#dc052d"
  awayColor: string | null;
  homeScore: number;
  awayScore: number;
  penHome: number | null; // penaltilar seriyasi hisobi (kubok o'yinlarida)
  penAway: number | null;
  goals: Goal[];
  venue: string | null;
  attendance: number | null;
  note: string | null; // bosqich yoki guruh (masalan "Group A")
};

export type ArticleDraft = {
  title: string;
  excerpt: string;
  content: string; // Markdown
  tags: string[];
};

/* ---------- ESPN hodisasidan hisobot ---------- */

// ESPN bosqich nomlari inglizcha ("Group A", "Round of 16"): bilganlarimizni o'zbekchaga o'giramiz, bilmaganlarni tashlab yuboramiz.
export function noteUz(note: string | null | undefined): string | null {
  if (!note) return null;
  const n = note.trim();
  const group = /^group\s+([a-z0-9])\b/i.exec(n);
  if (group) return `${group[1].toUpperCase()} guruhi`;
  if (/round of 16/i.test(n)) return "1/8 final";
  if (/round of 32/i.test(n)) return "1/16 final";
  if (/quarter/i.test(n)) return "Chorak final";
  if (/semi/i.test(n)) return "Yarim final";
  if (/third|3rd/i.test(n)) return "3-o'rin uchun o'yin";
  if (/^(grand )?final$/i.test(n)) return "Final";
  if (/play-?off/i.test(n)) return "Pley-off";
  if (/league phase/i.test(n)) return "Liga bosqichi";
  return null;
}


const num = (v: string | number | null | undefined): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const hex = (c: string | undefined): string | null => (c && /^#?[0-9a-f]{6}$/i.test(c) ? `#${c.replace(/^#/, "")}` : null);

// "45'+2'" -> "45+2'", "23'" -> "23'"
function minuteOf(d: EspnDetail): string {
  const raw = d.clock?.displayValue ?? "";
  const clean = raw.replace(/'/g, "").trim();
  return clean ? `${clean}'` : "";
}

const minuteSort = (m: string) => {
  const [a, b] = m.replace(/'/g, "").split("+");
  return (Number(a) || 0) * 100 + (Number(b) || 0);
};

function goalsOf(details: EspnDetail[] | undefined, homeId: string | undefined, awayId: string | undefined): Goal[] {
  const out: Goal[] = [];
  for (const d of details ?? []) {
    if (!d.scoringPlay || d.shootout) continue;
    const player = d.athletesInvolved?.[0]?.displayName ?? d.athletesInvolved?.[0]?.fullName ?? d.athletesInvolved?.[0]?.shortName;
    if (!player) continue;
    const tid = d.team?.id;
    const side = tid && tid === homeId ? "home" : tid && tid === awayId ? "away" : null;
    if (!side) continue;
    const text = (d.type?.text ?? "").toLowerCase();
    const kind: Goal["kind"] = d.ownGoal || text.includes("own") ? "own" : d.penaltyKick || text.includes("penalty") ? "penalty" : "goal";
    out.push({ minute: minuteOf(d), player, side, kind });
  }
  return out.sort((a, b) => minuteSort(a.minute) - minuteSort(b.minute));
}

// Tugagan o'yinlarni hisobotga aylantiradi. maxAgeHours: faqat yaqinda tugaganlar (eski o'yinlar uchun maqola yaratilmasin).
export function reportsFromEvents(def: LeagueDef, events: EspnEvent[], maxAgeHours = 40, now = Date.now()): MatchReport[] {
  const out: MatchReport[] = [];
  for (const ev of events) {
    const comp = ev.competitions?.[0];
    if (!comp || !ev.id) continue;
    const st = comp.status ?? ev.status;
    if (st?.type?.state !== "post") continue;
    if (/POSTPONED|CANCEL|SUSPENDED|ABANDON|FORFEIT/i.test(st?.type?.name ?? "")) continue;

    const cs = comp.competitors ?? [];
    const h: EspnCompetitor | undefined = cs.find((c) => c.homeAway === "home") ?? cs[0];
    const a: EspnCompetitor | undefined = cs.find((c) => c.homeAway === "away") ?? cs[1];
    const hs = num(h?.score);
    const as = num(a?.score);
    const home = h?.team?.displayName;
    const away = a?.team?.displayName;
    const iso = comp.date ?? ev.date;
    if (hs === null || as === null || !home || !away || !iso) continue;
    const t = Date.parse(iso);
    if (!Number.isFinite(t) || now - t > maxAgeHours * 3_600_000) continue;

    out.push({
      key: `${def.espnSlug}:${ev.id}`,
      def,
      date: tashkentDate(iso),
      kickoffMs: t,
      home,
      away,
      homeLogo: h?.team?.logo ?? null,
      awayLogo: a?.team?.logo ?? null,
      homeColor: hex(h?.team?.color),
      awayColor: hex(a?.team?.color),
      homeScore: hs,
      awayScore: as,
      penHome: num(h?.shootoutScore),
      penAway: num(a?.shootoutScore),
      goals: goalsOf(comp.details, h?.team?.id ?? h?.id, a?.team?.id ?? a?.id),
      venue: comp.venue?.fullName ?? null,
      attendance: comp.attendance && comp.attendance > 0 ? comp.attendance : null,
      note: noteUz(comp.notes?.[0]?.headline),
    });
  }
  return out;
}

/* ---------- Matn ---------- */

// Kalit bo'yicha barqaror "tasodifiy" tanlov: bir o'yin har safar bir xil gap shaklini oladi.
function pick<T>(key: string, list: T[], salt = 0): T {
  let h = salt;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return list[h % list.length];
}

const q = (name: string) => `«${name}»`;

type Tally = { name: string; side: "home" | "away"; minutes: string[]; goals: number; pen: number; own: number };

function tallies(r: MatchReport): Tally[] {
  const map = new Map<string, Tally>();
  for (const g of r.goals) {
    const k = `${g.side}:${g.player}`;
    const t = map.get(k) ?? { name: g.player, side: g.side, minutes: [], goals: 0, pen: 0, own: 0 };
    t.minutes.push(g.minute + (g.kind === "penalty" ? " (pen.)" : g.kind === "own" ? " (o'z darvozasiga)" : ""));
    t.goals++;
    if (g.kind === "penalty") t.pen++;
    if (g.kind === "own") t.own++;
    map.set(k, t);
  }
  return [...map.values()];
}

// `ctx` (jamoalar reytingi, jadval, oldingi uchrashuv) berilsa, maqola uzunroq va tahliliy bo'ladi.
export function buildMatchArticle(r: MatchReport, ctx?: MatchContext): ArticleDraft {
  const home = shortTeamName(r.home);
  const away = shortTeamName(r.away);
  const liga = r.def.label;
  const hs = r.homeScore;
  const as = r.awayScore;
  const draw = hs === as;
  const homeWon = hs > as;
  const W = homeWon ? home : away;
  const L = homeWon ? away : home;
  const ws = Math.max(hs, as);
  const ls = Math.min(hs, as);
  const diff = ws - ls;
  const scoreWL = `${ws}:${ls}`;
  const k = r.key;

  /* --- Sarlavha --- */
  let title: string;
  if (draw) {
    title =
      hs === 0
        ? pick(k, [`${q(home)} va ${q(away)} o'yini gollarsiz durang bilan yakunlandi`, `${q(home)} — ${q(away)}: gollarsiz durang`])
        : pick(k, [
            `${q(home)} va ${q(away)} o'yini ${hs}:${as} hisobida durang bilan yakunlandi`,
            `${q(home)} — ${q(away)}: ${hs}:${as} hisobida durang`,
          ]);
  } else {
    title = pick(k, [
      `${q(W)} ${q(L)}ni ${scoreWL} hisobida mag'lub etdi`,
      `${liga}: ${q(W)} ${q(L)}ni ${scoreWL} hisobida yengdi`,
      `${q(W)} ${scoreWL} hisobida g'alaba qozondi: ${q(L)} yutqazdi`,
    ]);
    if (diff >= 4) title = `${q(W)} ${q(L)}ni ${scoreWL} hisobida tor-mor qildi`;
  }

  /* --- Gollar bo'yicha tahlil --- */
  const tl = tallies(r);
  const scorersText = (side: "home" | "away") =>
    tl
      .filter((t) => t.side === side)
      .map((t) => `${t.name} (${t.minutes.join(", ")})`)
      .join(", ");

  // Hisob qanday o'zgargani: g'olib qachondir ortda qolganmi?
  let a = 0;
  let b = 0;
  let winnerTrailed = false;
  for (const g of r.goals) {
    if (g.side === "home") a++;
    else b++;
    if (!draw && (homeWon ? a < b : b < a)) winnerTrailed = true;
  }
  const first = r.goals[0];
  const last = r.goals[r.goals.length - 1];
  const sideName = (side: "home" | "away") => (side === "home" ? home : away);

  /* --- Excerpt --- */
  const ranked = [...tl].sort((x, y) => y.goals - x.goals).map((t) => t.name);
  let scorerPhrase = "";
  if (ranked.length === 1) scorerPhrase = ` Gol muallifi: ${ranked[0]}.`;
  else if (ranked.length === 2) scorerPhrase = ` Gollarni ${ranked[0]} va ${ranked[1]} urdi.`;
  else if (ranked.length > 2) scorerPhrase = ` Gollarni ${ranked[0]}, ${ranked[1]} va boshqalar urdi.`;
  const excerpt = `${liga}: ${q(home)} ${hs}:${as} ${q(away)}.${scorerPhrase}`;

  /* --- Asosiy matn --- */
  const dateLong = formatDate(r.date);
  const venue = r.venue ? `${r.venue} stadionida` : "";
  const where = [r.note, venue].filter(Boolean).join(", ");
  const verb = draw ? "durang o'ynashdi" : homeWon ? `mezbonlar g'alaba qozondi` : `mehmonlar g'alaba qozondi`;

  const paras: string[] = [];
  paras.push(
    `${dateLong} kuni ${liga} doirasida${where ? ` (${where})` : ""} ${q(home)} va ${q(away)} jamoalari o'zaro uchrashdi. ` +
      (draw
        ? hs === 0
          ? "O'yin hisobsiz durang bilan yakunlandi."
          : `Uchrashuv ${hs}:${as} hisobida ${verb}.`
        : `Uchrashuv ${hs}:${as} hisobi bilan yakunlandi: ${verb}.`)
  );

  paras.push(`**O'yin hisobi:** ${q(home)} ${hs}:${as} ${q(away)}`);

  if (r.goals.length > 0) {
    const lines = r.goals.map((g) => {
      const tag = g.kind === "penalty" ? " (penalti)" : g.kind === "own" ? " (o'z darvozasiga)" : "";
      return `- ${g.minute} — ${g.player}${tag} (${q(sideName(g.side))})`;
    });
    paras.push(`**Gollar:**\n\n${lines.join("\n")}`);

    // Hikoya
    const story: string[] = [];
    if (first) story.push(`Hisobni ${first.minute.replace("'", "")}-daqiqada ${q(sideName(first.side))} futbolchisi ${first.player} ochdi.`);
    for (const t of tl) {
      if (t.goals >= 3) story.push(`${t.name} o'yinda uch marta nishonga oldi va xet-trik qildi.`);
      else if (t.goals === 2 && t.own === 0) story.push(`${t.name} o'yinda dubl qayd etdi.`);
    }
    if (winnerTrailed) story.push(`${q(W)} hisobda ortda qolgan bo'lsa-da, o'yinni o'z foydasiga hal qildi.`);
    if (!draw && last && last.side === (homeWon ? "home" : "away") && diff === 1 && minuteSort(last.minute) >= 8000) {
      story.push(`G'alaba golini ${last.minute.replace("'", "")}-daqiqada ${last.player} urdi.`);
    }
    if (!draw && ls === 0 && ws > 0) story.push(`${q(W)} o'z darvozasiga gol o'tkazmadi.`);
    const pens = r.goals.filter((g) => g.kind === "penalty").length;
    if (pens > 0) story.push(`O'yinda ${pens} ta gol 11 metrlik jarima zarbasidan urildi.`);
    const owns = r.goals.filter((g) => g.kind === "own").length;
    if (owns > 0) story.push(`${owns} ta gol o'z darvozasiga urilgan to'p hisobiga yozildi.`);
    if (story.length) paras.push(story.join(" "));

    const hsText = scorersText("home");
    const asText = scorersText("away");
    if (hsText || asText) {
      paras.push(
        [hsText ? `${q(home)} hisobidan: ${hsText}.` : "", asText ? `${q(away)} hisobidan: ${asText}.` : ""].filter(Boolean).join(" ")
      );
    }
    if (r.goals.length < hs + as) paras.push("Boshqa gollar muallifi haqidagi ma'lumot hozircha yangilanmagan.");
  } else if (hs + as > 0) {
    paras.push("Gol urganlar haqidagi ma'lumot hozircha yangilanmagan.");
  }

  if (r.attendance) paras.push(`O'yinni stadionda ${r.attendance.toLocaleString("en-US").replace(/,/g, " ")} nafar tomoshabin kuzatdi.`);

  if (ctx) paras.push(...analysisParagraphs(r, ctx));

  paras.push(resultPitch(r.key));

  paras.push(`Batafsil: [${liga} jadvali va natijalari](${siteConfig.url}/oyinlar/ligalar/${r.def.key})`);

  const tags = Array.from(new Set([liga, home, away])).slice(0, 5);
  return { title, excerpt: excerpt.trim(), content: paras.join("\n\n"), tags };
}

/* ---------- Telegram natija xabari (INLINE uslubida: rasm + qisqa sarlavha + gollar) ---------- */

const NAME_SUFFIX = new Set(["jr", "jr.", "junior", "júnior", "neto", "filho", "sr", "sr.", "ii", "iii"]);

// "Kylian Mbappé" -> "Mbappé", "Vinícius Júnior" -> "Vinícius Júnior", "Trent Alexander-Arnold" -> "Alexander-Arnold"
export function surname(full: string): string {
  const w = full.trim().split(/\s+/);
  if (w.length === 1) return w[0];
  const last = w[w.length - 1];
  if (NAME_SUFFIX.has(last.toLowerCase())) return w.length > 2 ? w.slice(-2).join(" ") : full;
  // "Di Lorenzo", "van Dijk", "De Bruyne": old qo'shimchalar familiya bilan birga olinadi
  const prev = w[w.length - 2].toLowerCase();
  return ["di", "de", "da", "dos", "das", "van", "von", "der", "den", "el", "al", "le", "la", "bin", "ter", "ten"].includes(prev) ? `${w[w.length - 2]} ${last}` : last;
}

// "«Liverpul» gollarga boy bahsda g'alabaga erishdi" kabi qisqa sarlavha. Faqat hisobga asoslanadi.
export function resultHeadline(r: MatchReport): string {
  const home = shortTeamName(r.home);
  const away = shortTeamName(r.away);
  const hs = r.homeScore;
  const as = r.awayScore;
  const pens = r.penHome !== null && r.penAway !== null && r.penHome !== r.penAway;
  if (hs === as) {
    if (pens) {
      const w = r.penHome! > r.penAway! ? home : away;
      return `${q(w)} penaltilar seriyasidan so'ng g'alaba qozondi`;
    }
    return hs === 0 ? `${q(home)} va ${q(away)} gollarsiz durang o'ynadi` : `${q(home)} va ${q(away)} durang o'ynadi`;
  }
  const homeWon = hs > as;
  const W = q(homeWon ? home : away);
  const diff = Math.abs(hs - as);
  let a = 0;
  let b = 0;
  let trailed = false;
  for (const g of r.goals) {
    if (g.side === "home") a++;
    else b++;
    if (homeWon ? a < b : b < a) trailed = true;
  }
  if (trailed) return `${W} ortda qolgandan so'ng g'alabaga erishdi`;
  if (hs + as >= 5) return `${W} gollarga boy bahsda g'alabaga erishdi`;
  if (diff >= 3) return `${W} ishonchli g'alabaga erishdi`;
  if (diff === 1 && Math.max(hs, as) === 1) return `${W} minimal hisobda g'alaba qozondi`;
  return `${W} g'alabaga erishdi`;
}

const escHtml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// "MakKonnell 36', Munyos 40', 50' — Diakite 62'"
function scorersLine(r: MatchReport): string {
  const side = (s: "home" | "away") => {
    const by = new Map<string, string[]>();
    for (const g of r.goals.filter((x) => x.side === s)) {
      const list = by.get(g.player) ?? [];
      list.push(g.minute + (g.kind === "penalty" ? " (p)" : g.kind === "own" ? " (o'z)" : ""));
      by.set(g.player, list);
    }
    return [...by.entries()].map(([name, mins]) => `${surname(name)} ${mins.join(", ")}`).join(", ");
  };
  const h = side("home");
  const a = side("away");
  return [h, a].filter(Boolean).join(" — ");
}

// Telegram izohi (HTML). `url` - batafsil maqola yoki liga sahifasi. Eng ko'pi bilan 1024 belgi.
export function resultCaption(r: MatchReport, url: string): string {
  const home = shortTeamName(r.home);
  const away = shortTeamName(r.away);
  const pens = r.penHome !== null && r.penAway !== null;
  const lines: string[] = [`✅ <b>${escHtml(resultHeadline(r))}</b>`, ""];
  lines.push(`🏆 ${escHtml(r.def.label)}${r.note ? ` | ${escHtml(r.note)}` : ""}`, "");
  lines.push(`⚽️ ${escHtml(q(home))} ${r.homeScore}:${r.awayScore} ${escHtml(q(away))}${pens ? ` (pen. ${r.penHome}:${r.penAway})` : ""}`);
  const sc = scorersLine(r);
  if (sc) lines.push("", `🥅 Gollar: ${escHtml(sc.length > 420 ? sc.slice(0, 419).trimEnd() + "…" : sc)}`);
  lines.push("", `🔗 ${escHtml(url)}`);
  return lines.join("\n");
}

// Tarkiblar xabari izohi (HTML). `uz` - tarkibdagi o'zbek futbolchilari: "Xusanov (Man City)".
export function lineupCaption(
  def: LeagueDef,
  home: string,
  away: string,
  kickoff: string,
  formations: [string | null, string | null],
  url: string,
  opts: { uz?: string[]; focus?: string | null } = {}
): string {
  const h = shortTeamName(home);
  const a = shortTeamName(away);
  const lines = [
    opts.focus ? `📋 <b>${escHtml(q(shortTeamName(opts.focus)))} asosiy tarkibi</b>` : `📋 <b>Asosiy tarkiblar</b>`,
    "",
    `🏆 ${escHtml(def.label)}`,
    `⚽️ ${escHtml(q(h))} — ${escHtml(q(a))}`,
    `⏰ Boshlanishi: ${escHtml(kickoff)} (Toshkent vaqti)`,
  ];
  if (formations[0] || formations[1]) lines.push(`🧩 Sxema: ${escHtml(formations[0] ?? "-")} | ${escHtml(formations[1] ?? "-")}`);
  if (opts.uz && opts.uz.length) lines.push(`🇺🇿 Boshlang'ich tarkibda: ${escHtml(opts.uz.join(", "))}`);
  lines.push("", `🌐 ${escHtml(url)}`);
  return lines.join("\n");
}
