"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";
import { addPromo, deletePromo } from "@/lib/promos";
import { FOOTBALL_LEAGUES } from "@/lib/sports-api";

async function requireAdmin() {
  if (!(await verifySession((await cookies()).get(SESSION_COOKIE)?.value))) redirect("/admin/login");
}

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

export async function addPromoAction(formData: FormData) {
  await requireAdmin();
  const title = String(formData.get("title") ?? "").trim().slice(0, 80);
  const desc = String(formData.get("desc") ?? "").trim().slice(0, 240);
  const prize = String(formData.get("prize") ?? "").trim().slice(0, 160);
  const multiplier = Number(formData.get("multiplier"));
  const league = String(formData.get("league") ?? "all");
  const from = String(formData.get("from") ?? "");
  const to = String(formData.get("to") ?? "");
  if (!title || ![1.5, 2, 3].includes(multiplier) || !isDate(from) || !isDate(to) || to < from) redirect("/admin/aksiyalar?natija=xato");
  if (league !== "all" && !FOOTBALL_LEAGUES.some((l) => l.key === league)) redirect("/admin/aksiyalar?natija=xato");
  await addPromo({ title, desc, prize, multiplier, league, from, to });
  revalidatePath("/hisobni-top");
  redirect("/admin/aksiyalar?natija=ok");
}

export async function deletePromoAction(id: string) {
  await requireAdmin();
  await deletePromo(id);
  revalidatePath("/hisobni-top");
  redirect("/admin/aksiyalar?natija=ochirildi");
}
