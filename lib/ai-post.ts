// AI post: bazadagi jadvaldan Gemini matn yozadi, kod raqamlarni tekshiradi. Kunlik limit va avto rejim admin -> AI postlar.
import { renderAiCard, type CardRow } from "./ai-card";
import { saveArticle } from "./articles";
import { storeImage } from "./auto-article";
import { dateTashkent, todayTashkent } from "./format";
import { kvDel, kvGet, kvIncr, kvIncrEx, kvLock, kvSet } from "./kv";
import { getStandings } from "./league-store";
import { FOOTBALL_LEAGUES } from "./sports-api";
import { shortTeamName } from "./team-name";
import { postArticleToTelegram, telegramConfigured } from "./telegram";

export type AiConfig = { auto: boolean; limit: number };
export type AiDraft = { title: string; excerpt: string; content: string; label: string; color: string; rows: CardRow[]; image: string; slug?: string };
export const MAX_LIMIT = 10;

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

const TOPICS = ["chempionlik poygasi", "eng samarali hujumlar", "eng mustahkam himoyalar"];

async function pickData() {
  const seq = await kvIncr("ai:seq");
  const leagues = FOOTBALL_LEAGUES.filter((l) => l.group === "top" || l.key === "uzbekistan");
  for (let i = 0; i < leagues.length; i++) {
    const l = leagues[(seq + i) % leagues.length];
    const s = await getStandings(l.key);
    // Eskirgan (7 kundan oshgan) yoki mavsum boshidagi jadval ishlatilmaydi
    if (!s || Date.now() - s.updatedAt > 7 * 86400_000) continue;
    const all = s.tables[0]?.rows ?? [];
    if (all.length < 6 || all[0].played < 5) continue;
    const t = seq % TOPICS.length;
    const sorted = [...all].sort((a, b) => (t === 1 ? b.gf - a.gf : t === 2 ? a.ga - b.ga : a.pos - b.pos)).slice(0, 6);
    const facts = sorted.map(
      (r) => `${shortTeamName(r.team)}: ${r.pos}-o'rin, ${r.points} ochko, ${r.played} o'yin, ${r.won} g'alaba, ${r.draw} durang, ${r.lost} mag'lubiyat, ${r.gf} gol urgan, ${r.ga} gol o'tkazgan`,
    );
    const rows = sorted.slice(0, 3).map((r) => ({ team: shortTeamName(r.team), value: t === 1 ? `${r.gf} gol` : t === 2 ? `${r.ga} o'tkazgan` : `${r.points} ochko` }));
    return { league: l, topic: TOPICS[t], facts: facts.join("\n"), rows };
  }
  throw new Error("Yangi jadval ma'lumoti topilmadi (avval jadvallarni yangilang).");
}

const numbers = (s: string): string[] => s.match(/\d+/g) ?? [];

async function askGemini(prompt: string): Promise<{ title: string; excerpt: string; content: string }> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) throw new Error("GEMINI_API_KEY sozlanmagan.");
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json" } }),
    signal: AbortSignal.timeout(45_000),
    cache: "no-store",
  }).catch((e) => {
    if (e?.name === "TimeoutError") throw new Error(`Gemini (${model}) 45 soniyada javob bermadi. Birozdan keyin qayta urinib ko'ring.`);
    throw e;
  });
  if (!res.ok) throw new Error(`Gemini xatosi: ${res.status} ${(await res.text()).slice(0, 150)}`);
  const data = await res.json();
  const out = JSON.parse(data.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") || "{}");
  if (!out.title || !out.excerpt || !out.content) throw new Error("Gemini to'liq javob bermadi.");
  return { title: String(out.title), excerpt: String(out.excerpt), content: String(out.content) };
}

export async function createDraft(): Promise<AiDraft> {
  const d = await pickData();
  const data = `${d.league.label}\n${d.facts}`;
  const prompt = `Sen o'zbek sport jurnalistisan. Mavzu: ${d.topic}. Faqat quyidagi ma'lumotdan foydalanib, lotin yozuvida qiziqarli tahliliy post yoz.
Qoidalar: yangi raqam, fakt, futbolchi yoki tarix qo'shma; raqamlarni hisoblab chiqarma (ayirma, o'rtacha yozma); sonlarni raqam bilan yoz.
JSON qaytar: {"title": "70 belgigacha", "excerpt": "1-2 gap", "content": "3-4 qisqa abzats, markdown"}
Ma'lumot:\n${data}`;
  const allowed = new Set(numbers(data));
  for (let attempt = 0; attempt < 2; attempt++) {
    const out = await askGemini(prompt);
    if (numbers(`${out.title} ${out.excerpt} ${out.content}`).some((n) => !allowed.has(n))) continue;
    const base = { ...out, label: d.league.label, color: d.league.color, rows: d.rows };
    const draft: AiDraft = { ...base, image: await storeImage(await renderAiCard(base)) };
    await kvSet("ai:draft", JSON.stringify(draft));
    return draft;
  }
  throw new Error("AI manbada yo'q raqam yozdi, post to'xtatildi. Qayta urinib ko'ring.");
}

export async function publishDraft(edit?: { title: string; excerpt: string; content: string }): Promise<void> {
  if (!telegramConfigured()) throw new Error("Telegram sozlanmagan.");
  if (!(await kvLock("ai:publish", 30))) throw new Error("Yuborilmoqda, biroz kuting.");
  const old = await getDraft();
  if (!old) throw new Error("Qoralama yo'q.");
  const { limit } = await getAiConfig();
  if ((await sentToday()) >= limit) throw new Error(`Bugungi limit (${limit}) tugadi.`);
  const d: AiDraft = { ...old, ...edit };
  if (d.title !== old.title) d.image = await storeImage(await renderAiCard(d));
  const article = { title: d.title, excerpt: d.excerpt, image: d.image, category: "chempionatlar", tags: [d.label] };
  d.slug = await saveArticle({ ...article, slug: d.slug, content: d.content, date: todayTashkent(), kind: "maqola", author: "Maydon News", featured: false, draft: false, media: "none" });
  await kvSet("ai:draft", JSON.stringify(d)); // Telegram xato bersa, qayta yuborishda maqola takrorlanmaydi
  const t = await postArticleToTelegram({ ...article, slug: d.slug });
  if (!t.ok) throw new Error(`Telegram: ${t.detail ?? t.reason}`);
  await kvIncrEx(countKey(), 36 * 3600);
  await deleteDraft();
}

// /api/cron/tezkor chaqiradi. 10:00-22:00 oralig'ida postlar teng taqsimlanadi. Qo'ldagi qoralama bo'lsa, unga tegmaydi.
export async function runAiAuto(): Promise<void> {
  const { auto, limit } = await getAiConfig();
  const hour = (new Date().getUTCHours() + 5) % 24;
  if (!auto || limit < 1 || hour < 10 || hour >= 22 || !telegramConfigured()) return;
  if ((await sentToday()) >= limit || (await getDraft())) return;
  if (!(await kvLock("ai:auto", Math.floor((12 * 3600) / limit)))) return;
  await createDraft();
  try {
    await publishDraft();
  } finally {
    await deleteDraft(); // avto rejim qoralamada tiqilib qolmasin
  }
}
