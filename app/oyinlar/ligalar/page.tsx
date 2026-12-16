import type { Metadata } from "next";
import Link from "next/link";
import LeagueBadge from "@/components/LeagueBadge";
import MatchRow from "@/components/MatchRow";
import { getGames } from "@/lib/games";
import { getLeagueLogos } from "@/lib/league-store";
import { todayTashkent } from "@/lib/format";
import { FOOTBALL_LEAGUES, GAME_CENTER_ITEMS } from "@/lib/sports-api";
import { scheduleAutoSync } from "@/lib/auto-sync";

export const metadata: Metadata = {
  title: "Ligalar",
  description: "Maydon qamrab oladigan musobaqalar: liga jadvallari, natijalar va bugungi o'yinlar.",
  alternates: { canonical: "/oyinlar/ligalar" },
};
export const dynamic = "force-dynamic";
export const maxDuration = 30; // avtomatik yangilash javobdan keyin ishlaydi

export default async function LeaguesPage() {
  scheduleAutoSync();
  const todayGames = await getGames(todayTashkent()).catch(() => []);
  const logos = await getLeagueLogos().catch(() => ({} as Record<string, string>));

  const footballLabels = new Set(FOOTBALL_LEAGUES.map((l) => l.label));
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
  const football = rows.filter((r) => footballLabels.has(r.label));
  const other = rows.filter((r) => !footballLabels.has(r.label));
  const liveGames = todayGames.filter((g) => g.status === "jonli");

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
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Ligalar</h1>
        <p className="mt-2 max-w-2xl text-muted">
          Musobaqani tanlang: liga jadvali, o'tgan o'yinlar natijalari va kelgusi o'yinlar bir joyda.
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

      <section aria-labelledby="futbol-ligalari" className="mb-10">
        <h2 id="futbol-ligalari" className="mb-3 text-sm font-extrabold uppercase tracking-wide text-muted">
          Futbol
        </h2>
        <div className="grid gap-3 md:grid-cols-2">
          {football.map((row) => (
            <LeagueCard key={row.filter} row={row} />
          ))}
        </div>
      </section>

      <section aria-labelledby="boshqa-sport">
        <h2 id="boshqa-sport" className="mb-3 text-sm font-extrabold uppercase tracking-wide text-muted">
          Boshqa sport turlari
        </h2>
        <div className="grid gap-3 md:grid-cols-2">
          {other.map((row) => (
            <LeagueCard key={row.filter} row={row} />
          ))}
        </div>
      </section>
    </div>
  );
}
