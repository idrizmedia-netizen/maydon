import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import LeagueBadge from "@/components/LeagueBadge";
import MatchRow from "@/components/MatchRow";
import TeamCrest from "@/components/TeamCrest";
import { formatDate, formatShortDate, todayTashkent } from "@/lib/format";
import { getDailyLeagueMatches, getLeagueLogos, getStandings, getStoredMatches, type LeagueMatch, type StandingTable } from "@/lib/league-store";
import { FOOTBALL_LEAGUES, tashkentDate } from "@/lib/sports-api";
import { scheduleAutoSync } from "@/lib/auto-sync";

export const dynamic = "force-dynamic";
export const maxDuration = 30; // avtomatik yangilash javobdan keyin ishlaydi

type Props = {
  params: Promise<{ liga: string }>;
  searchParams: Promise<{ tab?: string; n?: string }>;
};

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { liga } = await params;
  const def = FOOTBALL_LEAGUES.find((l) => l.key === liga);
  if (!def) return { title: "Liga topilmadi" };
  return {
    title: `${def.label}: jadval va natijalar`,
    description: `${def.label} turnir jadvali, o'tgan o'yinlar natijalari va kelgusi o'yinlar.`,
    alternates: { canonical: `/oyinlar/ligalar/${def.key}` },
  };
}

const STAGE_LABEL: Record<string, string> = {
  LEAGUE_STAGE: "Liga bosqichi",
  GROUP_STAGE: "Guruh bosqichi",
  PLAYOFFS: "Pley-off",
  LAST_16: "1/8 final",
  QUARTER_FINALS: "Choraklik final",
  SEMI_FINALS: "Yarim final",
  FINAL: "Final",
};

// O'yinlar guruhlanadigan sarlavha: "12-tur", "1/8 final", yoki (tur yo'q bo'lsa) sana.
function roundLabel(m: LeagueMatch): string {
  const stage = m.stage && STAGE_LABEL[m.stage];
  if (stage) {
    const withRound = (m.stage === "LEAGUE_STAGE" || m.stage === "GROUP_STAGE") && m.matchday;
    return withRound ? `${stage}, ${m.matchday}-tur` : stage;
  }
  return m.matchday ? `${m.matchday}-tur` : formatDate(m.date);
}

function groupBy(matches: LeagueMatch[]): { label: string; items: LeagueMatch[] }[] {
  const out: { label: string; items: LeagueMatch[] }[] = [];
  for (const m of matches) {
    const label = roundLabel(m);
    const last = out[out.length - 1];
    if (last && last.label === label) last.items.push(m);
    else out.push({ label, items: [m] });
  }
  return out;
}

function FormDots({ form }: { form: string | null }) {
  if (!form) return null;
  const items = form.split(",").map((x) => x.trim()).filter(Boolean).slice(-5);
  const cls: Record<string, string> = { W: "bg-[#1B8A4B]", D: "bg-[#9AA3AF]", L: "bg-[#C93B3B]" };
  const title: Record<string, string> = { W: "G'alaba", D: "Durang", L: "Mag'lubiyat" };
  return (
    <span className="inline-flex gap-1">
      {items.map((f, i) => (
        <span key={i} title={title[f]} className={`inline-block h-2.5 w-2.5 rounded-full ${cls[f] ?? "bg-line"}`} />
      ))}
    </span>
  );
}

function zoneOf(pos: number, total: number): "top" | "mid" | "bottom" | null {
  if (total >= 30) return pos <= 8 ? "top" : pos <= 24 ? "mid" : null; // Chempionlar Ligasi: liga bosqichi
  if (pos <= 4) return "top";
  if (pos > total - 3) return "bottom";
  return null;
}

const ZONE_BAR: Record<string, string> = { top: "bg-[#1B8A4B]", mid: "bg-[#E0A100]", bottom: "bg-[#C93B3B]" };

