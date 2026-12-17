import type { Metadata } from "next";
import Link from "next/link";
import { categories } from "@/lib/config";
import { getGames } from "@/lib/games";
import { dateTashkent, dayDiff, formatDate, shiftDate, todayTashkent } from "@/lib/format";
import { getTeamLogos } from "@/lib/team-logo";
import { FOOTBALL_LEAGUES, GAME_CENTER_ITEMS, LEAGUE_GROUPS } from "@/lib/sports-api";
import GameDatePicker from "@/components/GameDatePicker";
import LeagueBadge from "@/components/LeagueBadge";
import MatchRow from "@/components/MatchRow";
import { getLeagueLogos } from "@/lib/league-store";
import { scheduleAutoSync } from "@/lib/auto-sync";

export const metadata: Metadata = {
  title: "O'yinlar markazi",
  description: "Bugungi va yaqin kunlardagi sport o'yinlari, natijalar va jadval.",
  alternates: { canonical: "/oyinlar" },
  openGraph: {
    type: "website",
    title: "O'yinlar markazi",
    description: "Bugungi va yaqin kunlardagi sport o'yinlari, natijalar va jadval.",
    url: "/oyinlar",
  },
};
export const dynamic = "force-dynamic";
export const maxDuration = 30; // avtomatik yangilash javobdan keyin ishlaydi

const TABS = [
  { offset: -1, label: "Kecha" },
  { offset: 0, label: "Bugun" },
  { offset: 1, label: "Ertaga" },
];

// `kun` parametri ikki xil bo'lishi mumkin: tab offset ("-1","0","1") yoki
// kalendardan tanlangan aniq sana ("YYYY-MM-DD").
function resolveDate(kun: string | undefined): string {
  if (kun && /^\d{4}-\d{2}-\d{2}$/.test(kun)) return kun;
  const offset = TABS.some((t) => String(t.offset) === kun) ? Number(kun) : 0;
  return dateTashkent(offset);
}

type Props = { searchParams: Promise<{ kun?: string; liga?: string }> };

