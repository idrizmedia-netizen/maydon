"use client";

import { useActionState } from "react";
import { requestResetAction, type ResetState } from "@/app/kirish/tiklash/actions";
import { setNewPasswordAction, type NewPassState } from "@/app/kirish/yangi/actions";

const input = "w-full rounded border border-line bg-bg px-3 py-2";
const btn = "w-full rounded bg-ink px-4 py-2.5 font-bold text-white disabled:opacity-60";
const err = "rounded border border-[#C93B3B] px-3 py-2 text-sm text-[#C93B3B]";

export function RequestResetForm() {
  const [state, action, pending] = useActionState<ResetState, FormData>(requestResetAction, { error: null });
  if (state.sent) {
    return (
      <p role="status" className="rounded border border-[#1B8A4B] px-3 py-3 text-sm text-[#1B8A4B]">
        Agar bu email ro'yxatdan o'tgan bo'lsa, parolni tiklash havolasi yuborildi. Pochtangizni (va "Spam" papkasini) tekshiring. Havola 1 soat amal qiladi.
      </p>
    );
  }
  return (
    <form action={action} className="space-y-4">
      {state.error && <p role="alert" className={err}>{state.error}</p>}
      <div>
        <label htmlFor="email" className="mb-1 block text-sm font-semibold">Email</label>
        <input id="email" name="email" type="email" required autoComplete="email" className={input} />
      </div>
      <button type="submit" disabled={pending} className={btn}>{pending ? "Yuborilmoqda..." : "Havola yuborish"}</button>
    </form>
  );
}

export function NewPasswordForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<NewPassState, FormData>(setNewPasswordAction, { error: null });
  return (
    <form action={action} className="space-y-4">
      {state.error && <p role="alert" className={err}>{state.error}</p>}
      <input type="hidden" name="token" value={token} />
      <div>
        <label htmlFor="password" className="mb-1 block text-sm font-semibold">Yangi parol</label>
        <input id="password" name="password" type="password" required minLength={6} autoComplete="new-password" className={input} />
      </div>
      <div>
        <label htmlFor="again" className="mb-1 block text-sm font-semibold">Yangi parolni takrorlang</label>
        <input id="again" name="again" type="password" required minLength={6} autoComplete="new-password" className={input} />
      </div>
      <button type="submit" disabled={pending} className={btn}>{pending ? "Saqlanmoqda..." : "Parolni saqlash"}</button>
    </form>
  );
}
