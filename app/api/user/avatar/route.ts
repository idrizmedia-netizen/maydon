import { cookies } from "next/headers";
import { USER_SESSION_COOKIE, verifyUserSession } from "@/lib/user-auth";
import { kvSet, NOT_CONFIGURED } from "@/lib/kv";
import { allow } from "@/lib/rate-limit";

const MAX_DATA_URL = 900_000;

export async function POST(req: Request) {
  const token = (await cookies()).get(USER_SESSION_COOKIE)?.value;
  const userId = await verifyUserSession(token);
  if (!userId) return Response.json({ error: "Ruxsat yo'q" }, { status: 401 });

  // Bazani rasmlar bilan to'ldirib yuborishning oldini olish: soatiga 5 ta, kuniga 15 ta.
  if (!(await allow("avatar-h", userId, 5, 3600)) || !(await allow("avatar-d", userId, 15, 86400))) {
    return Response.json({ error: "Juda ko'p rasm yuklandi. Keyinroq urinib ko'ring." }, { status: 429 });
  }

  let dataUrl = "";
  try {
    const body = (await req.json()) as { dataUrl?: unknown };
    dataUrl = String(body.dataUrl ?? "");
  } catch {
    return Response.json({ error: "So'rov noto'g'ri" }, { status: 400 });
  }

  if (dataUrl.length > MAX_DATA_URL) {
    return Response.json({ error: "Rasm juda katta" }, { status: 413 });
  }
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!match) {
    return Response.json({ error: "Faqat JPG, PNG yoki WebP rasm mumkin" }, { status: 400 });
  }

  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  try {
    await kvSet(`img:${id}`, JSON.stringify({ type: match[1], data: match[2] }));
    // Rasm egasi: profilda faqat o'zi yuklagan rasmni avatar qilib qo'yish mumkin.
    await kvSet(`img-owner:${id}`, userId);
  } catch (e) {
    const msg = e instanceof Error && e.message === NOT_CONFIGURED ? "Ma'lumotlar bazasi ulanmagan" : "Rasmni saqlab bo'lmadi";
    return Response.json({ error: msg }, { status: 500 });
  }
  return Response.json({ url: `/api/img/${id}` });
}
