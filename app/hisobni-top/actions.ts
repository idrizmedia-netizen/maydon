"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { USER_SESSION_COOKIE, verifyUserSession } from "@/lib/user-auth";
import { allow } from "@/lib/rate-limit";
import { findMatch, isOpen, parseScore, savePrediction } from "@/lib/predictions";
import { loadAllBundles } from "@/lib/team-data";
import { getPromos, joinPromo } from "@/lib/promos";
import { todayTashkent } from "@/lib/format";

// Bitta o'yin uchun hisobni saqlaydi/yangilaydi. Faqat kirgan foydalanuvchi, faqat o'yin boshlanishidan oldin.
export async function savePredictionAction(matchId: string, formData: FormData) {
  const userId = await verifyUserSession((await cookies()).get(USER_SESSION_COOKIE)?.value);
  if (!userId) redirect("/kirish");
  // ESPN musobaqalari raqami uzun va ":" bilan: "o:europa-league:2026-12-26:jamoa1-jamoa2"
  if (!/^[A-Za-z0-9:-]{1,160}$/.test(matchId)) redirect("/hisobni-top?xato=aniqlanmadi");
  if (!(await allow("pred", userId, 60, 600))) redirect("/hisobni-top?xato=limit");

  const a = parseScore(formData.get("s1"));
  const b = parseScore(formData.get("s2"));
  if (a === null || b === null) redirect(`/hisobni-top?xato=hisob#m-${matchId}`);

  const found = findMatch(await loadAllBundles(), matchId);
  if (!found || !isOpen(found.match)) redirect(`/hisobni-top?xato=yopiq#m-${matchId}`);

  await savePrediction(userId, matchId, found.league, a, b);
  revalidatePath("/hisobni-top");
  redirect(`/hisobni-top?saved=${matchId}#m-${matchId}`);
}

// Aksiyaga qo'shilish: faqat kirgan foydalanuvchi, tugamagan aksiyaga, shartlar bilan tanishgach.
export async function joinPromoAction(promoId: string, formData: FormData) {
  const userId = await verifyUserSession((await cookies()).get(USER_SESSION_COOKIE)?.value);
  if (!userId) redirect("/kirish");
  const back = `/hisobni-top?tab=reyting&davr=aksiya&id=${encodeURIComponent(promoId)}`;
  if (formData.get("agree") !== "1") redirect(`${back}&xato=shart`);
  if (!(await allow("promo-join", userId, 20, 600))) redirect("/hisobni-top?xato=limit");
  const promo = (await getPromos()).find((p) => p.id === promoId);
  if (!promo || promo.to < todayTashkent()) redirect("/hisobni-top?xato=aksiya");
  await joinPromo(promoId, userId);
  revalidatePath("/hisobni-top");
  redirect(`${back}&qoshildi=1`);
}
