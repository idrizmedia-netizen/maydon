// AI post: bazadagi jadvaldan Gemini matn yozadi, kod raqamlarni tekshiradi. Kunlik limit va avto rejim admin -> AI postlar.
import { loadPhoto, renderAiCard, THEMES, type CardRow, type TableRow, type Theme } from "./ai-card";
import { findPhoto, onThisDay, rssItems, wikiClub, type Photo, type SourceItem } from "./ai-sources";
import { saveArticle } from "./articles";
import { storeImage } from "./auto-article";
import { siteConfig } from "./config";
import { prepareLeagueImage } from "./standings-image";
import { countKind, getHistory, quotas, remember, seen, sentByKind, similar, type Key, type Kind } from "./ai-history";
import { dateTashkent, todayTashkent } from "./format";
import { kvDel, kvGet, kvIncr, kvIncrEx, kvLock, kvSet } from "./kv";
import { getStandings, getStoredMatches } from "./league-store";
import { FOOTBALL_LEAGUES } from "./sports-api";
import { shortTeamName } from "./team-name";
import { tgRequest } from "./telegram-api";
import { channelLink } from "./telegram-games";
import { cleanChannelId, postArticleToTelegram, telegramConfigured } from "./telegram";

export type AiConfig = { auto: boolean; limit: number };
export type AiDraft = { title: string; excerpt: string; content: string; label: string; color: string; rows: CardRow[]; image: string; kind?: Kind; keys?: Key[]; table?: TableRow[]; theme?: Theme; photo?: Photo; source?: Source; slug?: string };
export type Source = { name: string; title: string; url: string };
export const MAX_LIMIT = 1000;

export async function getAiConfig(): Promise<AiConfig> {
  const c = JSON.parse((await kvGet("ai:cfg", { fresh: true })) || "{}");
  return { auto: c.auto === true, limit: Number.isInteger(c.limit) ? c.limit : 2 };
}
export const saveAiConfig = (c: AiConfig) =>
  kvSet("ai:cfg", JSON.stringify({ auto: c.auto, limit: Math.max(0, Math.min(MAX_LIMIT, Math.trunc(c.limit) || 0)) }));

const countKey = () => `ai:count:${dateTashkent(0)}`;
export const sentToday = async () => Number(await kvGet(countKey(), { fresh: true })) || 0;
export const getDraft = async (): Promise<AiDraft | null> => JSON.parse((await kvGet("ai:draft", { fresh: true })) || "null");
export const deleteDraft = () => kvDel("ai:draft");

const STYLE = "Uslub: har abzats mos emoji va **qisqa qalin sarlavha** bilan boshlansin, abzats 2-3 gapdan iborat; sarlavhada (title) emoji bo'lmasin; manba yoki sayt nomini yozma; barcha sonlarni faqat raqam bilan yoz (so'z bilan emas).";
const TOPICS = ["chempionatning umumiy tahlili"];

// To'purar, assistent, oxirgi tur natijalari va keyingi o'yinlar
async function leagueExtra(l: (typeof FOOTBALL_LEAGUES)[number]): Promise<string> {
  const [img, stored] = await Promise.all([prepareLeagueImage(l).catch(() => null), getStoredMatches(l.key).catch(() => null)]);
  const data = img?.ok ? img.data : null;
  const next = (stored?.matches ?? [])
    .filter((m) => m.score1 === null && m.date >= dateTashkent(0))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
    .slice(0, 10);
  const part = (title: string, lines: string[]) => (lines.length ? `${title}:\n${lines.join("\n")}` : "");
  return [
    part("Butun jadval (o'rin, jamoa, o'yin, ochko)", (data?.rows ?? []).map((r) => `${r.pos}. ${shortTeamName(r.team)} ${r.played} ${r.points}`)),
    part("To'purarlar (gol)", (data?.scorers ?? []).map((s) => `${s.player} (${shortTeamName(s.team)}): ${s.goals}`)),
    part("Assistentlar", (data?.assisters ?? []).map((s) => `${s.player} (${shortTeamName(s.team)}): ${s.assists}`)),
    part("Oxirgi tur natijalari", (data?.results ?? []).map((m) => `${shortTeamName(m.team1)} ${m.score1}:${m.score2} ${shortTeamName(m.team2)}`)),
    part("Keyingi o'yinlar", next.map((m) => `${m.date.slice(8)}.${m.date.slice(5, 7)} ${shortTeamName(m.team1)} - ${shortTeamName(m.team2)}`)),
  ].filter(Boolean).join("\n\n");
}