function StandingsView({ tables }: { tables: StandingTable[] }) {
  const isCl = tables.some((t) => t.rows.length >= 30);
  return (
    <div className="space-y-8">
      {tables.map((t, idx) => (
        <div key={t.title ?? idx}>
          {t.title && <h3 className="mb-2 text-sm font-extrabold uppercase tracking-wide text-muted">{t.title}</h3>}
          <div className="overflow-x-auto rounded-xl border border-line bg-surface shadow-sm">
            <table className="w-full min-w-[320px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-line bg-bg text-xs font-bold uppercase tracking-wide text-muted">
                  <th className="w-10 py-2.5 pl-3 text-left">#</th>
                  <th className="py-2.5 text-left">Jamoa</th>
                  <th className="w-9 py-2.5 text-center" title="O'yinlar">O</th>
                  <th className="hidden w-9 py-2.5 text-center sm:table-cell" title="G'alaba">G</th>
                  <th className="hidden w-9 py-2.5 text-center sm:table-cell" title="Durang">D</th>
                  <th className="hidden w-9 py-2.5 text-center sm:table-cell" title="Mag'lubiyat">M</th>
                  <th className="hidden w-16 py-2.5 text-center sm:table-cell" title="Urilgan - o'tkazilgan to'plar">TO</th>
                  <th className="w-10 py-2.5 text-center" title="To'plar farqi">+/-</th>
                  <th className="hidden w-24 py-2.5 text-center md:table-cell">Forma</th>
                  <th className="w-11 py-2.5 pr-3 text-center" title="Ochko">Och</th>
                </tr>
              </thead>
              <tbody>
                {t.rows.map((r) => {
                  const zone = zoneOf(r.pos, t.rows.length);
                  return (
                    <tr key={r.pos + r.team} className="border-t border-line hover:bg-bg">
                      <td className="relative py-2.5 pl-3 text-left tabular-nums text-muted">
                        {zone && <span className={`absolute inset-y-1 left-0 w-1 rounded-r ${ZONE_BAR[zone]}`} aria-hidden="true" />}
                        {r.pos}
                      </td>
                      <td className="py-2.5">
                        <span className="flex items-center gap-2.5">
                          <TeamCrest src={r.crest} name={r.team} size="md" />
                          <span className="font-semibold">{r.team}</span>
                        </span>
                      </td>
                      <td className="py-2.5 text-center tabular-nums">{r.played}</td>
                      <td className="hidden py-2.5 text-center tabular-nums sm:table-cell">{r.won}</td>
                      <td className="hidden py-2.5 text-center tabular-nums sm:table-cell">{r.draw}</td>
                      <td className="hidden py-2.5 text-center tabular-nums sm:table-cell">{r.lost}</td>
                      <td className="hidden py-2.5 text-center tabular-nums sm:table-cell">{r.gf}:{r.ga}</td>
                      <td className="py-2.5 text-center tabular-nums">{r.gd > 0 ? `+${r.gd}` : r.gd}</td>
                      <td className="hidden py-2.5 text-center md:table-cell"><FormDots form={r.form} /></td>
                      <td className="py-2.5 pr-3 text-center text-base font-extrabold tabular-nums">{r.points}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ))}
      <p className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted">
        {isCl ? (
          <>
            <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-1 rounded bg-[#1B8A4B]" /> 1-8: 1/8 finalga to'g'ridan-to'g'ri</span>
            <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-1 rounded bg-[#E0A100]" /> 9-24: pley-off</span>
          </>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-1 rounded bg-[#1B8A4B]" /> Yuqori 4 jamoa</span>
            <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-1 rounded bg-[#C93B3B]" /> Pastki 3 jamoa</span>
          </>
        )}
        <span>O - o'yin, G - g'alaba, D - durang, M - mag'lubiyat, TO - to'plar, Och - ochko</span>
      </p>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-line bg-surface p-6 text-muted">{children}</p>;
}

export default async function LeaguePage({ params, searchParams }: Props) {
  const { liga } = await params;
  const sp = await searchParams;
  scheduleAutoSync();
  const def = FOOTBALL_LEAGUES.find((l) => l.key === liga);
  if (!def) notFound();

  const hasSource = Boolean(def.footballDataCode);
  const tab = sp.tab === "natijalar" || sp.tab === "kelgusi" ? sp.tab : hasSource ? "jadval" : "natijalar";
  const shown = Math.min(Math.max(Number(sp.n) || 30, 30), 300);

  const [standings, stored] = hasSource
    ? await Promise.all([getStandings(def.key), getStoredMatches(def.key)])
    : [null, null];
  const all: LeagueMatch[] = hasSource ? stored?.matches ?? [] : await getDailyLeagueMatches(def.label);

  // Eng so'nggi mavsum o'yinlarini ko'rsatamiz.
  const season = all.reduce((mx, m) => (m.season > mx ? m.season : mx), "");
  const current = all.filter((m) => m.season === season);
  const today = todayTashkent();

  const finished = current
    .filter((m) => m.status === "tugadi")
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  const upcoming = current
    .filter((m) => m.status !== "tugadi" && (m.date >= today || m.status === "jonli"))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

  const updatedAt = Math.max(standings?.updatedAt ?? 0, stored?.updatedAt ?? 0);

  const tabs = [
    ...(hasSource ? [{ key: "jadval", label: "Jadval", count: null as number | null }] : []),
    { key: "natijalar", label: "Natijalar", count: finished.length },
    { key: "kelgusi", label: "Kelgusi o'yinlar", count: upcoming.length },
  ];

  const matchRows = (items: LeagueMatch[], withRound: boolean) => (
    <div className="space-y-5">
      {(withRound ? groupBy(items) : [{ label: "", items }]).map((g, gi) => (
        <section key={g.label + gi} className="overflow-hidden rounded-xl border border-line bg-surface shadow-sm">
          {g.label && (
            <h3 className="border-b border-line bg-bg px-4 py-2 text-xs font-extrabold uppercase tracking-wide text-muted">
              {g.label}
            </h3>
          )}
          {g.items.map((m, i) => (
            <MatchRow
              key={m.id}
              bordered={i > 0}
              team1={m.team1}
              team2={m.team2}
              crest1={m.crest1}
              crest2={m.crest2}
              score1={m.score1}
              score2={m.score2}
              status={m.status}
              time={m.time}
              dateLabel={formatShortDate(m.date)}
            />
          ))}
        </section>
      ))}
    </div>
  );

  const resultsPage = finished.slice(0, shown);

  return (
    <div>
      <header className="mb-6 flex flex-wrap items-center gap-4 border-b border-line pb-6">
        <LeagueBadge short={def.short} color={def.color} logo={(await getLeagueLogos().catch(() => ({} as Record<string, string>)))[def.key]} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-4xl">{def.label}</h1>
          <p className="mt-1 text-sm text-muted">
            {def.sub}
            {season && hasSource ? ` · ${season}/${String(Number(season) + 1).slice(2)} mavsumi` : ""}
            {updatedAt ? ` · yangilangan: ${formatDate(tashkentDate(new Date(updatedAt).toISOString()))}` : ""}
          </p>
        </div>
        <Link href="/oyinlar/ligalar" className="text-sm font-semibold text-muted hover:text-ink">
          ← Barcha ligalar
        </Link>
      </header>

      <nav aria-label="Bo'limlar" className="mb-6 flex flex-wrap gap-1 border-b border-line">
        {tabs.map((t) => {
          const active = t.key === tab;
          return (
            <Link
              key={t.key}
              href={t.key === tabs[0].key ? `/oyinlar/ligalar/${def.key}` : `/oyinlar/ligalar/${def.key}?tab=${t.key}`}
              aria-current={active ? "page" : undefined}
              className={`-mb-px border-b-[3px] px-4 py-2.5 text-sm font-semibold ${
                active ? "border-hl text-ink" : "border-transparent text-muted hover:text-ink"
              }`}
            >
              {t.label}
              {t.count !== null && <span className="ml-1.5 rounded-full bg-bg px-2 py-0.5 text-xs font-bold text-muted">{t.count}</span>}
            </Link>
          );
        })}
        <Link href={`/oyinlar?liga=${encodeURIComponent(def.label)}`} className="ml-auto self-center px-2 text-sm font-semibold text-accent hover:underline">
          Bugungi o'yinlar →
        </Link>
      </nav>

      {tab === "jadval" &&
        (standings && standings.tables.length > 0 ? (
          <StandingsView tables={standings.tables} />
        ) : (
          <Empty>
            Jadval hali yuklanmagan. Admin paneldagi «📊 {def.label}» tugmasi bilan yuklanadi, keyin har kuni avtomatik yangilanadi.
          </Empty>
        ))}

      {tab === "natijalar" &&
        (finished.length === 0 ? (
          <Empty>
            {hasSource
              ? "O'tgan o'yinlar natijalari hali yuklanmagan. Admin paneldagi «📊» tugmasi butun mavsum natijalarini bir martada yuklaydi."
              : "Bu turnir uchun natijalar admin kunlik o'yinlarni yuklagan sanalardan yig'iladi. Hozircha tugagan o'yin saqlanmagan."}
          </Empty>
        ) : (
          <>
            {matchRows(resultsPage, hasSource)}
            {finished.length > resultsPage.length && (
              <div className="mt-5 text-center">
                <Link
                  href={`/oyinlar/ligalar/${def.key}?tab=natijalar&n=${shown + 30}`}
                  className="inline-block rounded border border-line bg-surface px-5 py-2.5 text-sm font-semibold hover:bg-bg"
                >
                  Yana ko'rsatish ({finished.length - resultsPage.length})
                </Link>
              </div>
            )}
          </>
        ))}

      {tab === "kelgusi" &&
        (upcoming.length === 0 ? (
          <Empty>Yaqin kunlar uchun o'yin topilmadi.</Empty>
        ) : (
          matchRows(upcoming.slice(0, 60), hasSource)
        ))}
    </div>
  );
}