export default async function PublicGameCenterPage({ searchParams }: Props) {
  const sp = await searchParams;
  scheduleAutoSync();
  const leagueLogos = await getLeagueLogos().catch(() => ({} as Record<string, string>));
  const date = resolveDate(sp.kun);
  const activeOffset = dayDiff(todayTashkent(), date); // tablardan biriga mos kelsa, o'shani belgilaydi
  const isCustomDate = !TABS.some((t) => t.offset === activeOffset);
  const prevDate = shiftDate(date, -1);
  const nextDate = shiftDate(date, 1);

  const allGames = await getGames(date);
  const games = sp.liga ? allGames.filter((g) => g.league === sp.liga || g.category === sp.liga) : allGames;
  // Football-data'dan kelgan o'yinlarda aniq logotip bor; qolganlar uchun (qo'lda kiritilgan, TheSportsDB) nom bo'yicha qidiramiz.
  const needLogo = games.filter((g) => !g.logo1 || !g.logo2);
  const logos = await getTeamLogos(needLogo.flatMap((g) => [g.team1, g.team2])).catch(() => ({} as Record<string, string | null>));

  const liveCount = games.filter((g) => g.status === "jonli").length;
  const leagueCount = new Set(games.map((g) => g.league ?? g.category)).size;
  const filterBase = `/oyinlar?kun=${sp.kun ?? "0"}`;

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_300px]">
      <div>
        {/* Tepa banner */}
        <header className="relative mb-6 overflow-hidden rounded-2xl bg-gradient-to-br from-[#0a1424] via-[#0d2a2c] to-[#0e3a2b] px-5 py-6 text-white shadow-card-lg sm:px-8 sm:py-8">
          <span aria-hidden="true" className="pointer-events-none absolute -right-20 -top-28 h-80 w-80 rounded-full border-[3px] border-white/[0.07]" />
          <span aria-hidden="true" className="pointer-events-none absolute -right-2 -top-10 h-40 w-40 rounded-full border-[3px] border-white/[0.07]" />
          <span aria-hidden="true" className="pointer-events-none absolute -bottom-32 -left-24 h-72 w-72 rounded-full border-[3px] border-white/[0.05]" />
          <div className="relative">
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-[#7be0a4]">Natijalar va jadval</p>
            <h1 className="mt-1 font-display text-4xl uppercase leading-none text-white sm:text-5xl">O'yinlar markazi</h1>
            <p className="mt-3 text-base text-white/70">{formatDate(date)}</p>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-sm font-semibold">
              <span className="rounded-full bg-white/10 px-3 py-1 ring-1 ring-white/15">{games.length} ta o'yin</span>
              {leagueCount > 0 && <span className="rounded-full bg-white/10 px-3 py-1 ring-1 ring-white/15">{leagueCount} ta musobaqa</span>}
              {liveCount > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#C93B3B] px-3 py-1 text-white">
                  <span className="relative flex h-2 w-2" aria-hidden="true">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-70" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-white" />
                  </span>
                  {liveCount} ta jonli
                </span>
              )}
            </div>
          </div>
        </header>

        {/* Kun tablari va kalendar */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Kun tanlash" className="inline-flex flex-wrap items-center gap-1 rounded-full border border-line bg-surface p-1 shadow-sm">
            {TABS.map((t) => {
              const active = t.offset === activeOffset;
              const href = t.offset === 0 ? "/oyinlar" : `/oyinlar?kun=${t.offset}`;
              return (
                <Link
                  key={t.offset}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-full px-4 py-1.5 text-sm font-bold transition-colors ${
                    active ? "bg-ink text-bg shadow-sm" : "text-muted hover:bg-bg hover:text-ink"
                  }`}
                >
                  {t.label}
                </Link>
              );
            })}
            {isCustomDate && (
              <span className="rounded-full bg-ink px-4 py-1.5 text-sm font-bold text-bg shadow-sm">{formatDate(date)}</span>
            )}
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href={`/oyinlar?kun=${prevDate}`}
              aria-label="Oldingi kun"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-surface text-lg font-bold shadow-sm hover:bg-bg"
            >
              ‹
            </Link>
            <GameDatePicker date={date} basePath="/oyinlar" />
            <Link
              href={`/oyinlar?kun=${nextDate}`}
              aria-label="Keyingi kun"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-surface text-lg font-bold shadow-sm hover:bg-bg"
            >
              ›
            </Link>
          </div>
        </div>

        {sp.liga && (
          <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted">Filtr:</span>
            <span className="rounded-full bg-ink px-3 py-1 font-bold text-bg">{sp.liga}</span>
            <Link href={filterBase} className="text-muted underline hover:text-ink">
              tozalash
            </Link>
          </div>
        )}

        {games.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-surface px-6 py-12 text-center shadow-sm">
            <p className="font-display text-2xl uppercase">Bu kun o'yin yo'q</p>
            <p className="mx-auto mt-2 max-w-sm text-sm text-muted">
              Bu sana uchun o'yinlar hali qo'shilmagan. Boshqa kunni tanlab ko'ring.
            </p>
            <div className="mt-5 flex justify-center gap-2">
              <Link href="/oyinlar?kun=-1" className="rounded-full border border-line px-4 py-1.5 text-sm font-bold hover:bg-bg">
                Kecha
              </Link>
              <Link href="/oyinlar" className="rounded-full border border-line px-4 py-1.5 text-sm font-bold hover:bg-bg">
                Bugun
              </Link>
              <Link href="/oyinlar?kun=1" className="rounded-full border border-line px-4 py-1.5 text-sm font-bold hover:bg-bg">
                Ertaga
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-9">
            {categories.filter((c) => c.slug === "futbol").map((cat) => {
              const catGames = games.filter((g) => g.category === cat.slug);
              if (catGames.length === 0) return null;

              // Futbolda bir nechta turnir bo'lishi mumkin - ular ostida kichik sarlavha bilan guruhlaymiz.
              const groups: { league: string | null; items: typeof catGames }[] = catGames.some((g) => g.league)
                ? Array.from(new Set(catGames.map((g) => g.league ?? "Boshqa"))).map((league) => ({
                    league,
                    items: catGames.filter((g) => (g.league ?? "Boshqa") === league),
                  }))
                : [{ league: null, items: catGames }];

              return (
                <section key={cat.slug} aria-labelledby={`oyin-${cat.slug}`}>
                  <h2 id={`oyin-${cat.slug}`} className="mb-4 flex items-center gap-3 font-display text-2xl uppercase">
                    <span className="inline-block h-6 w-1.5 rounded-sm" style={{ backgroundColor: cat.color }} aria-hidden="true" />
                    {cat.name}
                    <span className="rounded-full bg-surface px-2.5 py-0.5 font-sans text-xs font-bold normal-case text-muted ring-1 ring-line">
                      {catGames.length}
                    </span>
                  </h2>
                  {groups.map((group) => {
                    const def = FOOTBALL_LEAGUES.find((l) => l.label === group.league);
                    return (
                      <section
                        key={group.league ?? "all"}
                        className="mb-5 overflow-hidden rounded-2xl border border-line bg-surface shadow-card last:mb-0"
                      >
                        {group.league && (
                          <div
                            className="flex items-center gap-3 border-b border-line bg-gradient-to-r from-bg to-surface px-4 py-3 sm:px-5"
                            style={{ borderTop: `3px solid ${def?.color ?? cat.color}` }}
                          >
                            {def ? (
                              <LeagueBadge short={def.short} color={def.color} logo={leagueLogos[def.key]} size="md" />
                            ) : (
                              <LeagueBadge short={cat.name.slice(0, 2).toUpperCase()} color={cat.color} size="md" />
                            )}
                            <div className="min-w-0 flex-1">
                              <h3 className="truncate font-display text-lg uppercase leading-tight">{group.league}</h3>
                              <p className="text-xs font-semibold text-muted">{group.items.length} ta o'yin</p>
                            </div>
                            {def ? (
                              <Link
                                href={`/oyinlar/ligalar/${def.key}`}
                                className="shrink-0 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-bold text-accent shadow-sm hover:bg-bg"
                              >
                                Jadval →
                              </Link>
                            ) : null}
                          </div>
                        )}
                        {group.items.map((g, i) => (
                          <MatchRow
                            key={g.id}
                            bordered={i > 0}
                            team1={g.team1}
                            team2={g.team2}
                            crest1={g.logo1 ?? logos[g.team1] ?? null}
                            crest2={g.logo2 ?? logos[g.team2] ?? null}
                            score1={g.score1}
                            score2={g.score2}
                            status={g.status}
                            time={g.time}
                          />
                        ))}
                      </section>
                    );
                  })}
                </section>
              );
            })}
          </div>
        )}
      </div>

      <aside className="lg:sticky lg:top-4 lg:self-start">
        <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          <div className="flex items-center justify-between border-b border-line bg-gradient-to-r from-bg to-surface px-4 py-3">
            <h2 className="font-display text-base uppercase tracking-wide">Musobaqalar</h2>
            {sp.liga && (
              <Link href={filterBase} className="text-xs font-bold text-accent hover:underline">
                Barchasi
              </Link>
            )}
          </div>
          <div className="max-h-[calc(100vh-9rem)] overflow-y-auto p-2">
            {LEAGUE_GROUPS.map((group) => {
              const items = GAME_CENTER_ITEMS.filter((i) => i.group === group.key);
              if (items.length === 0) return null;
              return (
                <div key={group.key} className="mb-1.5 last:mb-0">
                  <p className="px-2.5 pb-1 pt-2 text-[0.68rem] font-extrabold uppercase tracking-[0.14em] text-muted">{group.label}</p>
                  <ul className="space-y-0.5">
                    {items.map((item) => {
                      const active = sp.liga === item.filter;
                      return (
                        <li key={item.filter}>
                          <Link
                            href={`${filterBase}&liga=${encodeURIComponent(item.filter)}`}
                            aria-current={active ? "true" : undefined}
                            className={`flex items-center gap-3 rounded-xl px-2.5 py-1.5 transition-colors ${
                              active ? "bg-ink text-bg" : "hover:bg-bg"
                            }`}
                          >
                            <LeagueBadge short={item.short} color={item.color} logo={item.key ? leagueLogos[item.key] : item.logo ?? null} size="md" />
                            <span className="min-w-0 flex-1">
                              <span className={`block truncate text-sm font-bold ${active ? "text-bg" : "text-ink"}`}>{item.label}</span>
                              <span className={`block truncate text-xs ${active ? "text-bg/70" : "text-muted"}`}>{item.sub}</span>
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
          <div className="border-t border-line p-2">
            <Link
              href="/oyinlar/ligalar"
              className="flex items-center justify-center gap-1 rounded-xl py-2 text-sm font-bold text-accent hover:bg-bg"
            >
              Barcha ligalar →
            </Link>
          </div>
        </div>
      </aside>
    </div>
  );
}
