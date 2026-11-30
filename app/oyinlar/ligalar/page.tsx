import type { Metadata } from "next";
import Link from "next/link";
import LeagueBadge from "@/components/LeagueBadge";
import { getGames, type Game } from "@/lib/games";
import { todayTashkent } from "@/lib/format";
import { GAME_CENTER_ITEMS, FOOTBALL_LEAGUES } from "@/lib/sports-api";
import { getTeamLogos } from "@/lib/team-logo";

export const metadata: Metadata = {
  title: "Ligalar",
  description: "Maydon qamrab oladigan barcha musobaqalar ro'yxati va bugungi o'yinlar.",
  alternates: { canonical: "/oyinlar/ligalar" },
};
export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<string, string> = {
  rejalashtirilgan: "hali boshlanmadi",
  jonli: "jonli",
  tugadi: "tugadi",
};

function TeamLogo({ src }: { src: string | null }) {
  if (!src) return <span className="inline-block h-5 w-5 shrink-0 rounded-full bg-line" aria-hidden="true" />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" width={20} height={20} className="inline-block h-5 w-5 shrink-0 rounded-full object-contain" />;
}

function plural(n: number) {
  return `${n} ta o'yin`;
}

export default async function LeaguesPage() {
  const todayGames = await getGames(todayTashkent());
  const logos = await getTeamLogos(todayGames.flatMap((g) => [g.team1, g.team2])).catch(
    () => ({} as Record<string, string | null>)
  );

  const footballLabels = new Set(FOOTBALL_LEAGUES.map((l) => l.label));
  const rows = GAME_CENTER_ITEMS.map((item) => {
    const games = todayGames.filter((g) => g.league === item.filter || g.category === item.filter);
    return { ...item, games, live: games.filter((g) => g.status === "jonli").length };
  });
  const football = rows.filter((r) => footballLabels.has(r.label));
  const other = rows.filter((r) => !footballLabels.has(r.label));

  const totalToday = todayGames.length;
  const totalLive = todayGames.filter((g) => g.status === "jonli").length;

  function Card({ row }: { row: (typeof rows)[number] }) {
    return (
      <details className="group overflow-hidden rounded-xl border border-line bg-surface shadow-sm transition-shadow open:shadow-md hover:shadow-md">
        <summary className="flex cursor-pointer list-none items-center gap-4 p-4 [&::-webkit-details-marker]:hidden">
          <LeagueBadge short={row.short} color={row.color} size="lg" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-base font-extrabold tracking-tight">{row.label}</span>
            <span className="mt-0.5 block truncate text-sm text-muted">
              {row.sub} ·{" "}
              {row.games.length > 0 ? `bugun ${plural(row.games.length)}` : "bugun o'yin yo'q"}
            </span>
          </span>
          {row.live > 0 && (
            <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-[#C93B3B]/10 px-2.5 py-1 text-xs font-bold text-[#C93B3B]">
              <span className="relative flex h-2 w-2" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#C93B3B] opacity-60" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#C93B3B]" />
              </span>
              {row.live} jonli
            </span>
          )}
          {row.games.length > 0 && row.live === 0 && (
            <span className="shrink-0 rounded-full bg-bg px-2.5 py-1 text-xs font-bold text-muted">{row.games.length}</span>
          )}
          <span className="shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </span>
        </summary>

        <div className="border-t border-line bg-bg">
          {row.games.length === 0 ? (
            <p className="px-4 py-4 text-sm text-muted">Bugun bu musobaqa bo'yicha o'yin qo'shilmagan.</p>
          ) : (
            row.games.map((g: Game, j: number) => {
              const hasScore = g.score1 !== null && g.score2 !== null;
              return (
                <div
                  key={g.id}
                  className={`flex items-center gap-3 px-4 py-3 text-sm ${j > 0 ? "border-t border-line" : ""}`}
                >
                  <span className="w-14 shrink-0 text-xs text-muted">
                    {g.status === "jonli" ? (
                      <span className="font-bold text-[#C93B3B]">● jonli</span>
                    ) : g.status === "tugadi" ? (
                      "Tugadi"
                    ) : (
                      g.time || STATUS_LABEL[g.status]
                    )}
                  </span>
                  <span className="flex min-w-0 flex-1 items-center gap-2 font-semibold">
                    <TeamLogo src={logos[g.team1] ?? null} />
                    <span className="truncate">{g.team1}</span>
                  </span>
                  <span className="shrink-0 rounded bg-surface px-2 py-0.5 text-center font-extrabold tabular-nums">
                    {hasScore ? `${g.score1} : ${g.score2}` : g.time || "—"}
                  </span>
                  <span className="flex min-w-0 flex-1 items-center justify-end gap-2 text-right font-semibold">
                    <span className="truncate">{g.team2}</span>
                    <TeamLogo src={logos[g.team2] ?? null} />
                  </span>
                </div>
              );
            })
          )}
          <Link
            href={`/oyinlar?liga=${encodeURIComponent(row.filter)}`}
            className="flex items-center justify-between border-t border-line px-4 py-3 text-sm font-semibold text-accent hover:bg-surface"
          >
            O'yinlar markazida ko'rish
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </details>
    );
  }

  return (
    <div>
      <header className="mb-6 border-b border-line pb-6">
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Ligalar</h1>
        <p className="mt-2 max-w-2xl text-muted">
          Maydon qamrab oladigan musobaqalar. Birini bosib, bugungi o'yinlarni ko'ring.
        </p>
        <div className="mt-4 flex flex-wrap gap-2 text-sm font-semibold">
          <span className="rounded-full border border-line bg-surface px-3 py-1">Bugun: {plural(totalToday)}</span>
          {totalLive > 0 && (
            <span className="rounded-full bg-[#C93B3B]/10 px-3 py-1 text-[#C93B3B]">● {totalLive} ta jonli</span>
          )}
        </div>
      </header>

      <div className="mb-6">
        <Link href="/oyinlar" className="inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink">
          <span aria-hidden="true">←</span> O'yinlar markaziga qaytish
        </Link>
      </div>

      <section aria-labelledby="futbol-ligalari" className="mb-10">
        <h2 id="futbol-ligalari" className="mb-3 flex items-center gap-2 text-sm font-extrabold uppercase tracking-wide text-muted">
          <span aria-hidden="true">⚽</span> Futbol
        </h2>
        <div className="grid items-start gap-3 md:grid-cols-2">
          {football.map((row) => (
            <Card key={row.filter} row={row} />
          ))}
        </div>
      </section>

      <section aria-labelledby="boshqa-sport">
        <h2 id="boshqa-sport" className="mb-3 text-sm font-extrabold uppercase tracking-wide text-muted">
          Boshqa sport turlari
        </h2>
        <div className="grid items-start gap-3 md:grid-cols-2">
          {other.map((row) => (
            <Card key={row.filter} row={row} />
          ))}
        </div>
      </section>
    </div>
  );
}