// Jadval tahliliga yaroqli: 14 kun ichida yangilangan, kamida 4 jamoa va 3 tur
const ready = (s: { updatedAt: number; tables: { rows: { played: number }[] }[] }) => {
  const rows = s.tables[0]?.rows ?? [];
  return Date.now() - s.updatedAt <= 14 * 86400_000 && rows.length >= 4 && rows[0].played >= 3;
};

export async function leagueCoverage() {
  const list = await Promise.all(FOOTBALL_LEAGUES.map(async (l) => ({ label: l.label, s: await getStandings(l.key), on: await ongoing(l.key) })));
  return {
    ready: list.filter((x) => x.s && ready(x.s) && x.on).map((x) => x.label),
    stale: list.filter((x) => x.s && !(ready(x.s) && x.on)).map((x) => x.label),
  };
}

async function pickData(fresh = false) {
  const history = fresh ? await getHistory() : [];
  const seq = await kvIncr("ai:seq");
  // Qoralama yuborilmasa ham navbat aylanadi: oxirgi tanlangan ligalar ro'yxati saqlanadi
  const recent: string[] = JSON.parse((await kvGet("ai:leagues", { fresh: true })) || "[]");
  const lastUsed = (key: string) => {
    const picked = recent.indexOf(key);
    if (picked >= 0) return picked;
    const sent = history.findIndex((h) => h.id.startsWith(`jadval:${key}:`));
    return sent < 0 ? Number.MAX_SAFE_INTEGER : 1000 + sent;
  };
  const leagues = [...FOOTBALL_LEAGUES].sort((a, b) => lastUsed(b.key) - lastUsed(a.key));
  for (const l of leagues) {
    const s = await getStandings(l.key);
    // Eskirgan (7 kundan oshgan) yoki mavsum boshidagi jadval ishlatilmaydi
    if (!s || !ready(s) || !(await ongoing(l.key))) continue;
    const all = s.tables[0]?.rows ?? [];
    const t = seq % TOPICS.length;
    const sorted = [...all].sort((a, b) => (t === 1 ? b.gf - a.gf : t === 2 ? a.ga - b.ga : a.pos - b.pos)).slice(0, 6);
    const facts = sorted.map(
      (r) => `${shortTeamName(r.team)}: ${r.pos}-o'rin, ${r.points} ochko, ${r.played} o'yin, ${r.won} g'alaba, ${r.draw} durang, ${r.lost} mag'lubiyat, ${r.gf} gol urgan, ${r.ga} gol o'tkazgan`,
    );
    const rows = sorted.slice(0, 3).map((r) => ({ crest: r.crest, team: shortTeamName(r.team), value: t === 1 ? `${r.gf} gol` : t === 2 ? `${r.ga} o'tkazgan` : `${r.points} ochko` }));
    const table: TableRow[] = sorted.map((r) => ({ pos: r.pos, team: shortTeamName(r.team), crest: r.crest, p: r.played, w: r.won, d: r.draw, l: r.lost, gf: r.gf, ga: r.ga, pts: r.points }));
    // Yangi tur o'ynalmaguncha bu liga qayta chiqmaydi
    const id = `jadval:${l.key}:${Math.max(...all.map((r) => r.played))}`; // har turda bitta liga bir marta
    if (seen(history, { id, title: "" })) continue;
    if (fresh) await kvSet("ai:leagues", JSON.stringify([l.key, ...recent.filter((k) => k !== l.key)]));
    return { id, league: l, topic: TOPICS[t], facts: facts.join("\n"), rows, table };
  }
  throw new Error("Yangi jadval tahlili yo'q: hammasi yuborilgan yoki jadvallar eskirgan.");
}

