"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";
import { addPromo, deletePromo, updatePromo } from "@/lib/promos";
import { FOOTBALL_LEAGUES } from "@/lib/sports-api";

async function requireAdmin() {
  if (!(await verifySession((await cookies()).get(SESSION_COOKIE)?.value))) redirect("/admin/login");
}

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

function parsePromo(formData: FormData, back: string) {
  const title = String(formData.get("title") ?? "").trim().slice(0, 80);
  const desc = String(formData.get("desc") ?? "").trim().slice(0, 240);
  const prize = String(formData.get("prize") ?? "").trim().slice(0, 160);
  const rules = String(formData.get("rules") ?? "").trim().slice(0, 4000);
  const file = String(formData.get("file") ?? "").trim();
  const num = (k: string) => {
    const n = Math.floor(Number(formData.get(k)));
    return Number.isFinite(n) && n > 0 && n <= 100000 ? n : undefined;
  };
  const minScore = num("minScore");
  const maxScore = num("maxScore");
  const multiplier = Number(formData.get("multiplier"));
  const league = String(formData.get("league") ?? "all");
  const from = String(formData.get("from") ?? "");
  const to = String(formData.get("to") ?? "");
  if (!title || ![1.5, 2, 3].includes(multiplier) || !isDate(from) || !isDate(to) || to < from) redirect(back);
  if (league !== "all" && !FOOTBALL_LEAGUES.some((l) => l.key === league)) redirect(back);
  if (minScore && maxScore && minScore > maxScore) redirect(back);
  if (file && !/^https:\/\/\S+$/.test(file)) redirect(back);
  return { title, desc, prize, rules, file, minScore, maxScore, multiplier, league, from, to };
}

export async function addPromoAction(formData: FormData) {
  await requireAdmin();
  await addPromo(parsePromo(formData, "/admin/aksiyalar?natija=xato"));
  revalidatePath("/hisobni-top");
  redirect("/admin/aksiyalar?natija=ok");
}

export async function updatePromoAction(id: string, formData: FormData) {
  await requireAdmin();
  const ok = await updatePromo(id, parsePromo(formData, `/admin/aksiyalar?tahrir=${encodeURIComponent(id)}&natija=xato`));
  revalidatePath("/hisobni-top");
  redirect(`/admin/aksiyalar?natija=${ok ? "yangilandi" : "xato"}`);
}

export async function deletePromoAction(id: string) {
  await requireAdmin();
  await deletePromo(id);
  revalidatePath("/hisobni-top");
  redirect("/admin/aksiyalar?natija=ochirildi");
}
