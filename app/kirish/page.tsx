import type { Metadata } from "next";
import Link from "next/link";
import UserLoginForm from "@/components/UserLoginForm";

export const metadata: Metadata = { title: "Kirish" };

export default async function UserLoginPage({ searchParams }: { searchParams: Promise<{ tiklandi?: string }> }) {
  const sp = await searchParams;
  return (
    <div className="mx-auto mt-4 max-w-sm">
      <h1 className="mb-1 text-2xl font-extrabold tracking-tight">Kirish</h1>
      <p className="mb-6 text-sm text-muted">
        Hisobingiz yo'qmi?{" "}
        <Link href="/royxat" className="text-accent underline underline-offset-4">
          Ro'yxatdan o'ting
        </Link>
      </p>
      {sp.tiklandi && (
        <p role="status" className="mb-4 rounded border border-[#1B8A4B] px-3 py-2 text-sm text-[#1B8A4B]">
          Parol yangilandi. Yangi parol bilan kiring.
        </p>
      )}
      <div className="rounded border border-line bg-surface p-5">
        <UserLoginForm />
      </div>
      <p className="mt-4 text-sm">
        <Link href="/kirish/tiklash" className="text-accent underline underline-offset-4">
          Parolni unutdingizmi?
        </Link>
      </p>
    </div>
  );
}
