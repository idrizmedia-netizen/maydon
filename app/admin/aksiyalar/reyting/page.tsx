import type { Metadata } from "next";
import Link from "next/link";
import { formatShortDate, todayTashkent } from "@/lib/format";
import { getLeaderboard } from "@/lib/predictions";
import { getJoined, getPromos, isActive } from "@/lib/promos";
import { FOOTBALL_LEAGUES } from "@/lib/sports-api";
import { loadLeagueBundles } from "@/lib/team-data";

export const metadata: Metadata = { title: "Aksiya reytinglari" };
export const dynamic = "force-dynamic";

// Admin uchun: barcha aksiyalar reytingi bitta sahifada (har biri alohida jadval).
export default async function PromoRankingsPage() {
  const [promos, bundles] = await Promise.all([getPromos(), loadLeagueBundles()]);
  const today = todayTashkent();
  const data = await Promise.all(
    promos.map(async (p) => {
      const joined = await getJoined(p.id);
      const leaders = joined.length ? await getLeaderboard(bundles, { promos, promo: p, onlyUsers: joined, limit: 200 }) : [];
      return { p, joined: joined.length, leaders };
    })
  );

  return (
    <div className="max-w-4xl">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-extrabold tracking-tight">Aksiya reytinglari</h1>
        <Link href="/admin/aksiyalar" className="text-sm font-bold text-accent hover:underline">
          ← Aksiyalarga qaytish
        </Link>
      </div>
      {data.length === 0 && <p className="rounded border border-line bg-surface p-4 text-muted">Hali aksiya yo'q.</p>}
      <div className="space-y-8">
        {data.map(({ p, joined, leaders }) => (
          <section key={p.id} className="rounded-xl border border-line bg-surface p-4">
            <h2 className="text-lg font-extrabold">
              {p.title} <span className="text-accent">x{p.multiplier}</span>{" "}
              <span className="ml-1 rounded-full bg-bg px-2 py-0.5 text-xs">{isActive(p, today) ? "davom etmoqda" : p.to < today ? "tugagan" : "boshlanmagan"}</span>
            </h2>
            <p className="mt-1 text-sm text-muted">
              {formatShortDate(p.from)} – {formatShortDate(p.to)} · {p.league === "all" ? "barcha musobaqalar" : FOOTBALL_LEAGUES.find((l) => l.key === p.league)?.label ?? p.league} · qo'shilganlar:{" "}
              <b className="text-ink">{joined}</b>
              {p.minScore ? ` · minimal bal: ${p.minScore}` : ""}
              {p.maxScore ? ` · maksimal bal: ${p.maxScore}` : ""}
            </p>
            {leaders.length === 0 ? (
              <p className="mt-3 text-sm text-muted">Hali ochko to'plagan ishtirokchi yo'q.</p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[420px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-line text-left text-xs font-bold uppercase tracking-wide text-muted">
                      <th className="py-2 pr-2">#</th>
                      <th className="py-2">Ishtirokchi</th>
                      <th className="py-2 text-center">Aniq</th>
                      <th className="py-2 text-center">O'yinlar</th>
                      <th className="py-2 text-right">Ochko</th>
                      <th className="py-2 pl-3">Holat</th>
                    </tr>
                  </thead>
                  <tbody>
                    {leaders.map((l, i) => {
                      const max = p.maxScore && l.points >= p.maxScore;
                      const min = p.minScore && l.points >= p.minScore;
                      return (
                        <tr key={l.userId} className={`border-b border-line last:border-0 ${max ? "bg-[#1B8A4B]/10" : ""}`}>
                          <td className="py-2 pr-2 font-bold">{i + 1}</td>
                          <td className="py-2 font-semibold">{l.nickname}</td>
                          <td className="py-2 text-center">{l.exact}</td>
                          <td className="py-2 text-center">{l.settled}</td>
                          <td className="py-2 text-right font-extrabold">{l.points}</td>
                          <td className="py-2 pl-3 text-xs font-bold">
                            {max ? <span className="text-[#1B8A4B]">🏆 maksimalga yetdi</span> : min ? <span className="text-[#2B6CB0]">✅ minimaldan o'tdi</span> : <span className="text-muted">—</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
