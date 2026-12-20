"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { USER_SESSION_COOKIE, verifyUserSession } from "@/lib/user-auth";
import { allow } from "@/lib/rate-limit";
import { findMatch, isOpen, parseScore, savePrediction } from "@/lib/predictions";
import { loadLeagueBundles } from "@/lib/team-data";

// Bitta o'yin uchun hisobni saqlaydi/yangilaydi. Faqat kirgan foydalanuvchi, faqat o'yin boshlanishidan oldin.
export async function savePredictionAction(matchId: string, formData: FormData) {
  const userId = await verifyUserSession((await cookies()).get(USER_SESSION_COOKIE)?.value);
  if (!userId) redirect("/kirish");
  if (!/^[A-Za-z0-9-]{1,40}$/.test(matchId)) return;
  if (!(await allow("pred", userId, 60, 600))) redirect("/hisobni-top?xato=limit");

  const a = parseScore(formData.get("s1"));
  const b = parseScore(formData.get("s2"));
  if (a === null || b === null) redirect(`/hisobni-top?xato=hisob#m-${matchId}`);

  const found = findMatch(await loadLeagueBundles(), matchId);
  if (!found || !isOpen(found.match)) redirect(`/hisobni-top?xato=yopiq#m-${matchId}`);

  await savePrediction(userId, matchId, found.league, a, b);
  revalidatePath("/hisobni-top");
  redirect(`/hisobni-top?saved=${matchId}#m-${matchId}`);
}
