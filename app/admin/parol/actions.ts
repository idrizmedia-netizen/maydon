"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";
import { changePassword, getUserByEmail, validEmail } from "@/lib/users";

// Faqat tizimga kirgan admin: foydalanuvchi (fikr yozuvchi) parolini yangisiga almashtiradi.
export async function resetUserPasswordAction(formData: FormData) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!(await verifySession(token))) redirect("/admin/login");

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!validEmail(email)) redirect("/admin/parol?natija=email");
  if (password.length < 8) redirect("/admin/parol?natija=qisqa");

  const user = await getUserByEmail(email).catch(() => null);
  if (!user) redirect("/admin/parol?natija=topilmadi");

  await changePassword(user.id, password);
  redirect("/admin/parol?natija=ok");
}
