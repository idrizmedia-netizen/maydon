"use server";

import { siteConfig } from "@/lib/config";
import { emailConfigured, sendEmail } from "@/lib/email";
import { createResetToken } from "@/lib/password-reset";
import { allow, clientIp, TOO_MANY } from "@/lib/rate-limit";
import { getUserByEmail, validEmail } from "@/lib/users";

export type ResetState = { error: string | null; sent?: boolean };

export async function requestResetAction(_prev: ResetState, formData: FormData): Promise<ResetState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!validEmail(email)) return { error: "Email noto'g'ri formatda." };
  if (!emailConfigured()) return { error: "Email xizmati hali sozlanmagan. Administrator bilan bog'laning." };

  // Suiiste'moldan himoya: bir IP'dan soatiga 5 ta, bir email'ga soatiga 3 ta so'rov.
  if (!(await allow("reset-ip", await clientIp(), 5, 3600)) || !(await allow("reset-email", email, 3, 3600))) return { error: TOO_MANY };

  // Email bor-yo'qligini oshkor qilmaymiz: har doim bir xil javob.
  const user = await getUserByEmail(email).catch(() => null);
  if (user) {
    const token = await createResetToken(user);
    if (token) {
      const link = `${siteConfig.url}/kirish/yangi?token=${encodeURIComponent(token)}`;
      const sent = await sendEmail(
        user.email,
        "Parolni tiklash | Maydon News",
        `<p>Salom, ${user.nickname.replace(/[<>&]/g, "")}!</p><p>Parolni tiklash uchun quyidagi tugmani bosing (havola 1 soat amal qiladi):</p><p><a href="${link}" style="display:inline-block;padding:12px 22px;background:#1B8A4B;color:#fff;border-radius:6px;text-decoration:none;font-weight:bold">Yangi parol o'rnatish</a></p><p>Agar siz so'ramagan bo'lsangiz, bu xatga e'tibor bermang.</p><p>${siteConfig.url}</p>`
      );
      // Xato sababini Vercel Logs'da ko'rish uchun (foydalanuvchiga ko'rsatilmaydi).
      if (!sent.ok) console.error("Parol tiklash xati yuborilmadi:", sent.error);
    }
  }
  return { error: null, sent: true };
}
