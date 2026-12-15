// Har kuni ertalab (Toshkent 08:00) Telegram kanalga "Bugungi o'yinlar" rasmini o'zi yuboradi.
// vercel.json'dagi cron shu manzilni chaqiradi.
//
// Xavfsizlik: faqat `Authorization: Bearer <CRON_SECRET>` bilan chaqiriladi (Vercel'da CRON_SECRET qo'shsangiz,
// cron so'rovlariga bu sarlavhani o'zi qo'shadi). Bir kunda ikki marta yuborilmasligi uchun qulf bor.
// Bugun o'yin bo'lmasa, hech narsa yuborilmaydi.
//
// Qo'lda tekshirish: ?force=1 qulfni e'tiborga olmaydi (CRON_SECRET baribir kerak).

import { dateTashkent } from "@/lib/format";
import { kvIncrEx } from "@/lib/kv";
import { postGamesToTelegram } from "@/lib/telegram-games";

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

  const force = new URL(req.url).searchParams.get("force") === "1";
  const date = dateTashkent(0);

  // Bir kunda bir marta: Vercel cron ba'zan so'rovni qayta yuborishi mumkin.
  if (!force) {
    const n = await kvIncrEx(`tg:auto:oyinlar:${date}`, 20 * 3600).catch(() => 1);
    if (n > 1) return Response.json({ ok: true, skipped: "bugun allaqachon yuborilgan", date });
  }

  const res = await postGamesToTelegram([0], "oyinlar");
  return Response.json({ ...res, date }, { status: res.ok ? 200 : 500 });
}
