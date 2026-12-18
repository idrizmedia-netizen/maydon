import type { Metadata } from "next";
import Link from "next/link";
import { NewPasswordForm } from "@/components/ResetForms";
import { verifyResetToken } from "@/lib/password-reset";

export const metadata: Metadata = { title: "Yangi parol", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function NewPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const user = await verifyResetToken(token).catch(() => null);
  return (
    <div className="mx-auto mt-4 max-w-sm">
      <h1 className="mb-1 text-2xl font-extrabold tracking-tight">Yangi parol</h1>
      {user ? (
        <>
          <p className="mb-6 text-sm text-muted">{user.email} uchun yangi parol kiriting.</p>
          <div className="rounded border border-line bg-surface p-5">
            <NewPasswordForm token={token} />
          </div>
        </>
      ) : (
        <p className="mt-4 rounded border border-[#C93B3B] px-3 py-3 text-sm text-[#C93B3B]">
          Havola eskirgan yoki noto'g'ri.{" "}
          <Link href="/kirish/tiklash" className="underline underline-offset-4">Qaytadan so'rang</Link>.
        </p>
      )}
    </div>
  );
}
