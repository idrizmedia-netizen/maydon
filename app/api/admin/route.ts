// Admin uchun: Telegram'ga yuboriladigan o'yinlar rasmini oldindan ko'rish (bazadagi o'yinlar bo'yicha).
// /api/admin/oyinlar-rasm?kun=0  (0 = bugun, 1 = ertaga, 2 = 3-kun, 3 = 4-kun), ko'p rasm bo'lsa &qism=2

import { cookies } from "next/headers";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";
import { dateTashkent } from "@/lib/format";
import { getGames } from "@/lib/games";
import { buildParts, gamesTitle, renderGamesImage } from "@/lib/games-image";
import { channelLink } from "@/lib/telegram-games";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  // middleware'dan tashqari, bu yerda ham tekshiramiz
  if (!(await verifySession((await cookies()).get(SESSION_COOKIE)?.value))) {
    return Response.json({ error: "Ruxsat yo'q" }, { status: 401 });
  }
  const sp = new URL(req.url).searchParams;
  const kun = Number(sp.get("kun") ?? "0");
  const offset = [0, 1, 2, 3].includes(kun) ? kun : 0;
  const date = dateTashkent(offset);

  const parts = buildParts(await getGames(date));
  const total = Math.max(parts.length, 1);
  const no = Math.min(Math.max(Number(sp.get("qism") ?? "1") || 1, 1), total);

  const img = await renderGamesImage({
    title: gamesTitle(offset, date),
    date,
    part: parts[no - 1] ?? null,
    partNo: no,
    partTotal: total,
    channelLink: channelLink(),
  });
  img.headers.set("Cache-Control", "no-store");
  return img;
}
