// Tezkor yangilash: barcha musobaqalarning o'yinlari, natijalari, jadvallari; tugagan o'yinlar uchun maqola va Telegram natijasi;
// boshlanayotgan o'yinlar uchun asosiy tarkiblar. Tashrifchi bo'lmasa ham sayt o'zi yangilanib turishi uchun
// tashqi bepul "pinger" har 5 daqiqada shu manzilni chaqiradi (cron-job.org yoki UptimeRobot).
//
// Chaqirish:   GET https://<sayt>/api/cron/tezkor
//   sarlavha:  Authorization: Bearer <CRON_SECRET>      (cron-job.org)
//   yoki:      ...?key=<CRON_SECRET>                    (sarlavha qo'ya olmaydigan xizmatlar, masalan UptimeRobot)
// Har bir manba o'z chastotasida yangilanadi (lib/auto-sync.ts); ko'p chaqirsangiz ham ortiqcha so'rov ketmaydi.

import { after } from "next/server";
import { runAiAuto } from "@/lib/ai-post";
import { runAutoSync } from "@/lib/auto-sync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "CRON_SECRET sozlanmagan" }, { status: 500 });
  const url = new URL(req.url);
  const header = req.headers.get("authorization") ?? "";
  const ok = same(header, `Bearer ${secret}`) || same(url.searchParams.get("key") ?? "", secret);
  if (!ok) return Response.json({ error: "Ruxsat yo'q" }, { status: 401 });

  // Pinger xizmatlari (cron-job.org) 30 soniyadan uzoq javobni xato deb hisoblaydi va vazifani o'chirib qo'yishi mumkin.
  // Shuning uchun darrov javob beramiz, ish javobdan keyin davom etadi. Tekshirish uchun: ?wait=1
  after(() => runAiAuto().catch((e) => console.error("ai-auto:", e)));
  if (url.searchParams.get("wait") === "1") {
    const started = Date.now();
    await runAutoSync();
    return Response.json({ ok: true, ms: Date.now() - started, at: new Date().toISOString() });
  }
  after(() => runAutoSync().catch((e) => console.error("tezkor:", e)));
  return Response.json({ ok: true, started: true, at: new Date().toISOString() });
}
