// Admin uchun: Telegram'ga yuboriladigan rasmlarni oldindan ko'rish (bazadagi ma'lumotlar bo'yicha).
//   /api/admin/oyinlar-rasm?kun=0                       - o'yinlar (0 = bugun, 1 = ertaga, 2 = 3-kun, 3 = 4-kun), ko'p rasm bo'lsa &qism=2
//   /api/admin/oyinlar-rasm?tur=natijalar&kun=-1        - natijalar (-1 = kecha, 0 = bugun)
//   ...&sport=tennis                                    - faqat bitta sport turi (futbol, tennis, mma, boks)
//   /api/admin/oyinlar-rasm?tur=jadval&liga=la-liga     - liga jadvali (to'purarlar va assistentlar bilan)

import { cookies } from "next/headers";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";
import { dateTashkent } from "@/lib/format";
import { gamesTitle, prepareGamesImages, renderGamesPng } from "@/lib/games-image";
import { channelLink } from "@/lib/telegram-games";
import { FOOTBALL_LEAGUES } from "@/lib/sports-api";
import { prepareLeagueImage, renderTablePng } from "@/lib/standings-image";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  // middleware'dan tashqari, bu yerda ham tekshiramiz
  if (!(await verifySession((await cookies()).get(SESSION_COOKIE)?.value))) {
    return Response.json({ error: "Ruxsat yo'q" }, { status: 401 });
  }
  const sp = new URL(req.url).searchParams;
  const tur = sp.get("tur");

  if (tur === "jadval") {
    const def = FOOTBALL_LEAGUES.find((l) => l.key === sp.get("liga"));
    if (!def) return Response.json({ error: "Liga topilmadi (liga=la-liga kabi)" }, { status: 400 });
    const prep = await prepareLeagueImage(def);
    if (!prep.ok) return Response.json({ error: prep.reason }, { status: 404 });
    const png = await renderTablePng(prep.data, channelLink());
    return new Response(png, { headers: { "Content-Type": "image/png", "Cache-Control": "no-store" } });
  }

  const kind = tur === "natijalar" ? "natijalar" : "oyinlar";
  const kun = Number(sp.get("kun") ?? "0");
  const offset = (kind === "natijalar" ? [-1, 0] : [0, 1, 2, 3]).includes(kun) ? kun : 0;
  const date = dateTashkent(offset);
  const sport = sp.get("sport") ?? "all"; // futbol | tennis | mma | boks | all

  const { parts, images } = await prepareGamesImages(date, kind, sport);
  const total = Math.max(parts.length, 1);
  const no = Math.min(Math.max(Number(sp.get("qism") ?? "1") || 1, 1), total);

  const png = await renderGamesPng({
    title: gamesTitle(offset, date, kind, sport),
    date,
    part: parts[no - 1] ?? null,
    partNo: no,
    partTotal: total,
    channelLink: channelLink(),
    images,
    kind,
  });
  return new Response(png, { headers: { "Content-Type": "image/png", "Cache-Control": "no-store" } });
}
