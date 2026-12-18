import type { Metadata } from "next";
import Link from "next/link";
import { RequestResetForm } from "@/components/ResetForms";

export const metadata: Metadata = { title: "Parolni tiklash" };

export default function ResetRequestPage() {
  return (
    <div className="mx-auto mt-4 max-w-sm">
      <h1 className="mb-1 text-2xl font-extrabold tracking-tight">Parolni tiklash</h1>
      <p className="mb-6 text-sm text-muted">
        Email manzilingizni yozing, parolni yangilash havolasini yuboramiz.{" "}
        <Link href="/kirish" className="text-accent underline underline-offset-4">Kirishga qaytish</Link>
      </p>
      <div className="rounded border border-line bg-surface p-5">
        <RequestResetForm />
      </div>
    </div>
  );
}
