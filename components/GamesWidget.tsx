import Link from "next/link";
import { getCategory } from "@/lib/config";
import type { Game } from "@/lib/games";
import { getTeamLogos } from "@/lib/team-logo";
import TeamCrest from "./TeamCrest";
import { crestId } from "@/lib/team-data";

const STATUS_LABEL: Record<string, string> = {
  rejalashtirilgan: "hali boshlanmadi",
  jonli: "jonli",
  tugadi: "tugadi",
};

export default async function GamesWidget({ games: all, favIds = [] }: { games: Game[]; favIds?: number[] }) {
  if (all.length === 0) return null;

  // Sevimli jamoalar o'yinlari birinchi chiqadi (yulduzcha bilan), qolgani o'z tartibida.
  const isFav = (g: Game) => favIds.includes(crestId(g.logo1) ?? -1) || favIds.includes(crestId(g.logo2) ?? -1);
  const games = [...all.filter(isFav), ...all.filter((g) => !isFav(g))];

  // Football-data o'yinlarida aniq logotip bor; qolganlari uchun nom bo'yicha qidiramiz.
  const need = games.filter((g) => !g.logo1 || !g.logo2);
  const logos = await getTeamLogos(need.flatMap((g) => [g.team1, g.team2])).catch(() => ({} as Record<string, string | null>));

  return (
    <aside aria-labelledby="oyinlar" className="rounded border border-line bg-surface p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 id="oyinlar" className="text-lg font-extrabold tracking-tight">
          Bugungi o'yinlar
        </h2>
        <Link href="/oyinlar" className="text-sm font-semibold text-accent underline underline-offset-4">
          Barchasi
        </Link>
      </div>
      <ul className="space-y-3">
        {games.map((g) => {
          const c = getCategory(g.category);
          const hasScore = g.score1 !== null && g.score2 !== null;
          return (
            <li key={g.id} className="border-b border-line pb-3 last:border-0 last:pb-0">
              <div className="mb-1 flex items-center gap-2 text-xs text-muted">
                <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: c?.color }} aria-hidden="true" />
                {isFav(g) && <span className="font-bold text-[#E0A100]" title="Sevimli jamoa o'yini">★</span>}
                <span>{c?.name}</span>
                {g.status === "jonli" && <span className="ml-auto font-bold text-[#C93B3B]">● jonli</span>}
                {g.status !== "jonli" && (
                  <span className="ml-auto">{g.status === "tugadi" ? "Tugadi" : g.time || STATUS_LABEL[g.status]}</span>
                )}
              </div>
              <div className="flex items-center justify-between gap-2 text-sm font-semibold">
                <span className="flex items-center gap-1.5">
                  <TeamCrest src={g.logo1 ?? logos[g.team1] ?? null} name={g.team1} size="sm" eager />
                  {g.team1}
                </span>
                <span className="shrink-0 tabular-nums">{hasScore ? `${g.score1} : ${g.score2}` : g.time || "—"}</span>
                <span className="flex items-center justify-end gap-1.5 text-right">
                  {g.team2}
                  <TeamCrest src={g.logo2 ?? logos[g.team2] ?? null} name={g.team2} size="sm" eager />
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
