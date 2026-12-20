import Link from "next/link";
import TeamCrest from "./TeamCrest";
import { teamHref } from "@/lib/team-data";
import { shortTeamName } from "@/lib/team-name";
import type { GameStatus } from "@/lib/games";

// O'yinlar markazi qatori (championat.asia uslubida): kompyuterda "1-jamoa [gerb][gerb] 2-jamoa ... holat ... hisob",
// telefonda esa ikki qatorli (har jamoa o'z qatorida, hisoblar o'ngda). G'olib jamoa va hisob qalin yoziladi.

type Props = {
  team1: string;
  team2: string;
  crest1?: string | null;
  crest2?: string | null;
  score1: number | null;
  score2: number | null;
  status: GameStatus;
  time: string;
};

function Name({ full, href, strong, dim, className = "" }: { full: string; href: string | null; strong: boolean; dim: boolean; className?: string }) {
  const cls = `truncate ${strong ? "font-extrabold text-ink" : dim ? "font-medium text-muted" : "font-semibold text-ink"} ${className}`;
  const text = shortTeamName(full);
  return href ? (
    <Link href={href} title={full} className={`${cls} hover:underline`}>
      {text}
    </Link>
  ) : (
    <span title={full} className={cls}>
      {text}
    </span>
  );
}

export default function GameCenterRow({ team1, team2, crest1, crest2, score1, score2, status, time }: Props) {
  const has = score1 !== null && score2 !== null;
  const live = status === "jonli";
  const done = status === "tugadi";
  const w1 = done && has && score1! > score2!;
  const w2 = done && has && score2! > score1!;
  const href1 = teamHref(crest1, team1);
  const href2 = teamHref(crest2, team2);
  const statusText = live ? "Jonli" : done ? "tugadi" : time || "—";
  const statusCls = live ? "font-extrabold text-[#E5484D]" : done ? "text-muted" : "font-bold tabular-nums text-ink";

  return (
    <div className="border-t border-line transition-colors hover:bg-bg/70">
      {/* Kompyuter */}
      <div className="hidden grid-cols-[1fr_auto_auto_1fr_5.5rem_4.5rem] items-center gap-x-3 px-5 py-2.5 sm:grid">
        <div className="flex min-w-0 justify-end text-[0.95rem]">
          <Name full={team1} href={href1} strong={w1} dim={w2} />
        </div>
        <TeamCrest src={crest1} name={team1} size="md" />
        <TeamCrest src={crest2} name={team2} size="md" />
        <div className="flex min-w-0 text-[0.95rem]">
          <Name full={team2} href={href2} strong={w2} dim={w1} />
        </div>
        <span className={`text-right text-sm ${statusCls}`}>{statusText}</span>
        <span className={`text-right text-base tabular-nums ${live ? "font-extrabold text-[#E5484D]" : "font-bold text-ink"}`}>
          {has ? (
            <>
              <span className={w2 ? "font-medium text-muted" : ""}>{score1}</span>
              <span className="mx-1 text-muted">–</span>
              <span className={w1 ? "font-medium text-muted" : ""}>{score2}</span>
            </>
          ) : (
            <span className="text-muted">–</span>
          )}
        </span>
      </div>

      {/* Telefon */}
      <div className="grid grid-cols-[3.4rem_1fr_auto] items-center gap-x-3 px-3 py-3 sm:hidden">
        <span className={`text-xs leading-tight ${statusCls}`}>{statusText}</span>
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="flex min-w-0 items-center gap-2 text-sm">
            <TeamCrest src={crest1} name={team1} size="sm" />
            <Name full={team1} href={href1} strong={w1} dim={w2} />
          </span>
          <span className="flex min-w-0 items-center gap-2 text-sm">
            <TeamCrest src={crest2} name={team2} size="sm" />
            <Name full={team2} href={href2} strong={w2} dim={w1} />
          </span>
        </div>
        <div className={`flex flex-col gap-1.5 text-right text-sm tabular-nums ${live ? "font-extrabold text-[#E5484D]" : "font-bold text-ink"}`}>
          <span className={w2 ? "font-medium text-muted" : ""}>{has ? score1 : "–"}</span>
          <span className={w1 ? "font-medium text-muted" : ""}>{has ? score2 : "–"}</span>
        </div>
      </div>
    </div>
  );
}
