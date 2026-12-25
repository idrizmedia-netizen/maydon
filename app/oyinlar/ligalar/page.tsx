import type { Metadata } from "next";
import Link from "next/link";
import LeagueBadge from "@/components/LeagueBadge";
import MatchRow from "@/components/MatchRow";
import { getMatchDayGames } from "@/lib/games";
import { getLeagueLogos } from "@/lib/league-store";
import { matchDayToday } from "@/lib/format";
import { FOOTBALL_LEAGUES, GAME_CENTER_ITEMS } from "@/lib/sports-api";
import { scheduleAutoSync } from "@/lib/auto-sync";

export const metadata: Metadata = {
  title: "Musobaqalar",
  description: "Maydon News qamrab oladigan musobaqalar: liga jadvallari, natijalar va bugungi o'yinlar.",
  alternates: { canonical: "/oyinlar/ligalar" },
};
export const dynamic = "force-dynamic";
export const maxDuration = 60; // avtomatik yangilash javobdan keyin ishlaydi

export default async function LeaguesPage() {
  scheduleAutoSync();
  const todayGames = await getMatchDayGames(matchDayToday()).catch(() => []);
  const logos = await getLeagueLogos().catch(() => ({} as Record<string, string>));

  const rows = GAME_CENTER_ITEMS.map((item) => {
    const def = FOOTBALL_LEAGUES.find((l) => l.label === item.label);
    const games = todayGames.filter((g) => g.league === item.filter || g.category === item.filter);
    return {
      ...item,
      logo: def ? logos[def.key] ?? null : item.logo ?? null,
      href: def ? `/oyinlar/ligalar/${def.key}` : `/oyinlar?liga=${encodeURIComponent(item.filter)}`,
      hint: def ? "Jadval · natijalar · o'yinlar" : "Bugungi o'yinlar",
      games,
      live: games.filter((g) => g.status === "jonli").length,
    };
  });
  const liveGames = todayGames.filter((g) => g.status === "jonli");

  // Mamlakat bo'yicha guruhlash (tartib: O'zbekiston, Yevropa kuboklari, top chempionatlar, qolganlari alifbo bo'yicha)
  const ORDER = ["O'zbekiston", "Yevropa", "Angliya", "Ispaniya", "Italiya", "Germaniya", "Fransiya", "Turkiya", "Portugaliya", "Niderlandiya", "Saudiya Arabistoni", "Braziliya", "AQSh", "Osiyo", "Jahon", "Yoshlar", "Yoshlar (U-23)"];
  const byCountry = new Map<string, typeof rows>();
  for (const r of rows) byCountry.set(r.sub, [...(byCountry.get(r.sub) ?? []), r]);
  const countries = [...byCountry.entries()]
    .map(([name, items]) => ({ name: name === "Yevropa" ? "Yevropa kuboklari" : name, raw: name, items, live: items.reduce((n, r) => n + r.live, 0) }))
    .sort((a, b) => {
      const ia = ORDER.indexOf(a.raw), ib = ORDER.indexOf(b.raw);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.name.localeCompare(b.name);
    });
  const POPULAR = ["Chempionlar Ligasi", "Yevropa Ligasi", "Premier Liga", "Seriya A", "La Liga", "Bundesliga", "Ligue 1", "Superliga"];
  const popular = POPULAR.map((p) => rows.find((r) => r.label.includes(p))).filter((r): r is (typeof rows)[number] => !!r);

  function LeagueCard({ row }: { row: (typeof rows)[number] }) {
    return (
      <Link
        href={row.href}
        className="group flex items-center gap-4 rounded-xl border border-line bg-surface p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
      >
        <LeagueBadge short={row.short} color={row.color} logo={row.logo} size="lg" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base font-extrabold tracking-tight">{row.label}</span>
          <span className="mt-0.5 block truncate text-sm text-muted">{row.sub}</span>
          <span className="mt-1 block truncate text-xs font-semibold text-accent">{row.hint}</span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1.5">
          {row.live > 0 ? (
            <span className="flex items-center gap-1.5 rounded-full bg-[#C93B3B]/10 px-2.5 py-1 text-xs font-bold text-[#C93B3B]">
              <span className="relative flex h-2 w-2" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#C93B3B] opacity-60" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#C93B3B]" />
              </span>
              {row.live} jonli
            </span>
          ) : row.games.length > 0 ? (
            <span className="rounded-full bg-bg px-2.5 py-1 text-xs font-bold text-muted">bugun {row.games.length}</span>
          ) : null}
          <span className="text-muted transition-transform group-hover:translate-x-0.5" aria-hidden="true">→</span>
        </span>
      </Link>
    );
  }

  return (
    <div>
      <header className="mb-8 border-b border-line pb-6">
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Barcha musobaqalar</h1>
        <p className="mt-2 max-w-2xl text-muted">
          Mamlakat yoki hududni tanlang: chempionatlar, kuboklar va xalqaro turnirlar. Har birida jadval, natijalar va kelgusi o'yinlar.
        </p>
        <div className="mt-4">
          <Link href="/oyinlar" className="inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink">
            <span aria-hidden="true">←</span> O'yinlar markaziga qaytish
          </Link>
        </div>
      </header>

      {liveGames.length > 0 && (
        <section aria-labelledby="hozir-jonli" className="mb-10">
          <h2 id="hozir-jonli" className="mb-3 flex items-center gap-2 text-sm font-extrabold uppercase tracking-wide text-[#C93B3B]">
            <span className="relative flex h-2 w-2" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#C93B3B] opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-[#C93B3B]" />
            </span>
            Hozir jonli
          </h2>
          <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-sm">
            {liveGames.map((g, i) => (
              <MatchRow
                key={g.id}
                bordered={i > 0}
                team1={g.team1}
                team2={g.team2}
                crest1={g.logo1}
                crest2={g.logo2}
                score1={g.score1}
                score2={g.score2}
                status={g.status}
                time={g.time}
              />
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
        <div className="space-y-3 lg:col-span-2">
          {countries.map((c, i) => (
            <details key={c.name} open={i < 3} className="group overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
              <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-4 [&::-webkit-details-marker]:hidden">
                <LeagueBadge short={c.items[0].short} color={c.items[0].color} logo={c.items[0].logo} size="md" />
                <span className="flex-1 text-lg font-extrabold tracking-tight">{c.name}</span>
                {c.live > 0 && <span className="rounded-full bg-[#C93B3B]/10 px-2.5 py-1 text-xs font-bold text-[#C93B3B]">{c.live} jonli</span>}
                <span className="rounded-full bg-bg px-2.5 py-1 text-xs font-bold text-muted">{c.items.length}</span>
                <span className="text-muted transition-transform group-open:rotate-180" aria-hidden="true">⌄</span>
              </summary>
              <ul className="border-t border-line">
                {c.items.map((row) => (
                  <li key={row.filter} className="border-b border-line last:border-0">
                    <Link href={row.href} className="flex items-center gap-3 px-4 py-3 hover:bg-bg">
                      <LeagueBadge short={row.short} color={row.color} logo={row.logo} size="sm" />
                      <span className="min-w-0 flex-1 truncate font-semibold">{row.label}</span>
                      {row.live > 0 ? (
                        <span className="text-xs font-bold text-[#C93B3B]">● {row.live} jonli</span>
                      ) : row.games.length > 0 ? (
                        <span className="text-xs font-semibold text-muted">bugun {row.games.length}</span>
                      ) : null}
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>

        <aside className="rounded-2xl border border-line bg-surface p-4 shadow-sm lg:sticky lg:top-28">
          <h2 className="mb-2 text-sm font-extrabold uppercase tracking-wide text-muted">Ommabop musobaqalar</h2>
          <ul>
            {popular.map((row) => (
              <li key={row.filter}>
                <Link href={row.href} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-bg">
                  <LeagueBadge short={row.short} color={row.color} logo={row.logo} size="sm" />
                  <span className="truncate font-semibold">{row.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
}
