// Har kuni ertalab (Toshkent 08:00) Telegram kanalga rasmlarni o'zi yuboradi. vercel.json'dagi cron shu manzilni chaqiradi.
//
// Nima yuboriladi (o'yini yo'q bo'lsa, o'tkazib yuboriladi):
//   1) bugungi futbol o'yinlari
//   2) (ixtiyoriy) kechagi barcha natijalar: TELEGRAM_AUTO="oyinlar,natijalar". Standartda YUBORILMAYDI:
//      muhim o'yinlar natijasi kun yakunlangach bitta xabar bo'lib o'zi ketadi (lib/daily-digest.ts).
// Nimani yuborishni Vercel'dagi TELEGRAM_AUTO o'zgaruvchisi boshqaradi (vergul bilan):
//   "oyinlar" (standart), "oyinlar,natijalar", o'chirish uchun "off".
//
// Xavfsizlik: faqat `Authorization: Bearer <CRON_SECRET>` bilan chaqiriladi. Bir kunda ikki marta yuborilmasligi uchun qulf bor.
// Qo'lda tekshirish: ?force=1 qulfni e'tiborga olmaydi (CRON_SECRET baribir kerak).

import { runMatchArticles } from "@/lib/auto-article";
import { sendMorningPost } from "@/lib/morning-post";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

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

export async function GET(req: Request) {
  if (!authorized(req)) return Response.json({ error: "Ruxsat yo'q" }, { status: 401 });

  const started = Date.now();
  const force = new URL(req.url).searchParams.get("force") === "1";

  // AVVAL Telegram, keyin qolgan ishlar: avval maqolalar yozilgani uchun 60 soniyalik vaqt tugab, xabar ketmay qolardi.
  const post = await sendMorningPost(force);
  const articles = Date.now() - started < 30_000 ? await runMatchArticles({ maxNew: 1 }).catch(() => null) : null;

  return Response.json({ ...post, articles: articles ? articles.created.length : null }, { status: post.ok ? 200 : 500 });
}
