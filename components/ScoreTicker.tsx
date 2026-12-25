import Link from "next/link";
import LiveRefresh from "./LiveRefresh";
import TeamCrest from "./TeamCrest";
import { scheduleAutoSync } from "@/lib/auto-sync";
import { matchDayToday } from "@/lib/format";
import { getGamesForView, type Game } from "@/lib/games";

// Jamoa nomini lentaga sig'adigan qilib qisqartiradi: "Manchester City FC" -> "Manchester City"
function short(name: string): string {
  const s = name.replace(/\b(FC|AFC|CF|SC)\b\.?/g, "").replace(/\s+/g, " ").trim() || name;
  return s.length > 15 ? s.slice(0, 14).trimEnd() + "…" : s;
}

function order(a: Game, b: Game) {
  const rank = (g: Game) => (g.status === "jonli" ? 0 : g.status === "rejalashtirilgan" ? 1 : 2);
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  return `${a.date} ${a.time || "99:99"}`.localeCompare(`${b.date} ${b.time || "99:99"}`);
}

// Header tagidagi "Bugungi o'yinlar" lentasi: jonli hisob, vaqt va natijalar. Har sahifada ko'rinadi.
export default async function ScoreTicker() {
  scheduleAutoSync(); // eskirgan ma'lumotlarni javobdan keyin yangilaydi (qulflar bilan himoyalangan)
  const games = (await getGamesForView(matchDayToday()).catch(() => [])).sort(order).slice(0, 24);
  if (games.length === 0) return null;
  const live = games.some((g) => g.status === "jonli");

  return (
    <section aria-label="Bugungi o'yinlar" className="border-b border-line bg-bg">
      <LiveRefresh active={live} />
      <div className="mx-auto flex max-w-6xl items-stretch gap-3 px-4 py-2.5 sm:px-6">
        <Link
          href="/oyinlar"
          className="flex shrink-0 flex-col items-center justify-center rounded-lg bg-ink px-3 text-bg"
          aria-label="Barcha o'yinlar"
        >
          <span className="font-display text-sm font-bold uppercase leading-none tracking-wider">Bugun</span>
          <span className="mt-1 text-[0.65rem] font-semibold leading-none opacity-80">{games.length} o'yin</span>
        </Link>
        <ul className="no-scrollbar flex min-w-0 flex-1 gap-2.5 overflow-x-auto">
          {games.map((g) => {
            const hasScore = g.score1 !== null && g.score2 !== null;
            const isLive = g.status === "jonli";
            return (
              <li key={g.id} className="shrink-0">
                <Link
                  href="/oyinlar"
                  className={`flex h-full items-center gap-3 rounded-lg border bg-surface px-3 py-1.5 text-sm shadow-sm hover:shadow-md ${
                    isLive ? "border-[#C93B3B]/50" : "border-line"
                  }`}
                >
                  <span className="w-11 shrink-0 text-center text-[0.7rem] font-bold leading-tight">
                    {isLive ? (
                      <span className="text-[#C93B3B]">● jonli</span>
                    ) : g.status === "tugadi" ? (
                      <span className="text-muted">Tugadi</span>
                    ) : (
                      <span className="text-muted">{g.time || "—"}</span>
                    )}
                  </span>
                  <span className="flex flex-col gap-0.5">
                    {[
                      { n: g.team1, logo: g.logo1, s: g.score1 },
                      { n: g.team2, logo: g.logo2, s: g.score2 },
                    ].map((t, i) => (
                      <span key={i} className="flex items-center gap-2">
                        <TeamCrest src={t.logo} name={t.n} size="sm" eager />
                        <span className="w-[6.5rem] truncate font-semibold">{short(t.n)}</span>
                        <span className={`w-4 text-right font-extrabold tabular-nums ${isLive ? "text-[#C93B3B]" : ""}`}>
                          {hasScore ? t.s : ""}
                        </span>
                      </span>
                    ))}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
