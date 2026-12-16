// Har kuni ertalab (Toshkent 08:00) Telegram kanalga rasmlarni o'zi yuboradi. vercel.json'dagi cron shu manzilni chaqiradi.
//
// Nima yuboriladi (har biri ALOHIDA rasm; o'yini yo'q tur o'tkazib yuboriladi):
//   1) bugungi o'yinlar:   futbol, tennis, MMA, boks
//   2) kechagi natijalar:  futbol, tennis, MMA, boks
// Nimani yuborishni Vercel'dagi TELEGRAM_AUTO o'zgaruvchisi boshqaradi (vergul bilan):
//   "oyinlar,natijalar" (standart), faqat o'yinlar uchun "oyinlar", o'chirish uchun "off".
//   Sport turlarini cheklash uchun TELEGRAM_AUTO_SPORTS="futbol,tennis" (standart: futbol,tennis,mma,boks).
//
// Xavfsizlik: faqat `Authorization: Bearer <CRON_SECRET>` bilan chaqiriladi. Bir kunda ikki marta yuborilmasligi uchun qulf bor.
// Qo'lda tekshirish: ?force=1 qulfni e'tiborga olmaydi (CRON_SECRET baribir kerak).

import { dateTashkent } from "@/lib/format";
import { kvIncrEx } from "@/lib/kv";
import { postGamesToTelegram, syncGamesForDates, type TgGamesResult } from "@/lib/telegram-games";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BUDGET_MS = 45_000; // Vercel 60 soniyada to'xtatadi: shundan keyin yangi rasm boshlanmaydi

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const got = req.headers.get("authorization") ?? "";
  const want = `Bearer ${secret}`;
  if (got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= got.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
}

const list = (v: string | undefined, fallback: string) =>
  (v?.trim() ? v : fallback)
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);

export async function GET(req: Request) {
  if (!authorized(req)) return Response.json({ error: "Ruxsat yo'q" }, { status: 401 });

  const started = Date.now();
  const force = new URL(req.url).searchParams.get("force") === "1";
  const date = dateTashkent(0);
  const auto = list(process.env.TELEGRAM_AUTO, "oyinlar,natijalar");
  if (auto.includes("off")) return Response.json({ ok: true, skipped: "TELEGRAM_AUTO=off", date });
  const sports = list(process.env.TELEGRAM_AUTO_SPORTS, "futbol,tennis,mma,boks");

  // Bir kunda bir marta: Vercel cron ba'zan so'rovni qayta yuborishi mumkin.
  if (!force) {
    const n = await kvIncrEx(`tg:auto:${date}`, 20 * 3600).catch(() => 1);
    if (n > 1) return Response.json({ ok: true, skipped: "bugun allaqachon yuborilgan", date });
  }

  // O'yinlarni manbalardan bir marta yangilaymiz (kecha va bugun), keyin rasmlarni yuboramiz.
  await syncGamesForDates([dateTashkent(-1), date]);

  const plan: { kind: "oyinlar" | "natijalar"; offset: number; sport: string }[] = [];
  if (auto.includes("oyinlar")) for (const sport of sports) plan.push({ kind: "oyinlar", offset: 0, sport });
  if (auto.includes("natijalar")) for (const sport of sports) plan.push({ kind: "natijalar", offset: -1, sport });

  const done: { kind: string; sport: string; sent: number; games: number; error?: string }[] = [];
  const skipped: string[] = [];
  let failed = false;
  for (const step of plan) {
    if (Date.now() - started > BUDGET_MS) {
      skipped.push(`${step.kind}:${step.sport}`);
      continue;
    }
    const res: TgGamesResult = await postGamesToTelegram([step.offset], step.kind, { sport: step.sport, sync: false });
    done.push({
      kind: step.kind,
      sport: step.sport,
      sent: res.sent,
      games: res.days.reduce((n, d) => n + d.games, 0),
      ...(res.ok ? {} : { error: res.detail ?? res.reason }),
    });
    if (!res.ok) failed = true;
    if (!res.ok && (res.reason === "not_configured" || res.reason === "local_url")) break; // qolganlari ham xato beradi
  }
  return Response.json({ ok: !failed, date, sent: done.reduce((n, d) => n + d.sent, 0), done, skipped }, { status: failed ? 500 : 200 });
}