// "1,000" va "1 000" bir xil; inglizcha so'z bilan yozilgan sonlar ham manbada bor deb hisoblanadi
const numbers = (s: string): string[] => (s.replace(/(\d)[,\s\u00a0](?=\d{3}\b)/g, "$1").match(/\d+/g) ?? []).map((n) => String(Number(n)));
const WORDS = "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve".split("|");
const ORDINALS = "first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth".split("|");
const wordNumbers = (s: string) => WORDS.flatMap((w, i) => (new RegExp(`\\b(${w}|${ORDINALS[i]})\\b`, "i").test(s) ? [String(i + 1)] : []));

const SCHEMA = {
  type: "OBJECT",
  properties: Object.fromEntries(["title", "excerpt", "content", "theme", "subject"].map((k) => [k, { type: "STRING" }])),
  required: ["title", "excerpt", "content"],
};

async function askGemini(prompt: string, timeout: number): Promise<Text> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) throw new Error("GEMINI_API_KEY sozlanmagan.");
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA } }),
    signal: AbortSignal.timeout(timeout),
    cache: "no-store",
  }).catch(() => {
    throw new Error("Gemini javob bermadi. 1-2 daqiqadan keyin qayta urinib ko'ring.");
  });
  if (res.status === 429) throw new Error("Gemini'ning bepul limiti vaqtincha tugadi. Birozdan keyin urinib ko'ring.");
  if (!res.ok) throw new Error(`Gemini xatosi: ${res.status}. Birozdan keyin qayta urinib ko'ring.`);
  const data = await res.json();
  const raw: string = data.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  let out;
  try {
    out = JSON.parse(raw.replace(/\\(?!["\\/bfnrtu])/g, ""));
  } catch {
    throw new Error("AI javobi buzuq keldi. Qayta urinib ko'ring.");
  }
  if (!out.title || !out.excerpt || !out.content) throw new Error("Gemini to'liq javob bermadi.");
  return { title: String(out.title), excerpt: String(out.excerpt), content: String(out.content), theme: THEMES.includes(out.theme) ? out.theme : undefined, subject: String(out.subject ?? "") };
}


export type AiKind = "jadval" | "yangilik" | "tarix" | "kun";
type Text = { title: string; excerpt: string; content: string; theme?: Theme; subject?: string };
type Base = Text & { label: string; color: string; rows: CardRow[]; table?: TableRow[]; photo?: Photo; source: Source; kind: Kind; keys: Key[] };

// 3 martagacha urinadi. Manbada yo'q raqam qolsa, faqat o'sha gaplar olib tashlanadi.
async function checked(prompt: string, data: string): Promise<Text> {
  const allowed = new Set([...numbers(data), ...wordNumbers(data), dateTashkent(0).slice(0, 4)]);
  // So'z bilan yozilgan sonlar tekshiruvdan o'tib ketmasligi uchun ular ham xato hisoblanadi
  const bad = (s: string) => [...numbers(s).filter((n) => !allowed.has(n)), ...(s.match(/\b(o['‘’ʻ]n|yigirma|o['‘’ʻ]ttiz|qirq|ellik|oltmish|yetmish)\b/gi) ?? [])];
  const deadline = Date.now() + 48_000; // sahifa 60 soniyada uziladi
  let hint = "";
  let last: Text | undefined;
  let error: unknown;
  for (let i = 0; i < 3 && deadline - Date.now() > 6000; i++) {
    try {
      const out = await askGemini(prompt + hint, Math.min(25_000, deadline - Date.now()));
      const wrong = bad(`${out.title} ${out.excerpt} ${out.content}`);
      if (!wrong.length) return out;
      last = out;
      hint = `\nOldingi javobda materialda yo'q raqamlar bor edi: ${wrong.join(", ")}. Ularni ishlatma.`;
    } catch (e) {
      error = e;
    }
  }
  if (last && !bad(`${last.title} ${last.excerpt}`).length) {
    const content = last.content
      .split("\n")
      .map((line) => line.split(/(?<=[.!?])\s+/).filter((x) => !bad(x).length).join(" "))
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    if (content.length > 200) return { ...last, content };
  }
  if (last) throw new Error("AI manbada yo'q raqam yozdi. Qayta urinib ko'ring.");
  throw error instanceof Error ? error : new Error("Gemini javob bermadi. Qayta urinib ko'ring.");
}

// Fotosuratli PNG katta bo'ladi, shuning uchun JPEG qilib saqlanadi
async function store(card: Parameters<typeof renderAiCard>[0]): Promise<string> {
  const png = await renderAiCard(card);
  if (!card.photo) return storeImage(png);
  try {
    const sharp = (await import("sharp")).default;
    const jpg = await sharp(Buffer.from(png)).jpeg({ quality: 82 }).toBuffer();
    const id = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
    await kvSet(`img:${id}`, JSON.stringify({ type: "jpeg", data: jpg.toString("base64") }));
    return `/api/img/${id}`;
  } catch {
    return storeImage(png);
  }
}

async function saveDraft(base: Base): Promise<AiDraft> {
  const draft: AiDraft = { ...base, image: await store(base) };
  await kvSet("ai:draft", JSON.stringify(draft));
  return draft;
}

async function fromSource(kind: "yangilik" | "tarix" | "kun"): Promise<AiDraft> {
  const history = await getHistory();
  const isNew = (i: SourceItem) => !seen(history, { id: i.link, title: i.title });
  let keys: Key[] = [];
  let item: SourceItem | undefined;
  let crest: CardRow | undefined;
  if (kind === "kun") {
    const news: SourceItem[] = [];
    for (const i of (await rssItems()).filter(isNew).sort(() => Math.random() - 0.5)) {
      if (news.length < 6 && !news.some((n) => similar(n.title, i.title))) news.push(i);
    }
    if (news.length >= 3) item = { title: "Kun yangiliklari", text: news.map((n) => `- ${n.title}. ${n.text.slice(0, 300)}`).join("\n"), link: news[0].link };
    keys = news.map((n) => ({ id: n.link, title: n.title }));
  } else if (kind === "tarix" && Math.random() < 0.6) {
    const [y, m, day] = dateTashkent(0).split("-");
    const all = (await onThisDay(m, day, Number(y))).filter(isNew);
    item = all[Math.floor(Math.random() * all.length)];
  }
  if (kind === "yangilik") {
    const fresh = (await rssItems()).filter(isNew);
    item = fresh[Math.floor(Math.random() * fresh.length)];
  }
  if (kind === "tarix" && !item) {
    for (let i = 0; i < 4 && !item; i++) {
      const d = await pickData();
      const team = d.rows[Math.floor(Math.random() * d.rows.length)];
      const page = await wikiClub(team.team);
      if (page && isNew(page)) [item, crest] = [page, { team: team.team, value: "", crest: team.crest }];
    }
  }
  if (!item) throw new Error("Yangi material topilmadi. Keyinroq urinib ko'ring.");
  const data = `${item.title}\n${item.text}`;
  const out = await checked(
    `Sen o'zbek sport jurnalistisan. Quyidagi inglizcha materialdan ${kind === "tarix" ? "eng qiziqarli faktlarni tanlab" : kind === "kun" ? "barcha xabarlarni, har birini alohida qisqa abzatsda" : "futbol xabarini"} o'z so'zlaring bilan (faqat futbol haqida; boshqa sport bo'lsa tashlab ket; tug'ilgan kunlarni tilga olma), lotin yozuvida o'zbekcha jonli, qiziqarli va batafsil post yoz: diqqatni tortadigan kirish, asosiy voqea, oxirida o'quvchiga savol. Mos joyda emoji ishlat, raqamli ro'yxat tuzma, mazmunsiz gap bilan cho'zma. Jumlalarni so'zma-so'z tarjima qilma.
Qoidalar: materialda yo'q fakt va raqam qo'shma; sonlarni materialdagidek raqam bilan yoz; mish-mish bo'lsa, mish-mish ekanini ayt. Iqtibosni faqat materialda bo'lsa keltir va alohida qatorda > belgisi bilan yoz. "subject" maydoniga postning bosh qahramoni (futbolchi, murabbiy yoki klub) nomini inglizcha Vikipediyadagidek yoz.
${STYLE}
JSON qaytar: {"theme": "${THEMES.join(" | ")} dan mavzuga eng mosi", "title": "70 belgigacha", "excerpt": "1-2 gap", "content": "materialga qarab 3-6 abzats (mazmun yetsa 1200-2000 belgi), markdown"}
Material:\n${data}`,
    data,
  );
  const host = new URL(item.link).hostname.replace(/^www\./, "");
  const name = host.includes("wikipedia") ? "Vikipediya" : host.includes("bbc") ? "BBC Sport" : host.includes("guardian") ? "The Guardian" : host.includes("sky") ? "Sky Sports" : host.includes("espn") ? "ESPN" : host;
  const draft = await saveDraft({
    ...out,
    photo: await findPhoto(out.subject, out.theme, kind !== "tarix", (url) => history.some((h) => h.id === `photo:${url}`)),
    source: { name, title: item.title, url: item.link },
    kind,
    keys: keys.length ? keys : [{ id: item.link, title: item.title }],
    label: kind === "tarix" ? "Qiziqarli fakt" : kind === "kun" ? "Kun yangiliklari" : "Jahon futboli",
    color: "#F5C518",
    rows: crest ? [crest] : [],
  });
  return draft;
}

export async function createDraft(kind: AiKind = "jadval"): Promise<AiDraft> {
  if (kind !== "jadval") return fromSource(kind);
  const d = await pickData(true);
  const data = `${d.league.label}\n${d.facts}\n\n${await leagueExtra(d.league)}`;
  const prompt = `Sen O'zbekistonning eng kuchli futbol tahlilchisisan. Mavzu: ${d.league.label}, ${d.topic}. Faqat berilgan ma'lumotga tayanib, lotin yozuvida chuqur, jonli va qiziqarli tahlil yoz. Faqat hujum va himoya raqamlariga yopishib qolma: chempionat manzarasini to'liq ko'rsat.
content tuzilishi (har bo'lim emoji va **qalin sarlavha** bilan, 2-4 gap; ma'lumoti yo'q bo'limni tashlab ket):
🔥 umumiy manzara va intriga; 🏆 chempionlik va yevrokubok poygasi; ⚠️ quyi pog'onadagi kurash; 😲 sensatsiya va hafsalani pir qilgan jamoa (nega shunday deb o'ylashingni jadvaldan asosla); 👟 to'purarlar va assistentlar; 📅 keyingi turning 3 ta eng muhim o'yini va har biriga taxmining; 🔮 shu o'yinlardan keyin jadval qanday o'zgarishi mumkin va mavsum yakuni bo'yicha taxmin; ❓ o'quvchiga savol.
Qoidalar: yangi fakt, futbolchi, jarohat yoki tarix qo'shma; raqamlarni hisoblab chiqarma; taxminni "mening taxminim" deb aniq ajrat, aniq hisob aytma; sonlarni faqat raqam bilan yoz; manba va sayt nomini yozma; title'da emoji bo'lmasin.
JSON qaytar: {"title": "70 belgigacha", "excerpt": "1-2 gap", "content": "2000-2800 belgi, markdown", "theme": "stadion"}
Ma'lumot:\n${data}`;
  return saveDraft({ ...(await checked(prompt, data)), label: d.league.label, color: d.league.color, rows: d.rows, kind, keys: [{ id: d.id, title: "" }], source: { name: "Maydon News statistikasi", title: `${d.league.label} jadvali`, url: `${siteConfig.url}/oyinlar/ligalar/${d.league.key}` }, table: d.table });
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Telefonda tekis turadigan jadval (monospace)
function textTable(rows: TableRow[]): string {
  const line = (a: string | number, team: string, b: (string | number)[]) => `${String(a).padEnd(3)}${team.slice(0, 11).padEnd(12)}${b.map((v) => String(v).padStart(3)).join("")}`;
  return [line("#", "Jamoa", ["O'", "G'", "D", "M", "Och"]), ...rows.map((r) => line(r.pos, r.team, [r.p, r.w, r.d, r.l, r.pts]))].join("\n");
}

// Saytdagi maqola oxiri: jadval va kuzatishga chaqiriq
function siteTail(d: AiDraft): string {
  const tg = channelLink();
  const table = d.table ? `\`\`\`\n${textTable(d.table)}\n\`\`\`\n\n` : "";
  return `${table}---\n\nBizni kuzating: [${siteConfig.url}](${siteConfig.url})${tg ? ` va [Telegram kanalimiz](${tg})` : ""}`;
}

// Uzun matnli bitta xabar, rasm tepada katta ko'rinishda. O'tmasa, odatdagi rasm + izoh usuli.
async function sendPost(d: AiDraft, article: { title: string; excerpt: string; image: string; category: string; tags: string[] }) {
  const slug = d.slug!;
  const tg = channelLink();
  const tail =
    (d.table ? `\n\n📊 <b>Turnir jadvali</b>\n<pre>${esc(textTable(d.table))}</pre>` : "") +
    `\n\n👉 <b>Bizni kuzatib boring!</b>\n🌐 Sayt: ${siteConfig.url}${tg ? `\n📢 Telegram: ${tg}` : ""}`;
  const head = `<b>${esc(d.title)}</b>\n\n`;
  let body = d.content.replace(/^#+\s*/gm, "").replace(/__|`/g, "").trim();
  while (esc(body).length + head.length + tail.length > 4090) body = `${body.slice(0, body.length - 120).trimEnd()}…`;
  const res = await tgRequest("sendMessage", {
    chat_id: cleanChannelId(process.env.TELEGRAM_CHANNEL_ID),
    text: head + esc(body).replace(/^&gt;\s?(.+)$/gm, "<blockquote>$1</blockquote>").replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\*\*/g, "") + tail,
    parse_mode: "HTML",
    link_preview_options: { url: `${siteConfig.url}${d.image}`, show_above_text: true, prefer_large_media: true },
    reply_markup: { inline_keyboard: [[{ text: "Saytda o'qish →", url: `${siteConfig.url}/yangilik/${slug}` }]] },
  });
  if (res.ok) return void (await kvSet(`tg:posted:${slug}`, String(res.result?.message_id ?? 0)));
  const t = await postArticleToTelegram({ ...article, slug });
  if (!t.ok) throw new Error(`Telegram: ${t.detail ?? t.reason}`);
}

// Davom etayotgan chempionat: oxirgi 35 kunda o'yin o'tgan va keyingi 35 kunda o'yini bor
async function ongoing(key: string): Promise<boolean> {
  const matches = (await getStoredMatches(key).catch(() => null))?.matches ?? [];
  const today = dateTashkent(0);
  const from = dateTashkent(-35);
  const to = dateTashkent(35);
  return (
    matches.some((m) => m.score1 !== null && m.date >= from && m.date <= today) &&
    matches.some((m) => m.score1 === null && m.date >= today && m.date <= to)
  );
}

// Kompyuterdan yuklangan rasm
export async function uploadDraftPhoto(file: File, credit: string): Promise<void> {
  const d = await getDraft();
  if (!d) throw new Error("Qoralama yo'q.");
  if (!file?.size || file.size > 3.5 * 1024 * 1024 || !/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("3,5 MB gacha JPG, PNG yoki WEBP rasm tanlang.");
  const sharp = (await import("sharp")).default;
  const jpg = await sharp(Buffer.from(await file.arrayBuffer())).rotate().resize(900, 900, { fit: "cover", position: "top" }).jpeg({ quality: 85 }).toBuffer();
  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  await kvSet(`img:${id}`, JSON.stringify({ type: "jpeg", data: jpg.toString("base64") }));
  const photo = { url: `/api/img/${id}`, credit: credit ? `Foto: ${credit.replace(/^foto:\s*/i, "").slice(0, 80)}` : "" };
  const next = { ...d, photo };
  await kvSet("ai:draft", JSON.stringify({ ...next, image: await store(next) }));
}

// Admin qo'ygan havoladagi rasm (foydalanishga ruxsat borligi admin zimmasida)
export async function setDraftPhoto(url: string, credit: string): Promise<void> {
  const d = await getDraft();
  if (!d) throw new Error("Qoralama yo'q.");
  if (!/^https:\/\//i.test(url) || !credit) throw new Error("Rasm havolasi (https) va muallifini yozing.");
  const photo = { url, credit: `Foto: ${credit.replace(/^foto:\s*/i, "").slice(0, 80)}` };
  await loadPhoto(url).catch(() => {
    throw new Error("Rasmni ochib bo'lmadi. Rasmning to'g'ridan-to'g'ri havolasini qo'ying yoki boshqa rasm tanlang.");
  });
  const next = { ...d, photo };
  await kvSet("ai:draft", JSON.stringify({ ...next, image: await store(next) }));
}

export async function publishDraft(edit?: { title: string; excerpt: string; content: string }): Promise<void> {
  if (!telegramConfigured()) throw new Error("Telegram sozlanmagan.");
  if (!(await kvLock("ai:publish", 30))) throw new Error("Yuborilmoqda, biroz kuting.");
  const old = await getDraft();
  if (!old) throw new Error("Qoralama yo'q.");
  const { limit } = await getAiConfig();
  if ((await sentToday()) >= limit) throw new Error(`Bugungi limit (${limit}) tugadi.`);
  const d: AiDraft = { ...old, ...edit };
  const history = await getHistory();
  if (d.keys?.some((k) => seen(history, k))) {
    await deleteDraft();
    throw new Error("Bu material allaqachon yuborilgan, qoralama o'chirildi.");
  }
  if (d.title !== old.title) d.image = await store(d);
  const article = { title: d.title, excerpt: d.excerpt, image: d.image, category: "chempionatlar", tags: [d.label] };
  d.slug = await saveArticle({ ...article, slug: d.slug, content: `${d.content}\n\n${siteTail(d)}`, date: todayTashkent(), kind: "maqola", author: "Maydon News", featured: false, draft: false, media: "none" });
  await kvSet("ai:draft", JSON.stringify(d)); // Telegram xato bersa, qayta yuborishda maqola takrorlanmaydi
  await sendPost(d, article);
  await kvIncrEx(countKey(), 36 * 3600);
  if (d.kind) await countKind(d.kind);
  await remember([...(d.keys ?? []), ...(d.photo ? [{ id: `photo:${d.photo.url}`, title: "" }] : [])]);
  await deleteDraft();
}

// /api/cron/tezkor chaqiradi. 10:00-22:00 oralig'ida postlar teng taqsimlanadi. Qo'ldagi qoralama bo'lsa, unga tegmaydi.
export async function runAiAuto(): Promise<void> {
  const { auto, limit } = await getAiConfig();
  const hour = (new Date().getUTCHours() + 5) % 24;
  if (!auto || limit < 1 || hour < 10 || hour >= 22 || !telegramConfigured()) return;
  if ((await sentToday()) >= limit || (await getDraft())) return;
  if (!(await kvLock("ai:auto", Math.floor((12 * 3600) / limit)))) return;
  // Ulushiga nisbatan eng orqada qolgan tur tanlanadi
  const quota = quotas(limit);
  const sent = await sentByKind();
  const kinds = (Object.keys(quota) as Kind[])
    .filter((k) => sent[k] < quota[k])
    .sort((a, b) => sent[a] / quota[a] - sent[b] / quota[b]);
  const started = Date.now();
  for (const kind of kinds) {
    if (Date.now() - started > 8000) break;
    try {
      await createDraft(kind);
    } catch (e) {
      console.error("ai-auto:", kind, e);
      continue; // material yo'q bo'lsa, keyingi tur
    }
    try {
      await publishDraft();
    } finally {
      await deleteDraft(); // avto rejim qoralamada tiqilib qolmasin
    }
    break;
  }
}
