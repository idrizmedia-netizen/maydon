import type { Metadata } from "next";
import Link from "next/link";
import { dateTashkent, formatDate } from "@/lib/format";
import { runDiagnostics } from "@/lib/diagnostics";
import { telegramHealth } from "@/lib/telegram-health";

export const metadata: Metadata = { title: "Diagnostika" };
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export default async function DiagnosticsPage({ searchParams }: { searchParams: Promise<{ sana?: string }> }) {
  const sp = await searchParams;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.sana ?? "") ? sp.sana! : dateTashkent(0);
  const [probes, checks] = await Promise.all([runDiagnostics(date), telegramHealth()]);

  return (
    <div>
      <section className="mb-8">
        <h2 className="mb-3 text-2xl font-extrabold tracking-tight">Telegram holati</h2>
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface text-sm">
          {checks.map((c) => (
            <li key={c.name} className="flex flex-wrap items-baseline gap-x-3 px-3 py-2">
              <span aria-label={c.ok ? "yaxshi" : "muammo"}>{c.ok ? "✅" : "❌"}</span>
              <b>{c.name}</b>
              <span className="text-muted">{c.note}</span>
            </li>
          ))}
        </ul>
      </section>
      <h1 className="mb-2 text-2xl font-extrabold tracking-tight">Manbalar diagnostikasi</h1>
      <p className="mb-5 max-w-3xl text-sm text-muted">
        Har bir tashqi manbaga haqiqiy so'rov yuborilib, natijasi ko'rsatiladi: <b>HTTP holati</b> (200 - yaxshi, 403 - ruxsat
        yo'q, 404 - topilmadi), <b>o'yinlar soni</b> ({formatDate(date)} sanasi uchun) va xato bo'lsa javob matni. «0 ta» har doim
        xato emas: u kuni o'yin bo'lmagan bo'lishi mumkin.
      </p>

      <form className="mb-6 flex flex-wrap items-end gap-3" method="get">
        <label className="text-sm font-semibold">
          Sana
          <input type="date" name="sana" defaultValue={date} className="ml-2 rounded border border-line bg-bg px-3 py-2" />
        </label>
        <button type="submit" className="rounded bg-ink px-4 py-2 text-sm font-bold text-bg">Tekshirish</button>
        <Link href="/admin/oyinlar" className="text-sm font-semibold text-muted underline underline-offset-4">← O'yinlar markazi</Link>
      </form>

      <div className="overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full min-w-[640px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-line bg-bg text-left text-xs font-bold uppercase tracking-wide text-muted">
              <th className="px-3 py-2.5">Manba</th>
              <th className="px-3 py-2.5">Holat</th>
              <th className="px-3 py-2.5">O'yinlar</th>
              <th className="px-3 py-2.5">Vaqt</th>
              <th className="px-3 py-2.5">Izoh</th>
            </tr>
          </thead>
          <tbody>
            {probes.map((p) => (
              <tr key={p.name} className="border-t border-line align-top">
                <td className="px-3 py-2.5 font-semibold">{p.name}</td>
                <td className="px-3 py-2.5">
                  <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-extrabold ${p.ok ? "bg-[#1B8A4B] text-white" : "bg-[#C93B3B] text-white"}`}>
                    {p.status ?? "xato"}
                  </span>
                </td>
                <td className="px-3 py-2.5 tabular-nums">{p.count ?? "—"}</td>
                <td className="px-3 py-2.5 tabular-nums text-muted">{p.ms} ms</td>
                <td className="px-3 py-2.5 text-xs text-muted">{p.note || (p.ok ? "ishlayapti" : "")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
