"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { USER_SESSION_COOKIE, verifyUserSession } from "@/lib/user-auth";
import { changePassword, getUserById, updateUserProfile, verifyPassword } from "@/lib/users";
import { kvDel, kvGet } from "@/lib/kv";
import { allow, TOO_MANY } from "@/lib/rate-limit";

export type FormState = { error: string | null; ok?: boolean };

async function requireUserId(): Promise<string> {
  const id = await verifyUserSession((await cookies()).get(USER_SESSION_COOKIE)?.value);
  if (!id) redirect("/kirish");
  return id;
}

export async function updateProfileAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = await requireUserId();
  const nickname = String(formData.get("nickname") ?? "").trim();
  const avatar = String(formData.get("avatar") ?? "");
  if (!nickname) return { error: "Ism bo'sh bo'lmasin." };

  // Avatar: bo'sh yoki faqat shu foydalanuvchining o'zi yuklagan rasm (/api/img/<id>) bo'lishi mumkin.
  const user = await getUserById(id);
  if (!user) redirect("/kirish");
  let newAvatar = user.avatar;
  if (avatar !== user.avatar) {
    if (avatar === "") {
      newAvatar = "";
    } else {
      const m = /^\/api\/img\/([a-z0-9]{8,32})$/.exec(avatar);
      const owner = m ? await kvGet(`img-owner:${m[1]}`, { fresh: true }).catch(() => null) : null;
      if (!m || owner !== id) return { error: "Avatar rasmi noto'g'ri. Rasmni qayta yuklang." };
      newAvatar = avatar;
    }
  }

  await updateUserProfile(id, { nickname, avatar: newAvatar });

  // Eski avatar rasmi endi kerak emas - bazadan o'chiramiz (joy tejash uchun).
  const old = /^\/api\/img\/([a-z0-9]{8,32})$/.exec(user.avatar);
  if (old && user.avatar !== newAvatar) {
    await kvDel(`img:${old[1]}`).catch(() => {});
    await kvDel(`img-owner:${old[1]}`).catch(() => {});
  }
  revalidatePath("/profil");
  return { error: null, ok: true };
}

export async function changePasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = await requireUserId();
  const current = String(formData.get("current") ?? "");
  const next = String(formData.get("next") ?? "");
  if (!(await allow("chpass", id, 5, 900))) return { error: TOO_MANY };
  if (next.length < 6) return { error: "Yangi parol kamida 6 belgidan iborat bo'lsin." };

  const user = await getUserById(id);
  if (!user || !(await verifyPassword(user, current))) {
    return { error: "Joriy parol noto'g'ri." };
  }
  await changePassword(id, next);
  return { error: null, ok: true };
}

export async function userLogoutAction() {
  (await cookies()).delete(USER_SESSION_COOKIE);
  redirect("/");
}
