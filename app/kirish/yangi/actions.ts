"use server";

import { redirect } from "next/navigation";
import { verifyResetToken } from "@/lib/password-reset";
import { allow, clientIp, TOO_MANY } from "@/lib/rate-limit";
import { changePassword } from "@/lib/users";

export type NewPassState = { error: string | null };

export async function setNewPasswordAction(_prev: NewPassState, formData: FormData): Promise<NewPassState> {
  const token = String(formData.get("token") ?? "");
  const password = String(formData.get("password") ?? "");
  const again = String(formData.get("again") ?? "");
  if (!(await allow("newpass-ip", await clientIp(), 10, 3600))) return { error: TOO_MANY };
  if (password.length < 6) return { error: "Parol kamida 6 belgidan iborat bo'lishi kerak." };
  if (password !== again) return { error: "Ikkala parol bir xil emas." };

  const user = await verifyResetToken(token);
  if (!user) return { error: "Havola eskirgan yoki allaqachon ishlatilgan. Qaytadan so'rang." };

  await changePassword(user.id, password);
  redirect("/kirish?tiklandi=1");
}
