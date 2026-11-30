"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";
import { kvScan } from "@/lib/kv";
import { migrateCommentsFor, migrateUserCommentsFor } from "@/lib/comments";
import { migrateGamesFor } from "@/lib/games";
import { getAdminArticles } from "@/lib/articles";

async function requireAdmin() {
  if (!(await verifySession((await cookies()).get(SESSION_COOKIE)?.value))) redirect("/admin/login");
}

// Eski formatdagi (butun ro'yxat bitta JSON) yozuvlarni yangi formatga bir martada ko'chiradi.
// Bir necha marta bossa ham xavfsiz: ko'chirilgan eski kalitlar o'chiriladi, qayta ko'chirish bo'lmaydi.
export async function migrateAllAction() {
  await requireAdmin();
  let moved = 0;
  try {
    // Maqolalar indeksi + matnsiz yozuvlar (getAdminArticles ikkalasini ham ko'chiradi)
    await getAdminArticles();

    // Izohlar: `comments:<slug>` (yangi `comments:h:<slug>` ni o'tkazib yuboramiz)
    for (const key of await kvScan("comments:*")) {
      if (key.startsWith("comments:h:")) continue;
      if (await migrateCommentsFor(key.slice("comments:".length))) moved++;
    }
    for (const key of await kvScan("user-comments:*")) {
      if (key.startsWith("user-comments:h:")) continue;
      if (await migrateUserCommentsFor(key.slice("user-comments:".length))) moved++;
    }
    for (const key of await kvScan("games:*")) {
      if (key.startsWith("games:h:")) continue;
      if (await migrateGamesFor(key.slice("games:".length))) moved++;
    }
  } catch {
    redirect("/admin/migratsiya?natija=xato");
  }
  revalidateTag("kv");
  revalidatePath("/", "layout");
  redirect(`/admin/migratsiya?natija=ok&soni=${moved}`);
}
