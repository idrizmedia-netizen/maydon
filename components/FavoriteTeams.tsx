import Link from "next/link";
import TeamCrest from "./TeamCrest";
import { crestId, teamHref, type TeamBrief } from "@/lib/team-data";
import { formatShortDate } from "@/lib/format";
import type { LeagueMatch } from "@/lib/league-store";

function side(m: LeagueMatch, id: number) {
  const home = crestId(m.crest1) === id;
  return {
    opponent: home ? m.team2 : m.team1,
    mine: home ? m.score1 : m.score2,
    theirs: home ? m.score2 : m.score1,
    home,
  };
}

export default function FavoriteTeams({ briefs }: { briefs: TeamBrief[] }) {
  if (briefs.length === 0) return null;
  return (
    <section aria-labelledby="sevimli-jamoalar">
      <h2 id="sevimli-jamoalar" className="mb-4 flex items-center gap-2 border-b-[3px] border-hl pb-2 text-xl font-extrabold tracking-tight">
        Sevimli jamoalarim <span aria-hidden="true">★</span>
      </h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {briefs.map((b) => {
          const href = teamHref(b.crest, b.name) ?? `/jamoa/${b.id}`;
          const next = b.next ? side(b.next, b.id) : null;
          const last = b.last ? side(b.last, b.id) : null;
          const lastResult =
            last && last.mine !== null && last.theirs !== null
              ? last.mine > last.theirs ? "G'" : last.mine < last.theirs ? "M" : "D"
              : null;
          return (
            <Link
              key={b.id}
              href={href}
              className="flex items-start gap-3 rounded-xl border border-line bg-surface p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <TeamCrest src={b.crest} name={b.name} size="lg" />
              <span className="min-w-0 flex-1 text-sm">
                <span className="block truncate text-base font-extrabold">{b.name}</span>
                {next && b.next ? (
                  <span className="mt-1 block truncate text-muted">
                    Keyingi: <span className="font-semibold text-ink">{next.home ? "vs" : "@"} {next.opponent}</span>
                    {" · "}
                    {formatShortDate(b.next.date)}
                    {b.next.time ? `, ${b.next.time}` : ""}
                  </span>
                ) : (
                  <span className="mt-1 block text-muted">Kelgusi o'yin topilmadi</span>
                )}
                {last && b.last && (
                  <span className="mt-0.5 block truncate text-muted">
                    Oxirgi:{" "}
                    <span
                      className={`font-bold ${
                        lastResult === "G'" ? "text-[#1B8A4B]" : lastResult === "M" ? "text-[#C93B3B]" : "text-ink"
                      }`}
                    >
                      {last.mine}:{last.theirs}
                    </span>{" "}
                    {last.opponent}
                  </span>
                )}
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
