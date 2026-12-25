import type { Metadata } from "next";
import Link from "next/link";
import { getMatchDayGames } from "@/lib/games";
import { dayDiff, formatDate, matchDay, matchDayToday, shiftDate } from "@/lib/format";
import { after } from "next/server";
import { getCachedTeamLogos, getTeamLogos } from "@/lib/team-logo";
import { FOOTBALL_LEAGUES, GAME_CENTER_ITEMS, LEAGUE_GROUPS } from "@/lib/sports-api";
import GameDatePicker from "@/components/GameDatePicker";
import LeagueBadge from "@/components/LeagueBadge";
import GameCenterRow from "@/components/GameCenterRow";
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
export const maxDuration = 60; // avtomatik yangilash javobdan keyin ishlaydi

const TABS = [
  { offset: -1, label: "Kecha" },
  { offset: 0, label: "Bugun" },
  { offset: 1, label: "Ertaga" },
];

// `kun` parametri: tab offset ("-1","0","1"), "jonli" (hozir davom etayotgan o'yinlar) yoki aniq sana ("YYYY-MM-DD").
function resolveDate(kun: string | undefined): string {
  if (kun && /^\d{4}-\d{2}-\d{2}$/.test(kun)) return kun;
  const offset = TABS.some((t) => String(t.offset) === kun) ? Number(kun) : 0;
  return matchDay(offset);
}

const noYear = (d: string) => formatDate(d).replace(/\s+\d{4}$/, "");

type Props = { searchParams: Promise<{ kun?: string; liga?: string }> };

