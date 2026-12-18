import type { Metadata } from "next";
import { resetUserPasswordAction } from "./actions";

export const metadata: Metadata = { title: "Foydalanuvchi parolini tiklash" };
export const dynamic = "force-dynamic";

const MESSAGES: Record<string, { ok: boolean; text: string }> = {
  ok: { ok: true, text: "Parol almashtirildi. Endi /kirish sahifasida yangi parol bilan kiring." },
  email: { ok: false, text: "Email noto'g'ri yozilgan." },
  qisqa: { ok: false, text: "Yangi parol kamida 8 belgi bo'lsin." },
  topilmadi: { ok: false, text: "Bu email bilan ro'yxatdan o'tgan foydalanuvchi topilmadi." },
};

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ natija?: string }> }) {
  const sp = await searchParams;
  const msg = sp.natija ? MESSAGES[sp.natija] : undefined;
  return (
    <div className="max-w-md">
      <h1 className="mb-3 text-2xl font-extrabold tracking-tight">Foydalanuvchi parolini tiklash</h1>
      <p className="mb-4 text-muted">
        Eski parolni ko'rib bo'lmaydi (u shifrlangan holda saqlanadi). Shu yerda email va yangi parol yozing: parol almashadi.
      </p>
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={`mb-4 rounded border px-4 py-3 text-sm font-semibold ${msg.ok ? "border-[#1B8A4B] text-[#1B8A4B]" : "border-[#C93B3B] text-[#C93B3B]"}`}>
          {msg.text}
        </p>
      )}
      <form action={resetUserPasswordAction} className="space-y-4">
        <label className="block text-sm font-bold">
          Email
          <input name="email" type="email" required autoComplete="off" className="mt-1 w-full rounded border border-line bg-surface px-3 py-2.5" />
        </label>
        <label className="block text-sm font-bold">
          Yangi parol (kamida 8 belgi)
          <input name="password" type="text" required minLength={8} autoComplete="off" className="mt-1 w-full rounded border border-line bg-surface px-3 py-2.5" />
        </label>
        <button type="submit" className="rounded bg-ink px-4 py-2.5 font-bold text-bg">
          Parolni almashtirish
        </button>
      </form>
    </div>
  );
}
