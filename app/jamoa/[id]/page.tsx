import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import ArticleCard from "@/components/ArticleCard";
import FavoriteButton from "@/components/FavoriteButton";
import LeagueBadge from "@/components/LeagueBadge";
import MatchRow from "@/components/MatchRow";
import TeamCrest from "@/components/TeamCrest";
import { getAllArticles } from "@/lib/articles";
import { scheduleAutoSync } from "@/lib/auto-sync";
import { siteConfig } from "@/lib/config";
import { formatShortDate } from "@/lib/format";
import { getLeagueLogos } from "@/lib/league-store";
import { getTeam, parseTeamParam } from "@/lib/team-data";
import { articleMatches, teamAliases } from "@/lib/tags";
import { slugify } from "@/lib/slug";
import { visitorId } from "@/lib/rate-limit";
import { recordView } from "@/lib/stats";
import { USER_SESSION_COOKIE, verifyUserSession } from "@/lib/user-auth";
import { getUserById, MAX_FAV_TEAMS } from "@/lib/users";

export const dynamic = "force-dynamic";
export const maxDuration = 30; // avtomatik yangilash javobdan keyin ishlaydi

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const id = parseTeamParam((await params).id);
  const team = id ? await getTeam(id).catch(() => null) : null;
  if (!team) return { title: "Jamoa topilmadi" };
  const path = `/jamoa/${team.id}-${slugify(team.name)}`;
  return {
    title: `${team.name}: o'yinlar, natijalar va yangiliklar`,
    description: `${team.name} jamoasining so'nggi natijalari, kelgusi o'yinlari, liga jadvalidagi o'rni va yangiliklari.`,
    alternates: { canonical: path },
    openGraph: { type: "website", title: `${team.name} - Maydon News`, url: path },
  };
}

function FormDots({ form }: { form: string | null }) {
  if (!form) return null;
  const items = (form.includes(",") ? form.split(",") : form.split("")).map((x) => x.trim()).filter(Boolean).slice(-5);
  const cls: Record<string, string> = { W: "bg-[#1B8A4B]", D: "bg-[#9AA3AF]", L: "bg-[#C93B3B]" };
  return (
    <span className="inline-flex gap-1">
      {items.map((f, i) => (
        <span key={i} className={`inline-block h-2.5 w-2.5 rounded-full ${cls[f] ?? "bg-line"}`} />
      ))}
    </span>
  );
}

export default async function TeamPage({ params }: Props) {
  scheduleAutoSync();
  const id = parseTeamParam((await params).id);
  if (!id) notFound();
  const team = await getTeam(id);
  if (!team) notFound();
  visitorId().then((v) => recordView(`t:${team.id}`, v)).catch(() => {});

  const [articles, logos, userId] = await Promise.all([
    getAllArticles().catch(() => []),
    getLeagueLogos().catch(() => ({} as Record<string, string>)),
    verifyUserSession((await cookies()).get(USER_SESSION_COOKIE)?.value),
  ]);
  const user = userId ? await getUserById(userId) : null;
  const favs = user?.favTeams ?? [];

  const aliases = teamAliases(team.name, team.fullName);
  const news = articles.filter((a) => articleMatches(a, aliases)).slice(0, 6);

  const path = `/jamoa/${team.id}-${slugify(team.name)}`;
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "SportsTeam",
      name: team.fullName ?? team.name,
      alternateName: team.name,
      sport: "Futbol",
      url: `${siteConfig.url}${path}`,
      ...(team.crest ? { logo: team.crest } : {}),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Bosh sahifa", item: siteConfig.url },
        { "@type": "ListItem", position: 2, name: "Ligalar", item: `${siteConfig.url}/oyinlar/ligalar` },
        { "@type": "ListItem", position: 3, name: team.name, item: `${siteConfig.url}${path}` },
      ],
    },
  ];

  const matchList = (items: typeof team.finished, empty: string) =>
    items.length === 0 ? (
      <p className="rounded-xl border border-line bg-surface p-5 text-sm text-muted">{empty}</p>
    ) : (
      <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-sm">
        {items.map((m, i) => (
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
      </div>
    );

  return (
    <div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />

      <header className="mb-8 flex flex-wrap items-center gap-5 border-b border-line pb-6">
        <TeamCrest src={team.crest} name={team.name} size="xl" />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-4xl">{team.name}</h1>
          {team.fullName && team.fullName !== team.name && <p className="mt-0.5 text-sm text-muted">{team.fullName}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {team.leagues.map((l) => (
              <Link
                key={l.def.key}
                href={`/oyinlar/ligalar/${l.def.key}`}
                className="inline-flex items-center gap-2 rounded-full border border-line bg-surface py-1 pl-1 pr-3 text-sm font-semibold hover:bg-bg"
              >
                <LeagueBadge short={l.def.short} color={l.def.color} logo={logos[l.def.key]} size="sm" />
                {l.def.label}
              </Link>
            ))}
          </div>
        </div>
        <FavoriteButton teamId={team.id} active={favs.some((f) => f.id === team.id)} loggedIn={Boolean(user)} full={favs.length >= MAX_FAV_TEAMS} />
      </header>

      {team.leagues.some((l) => l.row) && (
        <section aria-labelledby="jadval-orni" className="mb-10">
          <h2 id="jadval-orni" className="mb-3 text-sm font-extrabold uppercase tracking-wide text-muted">Jadvaldagi o'rni</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {team.leagues.filter((l) => l.row).map((l) => {
              const r = l.row!;
              return (
                <Link
                  key={l.def.key}
                  href={`/oyinlar/ligalar/${l.def.key}`}
                  className="flex items-center gap-4 rounded-xl border border-line bg-surface p-4 shadow-sm hover:shadow-md"
                >
                  <span className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-bg">
                    <span className="text-2xl font-extrabold leading-none tabular-nums">{r.pos}</span>
                    <span className="text-[0.65rem] font-bold uppercase text-muted">o'rin</span>
                  </span>
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="block truncate font-bold">{l.def.label}{l.tableTitle ? ` · ${l.tableTitle}` : ""}</span>
                    <span className="mt-0.5 block text-muted">
                      {r.played} o'yin · {r.won} g'alaba · {r.draw} durang · {r.lost} mag'lubiyat
                    </span>
                    <span className="mt-1 flex items-center gap-3">
                      <span className="font-extrabold">{r.points} ochko</span>
                      <FormDots form={r.form} />
                    </span>
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      <section aria-labelledby="kelgusi" className="mb-10">
        <h2 id="kelgusi" className="mb-3 text-sm font-extrabold uppercase tracking-wide text-muted">Kelgusi o'yinlar</h2>
        {matchList(team.upcoming.slice(0, 5), "Yaqin kunlar uchun o'yin topilmadi.")}
      </section>

      <section aria-labelledby="natijalar" className="mb-10">
        <h2 id="natijalar" className="mb-3 text-sm font-extrabold uppercase tracking-wide text-muted">So'nggi natijalar</h2>
        {matchList(team.finished.slice(0, 10), "Tugagan o'yinlar hali saqlanmagan.")}
      </section>

      {news.length > 0 && (
        <section aria-labelledby="yangiliklar">
          <h2 id="yangiliklar" className="mb-3 text-sm font-extrabold uppercase tracking-wide text-muted">{team.name} haqida yangiliklar</h2>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {news.map((a) => (
              <ArticleCard key={a.slug} article={a} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