export default async function PublicGameCenterPage({ searchParams }: Props) {
  const sp = await searchParams;
  scheduleAutoSync();
  const leagueLogos = await getLeagueLogos().catch(() => ({} as Record<string, string>));
  const liveMode = sp.kun === "jonli";
  const date = liveMode ? matchDayToday() : resolveDate(sp.kun);
  const today = matchDayToday();
  const activeOffset = dayDiff(today, date);
  const plusTwo = shiftDate(today, 2);
  const isCustomDate = !liveMode && !TABS.some((t) => t.offset === activeOffset) && date !== plusTwo;
  const prevDate = shiftDate(date, -1);
  const nextDate = shiftDate(date, 1);

  const allGames = await getMatchDayGames(date);
  const filtered = sp.liga ? allGames.filter((g) => g.league === sp.liga || g.category === sp.liga) : allGames;
  const games = liveMode ? filtered.filter((g) => g.status === "jonli") : filtered;
  // Football-data'dan kelgan o'yinlarda aniq logotip bor; qolganlar uchun nom bo'yicha qidiramiz.
  const needLogo = games.filter((g) => !g.logo1 || !g.logo2);
  const { logos, missing } = await getCachedTeamLogos(needLogo.flatMap((g) => [g.team1, g.team2]));
  // Yangi jamoalar logotipi javobdan keyin qidiriladi (bir martada 10 tagacha), keyingi ochilishda ko'rinadi.
  if (missing.length) after(() => getTeamLogos(missing.slice(0, 10)).catch(() => {}));

  const footballGames = games.filter((g) => g.category === "futbol");
  const groups = Array.from(new Set(footballGames.map((g) => g.league ?? "Boshqa"))).map((league) => ({
    league,
    items: footballGames.filter((g) => (g.league ?? "Boshqa") === league),
  }));
  const filterBase = `/oyinlar?kun=${sp.kun ?? "0"}`;

  const pill = (active: boolean) =>
    `rounded-full px-4 py-2 text-sm font-bold transition-colors ${active ? "bg-ink text-bg shadow-sm" : "bg-bg text-ink hover:bg-line"}`;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
      <div className="space-y-4">
        {/* Sarlavha va kun tablari */}
        <section className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <h1 className="font-display text-3xl uppercase leading-none sm:text-4xl">O'yinlar markazi</h1>
            <GameDatePicker date={date} basePath="/oyinlar" />
          </div>
          <nav aria-label="Kun tanlash" className="mt-4 flex flex-wrap items-center gap-2">
            <Link href="/oyinlar" aria-current={!liveMode && activeOffset === 0 && !isCustomDate ? "page" : undefined} className={pill(!liveMode && activeOffset === 0 && !isCustomDate)}>
              Bugun
            </Link>
            <Link href="/oyinlar?kun=jonli" aria-current={liveMode ? "page" : undefined} className={pill(liveMode)}>
              Davom etmoqda
            </Link>
            <Link href="/oyinlar?kun=-1" aria-current={!liveMode && activeOffset === -1 ? "page" : undefined} className={pill(!liveMode && activeOffset === -1)}>
              Kecha
            </Link>
            <Link href="/oyinlar?kun=1" aria-current={!liveMode && activeOffset === 1 ? "page" : undefined} className={pill(!liveMode && activeOffset === 1)}>
              Ertaga
            </Link>
            <Link href={`/oyinlar?kun=${plusTwo}`} className={pill(!liveMode && date === plusTwo)}>
              {noYear(plusTwo)}
            </Link>
            {isCustomDate && <span className={pill(true)}>{noYear(date)}</span>}
          </nav>
        </section>

        {/* Sana sarlavhasi */}
        <section className="flex items-center justify-between rounded-2xl border border-line bg-surface px-4 py-3 shadow-card sm:px-5">
          <h2 className="text-lg font-extrabold sm:text-xl">{liveMode ? "Hozir davom etayotgan o'yinlar" : `O'yinlar ${noYear(date)}`}{!liveMode && <span className="block text-xs font-semibold text-muted">08:00 dan ertasi 08:00 gacha</span>}</h2>
          {!liveMode && (
            <div className="flex items-center gap-2">
              <Link href={`/oyinlar?kun=${prevDate}`} aria-label="Oldingi kun" className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-bg text-lg font-bold hover:bg-line">
                ‹
              </Link>
              <Link href={`/oyinlar?kun=${nextDate}`} aria-label="Keyingi kun" className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-bg text-lg font-bold hover:bg-line">
                ›
              </Link>
            </div>
          )}
        </section>

        {sp.liga && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted">Filtr:</span>
            <span className="rounded-full bg-ink px-3 py-1 font-bold text-bg">{sp.liga}</span>
            <Link href={filterBase} className="text-muted underline hover:text-ink">
              tozalash
            </Link>
          </div>
        )}

        {groups.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-surface px-6 py-12 text-center shadow-sm">
            <p className="font-display text-2xl uppercase">{liveMode ? "Hozir jonli o'yin yo'q" : "Bu kun o'yin yo'q"}</p>
            <p className="mx-auto mt-2 max-w-sm text-sm text-muted">
              {liveMode ? "Davom etayotgan o'yinlar boshlanganda shu yerda ko'rinadi." : "Bu sana uchun o'yinlar hali qo'shilmagan. Boshqa kunni tanlab ko'ring."}
            </p>
            <div className="mt-5 flex justify-center gap-2">
              <Link href="/oyinlar?kun=-1" className="rounded-full border border-line px-4 py-1.5 text-sm font-bold hover:bg-bg">Kecha</Link>
              <Link href="/oyinlar" className="rounded-full border border-line px-4 py-1.5 text-sm font-bold hover:bg-bg">Bugun</Link>
              <Link href="/oyinlar?kun=1" className="rounded-full border border-line px-4 py-1.5 text-sm font-bold hover:bg-bg">Ertaga</Link>
            </div>
          </div>
        ) : (
          groups.map((group) => {
            const def = FOOTBALL_LEAGUES.find((l) => l.label === group.league);
            const live = group.items.filter((g) => g.status === "jonli").length;
            const rounds = group.items.map((g) => g.round).filter((r): r is number => typeof r === "number");
            const round = rounds.length ? rounds.sort((a, b) => rounds.filter((x) => x === b).length - rounds.filter((x) => x === a).length)[0] : null;
            return (
              <details key={group.league} open className="group overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
                <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 sm:px-5 [&::-webkit-details-marker]:hidden">
                  {def ? <LeagueBadge short={def.short} color={def.color} logo={leagueLogos[def.key]} size="md" /> : <LeagueBadge short="FT" color="#1B8A4B" size="md" />}
                  <h3 className="min-w-0 flex-1 truncate text-base font-extrabold sm:text-lg">
                    {def ? (
                      <Link href={`/oyinlar/ligalar/${def.key}`} className="hover:underline">
                        {group.league}
                      </Link>
                    ) : (
                      group.league
                    )}
                  </h3>
                  {round && <span className="hidden shrink-0 text-sm text-muted sm:inline">{round} tur</span>}
                  <span
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                      live ? "bg-[#E5484D]/12 text-[#E5484D]" : "bg-bg text-muted"
                    }`}
                  >
                    {live > 0 && <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#E5484D]" />}
                    {live > 0 ? live : group.items.length}
                  </span>
                  <span aria-hidden="true" className="shrink-0 text-muted transition-transform group-open:rotate-180">⌃</span>
                </summary>
                {group.items.map((g) => (
                  <GameCenterRow
                    key={g.id}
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
              </details>
            );
          })
        )}
      </div>

      <aside className="lg:sticky lg:top-4 lg:self-start">
        <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          <div className="flex items-center justify-between border-b border-line bg-gradient-to-r from-bg to-surface px-4 py-3">
            <h2 className="text-base font-extrabold">Ommabop musobaqalar</h2>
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
