// Kunlik avtomatik yangilash (Vercel Cron, vercel.json'da sozlangan).
// 1 ta so'rov bilan barcha football-data ligalarining oxirgi 3 kun va kelgusi 7 kundagi o'yinlari
// (natijalar arxivi uchun) + har liga jadvali uchun 1 tadan so'rov = jami 7 so'rov (limit: 10/daqiqa).
//
// Xavfsizlik: faqat `Authorization: Bearer <CRON_SECRET>` bilan chaqiriladi. Vercel'da CRON_SECRET
// o'zgaruvchisini qo'shsangiz, Vercel cron so'rovlariga bu sarlavhani o'zi qo'shadi.

import { revalidatePath, revalidateTag } from "next/cache";
import { dateTashkent } from "@/lib/format";
import { fetchLeagueStandings, fetchRecentMatchesAllLeagues } from "@/lib/football-data";
import { saveStandings, upsertMatches } from "@/lib/league-store";
import { FOOTBALL_LEAGUES } from "@/lib/sports-api";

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

  const report: Record<string, string> = {};

  const recent = await fetchRecentMatchesAllLeagues(dateTashkent(-3), dateTashkent(7));
  if (recent.ok) {
    for (const [key, matches] of Object.entries(recent.byLeague)) {
      await upsertMatches(key, matches).catch(() => {});
      report[`${key}:matches`] = String(matches.length);
    }
  } else {
    report["matches"] = `xato: ${recent.reason}`;
  }

  for (const def of FOOTBALL_LEAGUES.filter((l) => l.footballDataCode)) {
    const st = await fetchLeagueStandings(def);
    if (st.ok) {
      await saveStandings(def.key, st.tables, st.emblem).catch(() => {});
      report[`${def.key}:table`] = "ok";
    } else {
      report[`${def.key}:table`] = `xato: ${st.reason}`;
    }
  }

  revalidateTag("kv");
  revalidatePath("/oyinlar", "layout");
  return Response.json({ ok: true, report });
}
