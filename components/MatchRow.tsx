import Link from "next/link";
import TeamCrest from "./TeamCrest";
import { teamHref } from "@/lib/team-data";
import { shortTeamName } from "@/lib/team-name";
import type { GameStatus } from "@/lib/games";

// Bitta o'yin qatori: chapda vaqt/holat, o'rtada jamoalar va hisob "tabloci".
// Telefonda jamoa logotipi tepada, nomi pastda (ikki qatorgacha); keng ekranda esa yonma-yon.
// O'yinlar markazida ham, liga va jamoa sahifalaridagi natijalar ro'yxatida ham shu bir xil qator ishlatiladi.
// Jamoa nomi qisqa ko'rinishda chiqadi ("Manchester United FC" -> "Man United"), to'liq nomi sichqoncha tagida (title).

type Props = {
  team1: string;
  team2: string;
  crest1?: string | null;
  crest2?: string | null;
  score1: number | null;
  score2: number | null;
  status: GameStatus;
  time: string;
  dateLabel?: string; // masalan "30 noy" - natijalar ro'yxatida
  bordered?: boolean;
};

export default function MatchRow({
  team1,
  team2,
  crest1,
  crest2,
  score1,
  score2,
  status,
  time,
  dateLabel,
  bordered = true,
}: Props) {
  const hasScore = score1 !== null && score2 !== null;
  const live = status === "jonli";
  const done = status === "tugadi";
  const win1 = done && hasScore && score1! > score2!;
  const win2 = done && hasScore && score2! > score1!;
  // Jamoa sahifasi bor jamoalar (football-data logotipi bor) bosiladigan havola bo'ladi.
  const href1 = teamHref(crest1, team1);
  const href2 = teamHref(crest2, team2);

  const name = (full: string, href: string | null, win: boolean, lose: boolean, align: "right" | "left") => {
    const cls = `line-clamp-2 min-w-0 break-words text-center text-[0.8rem] leading-tight sm:truncate sm:text-base ${
      align === "right" ? "sm:text-right" : "sm:text-left"
    } ${win ? "font-extrabold text-ink" : lose ? "font-semibold text-muted" : "font-bold text-ink"}`;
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
  };

  return (
    <div
      className={`grid grid-cols-[3.4rem_1fr_auto_1fr] items-center gap-x-2 px-3 py-3.5 transition-colors hover:bg-bg/70 sm:grid-cols-[5.5rem_1fr_auto_1fr] sm:gap-x-4 sm:px-5 ${
        bordered ? "border-t border-line" : ""
      }`}
    >
      {/* Vaqt / holat */}
      <div className="flex flex-col items-start gap-0.5 text-xs leading-tight">
        {dateLabel && <span className="font-semibold text-muted">{dateLabel}</span>}
        {live ? (
          <span className="inline-flex items-center gap-1.5 rounded-md bg-[#C93B3B] px-1.5 py-0.5 text-[0.65rem] font-extrabold uppercase tracking-wide text-white sm:px-2 sm:text-xs">
            <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-70" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-white" />
            </span>
            Jonli
          </span>
        ) : done ? (
          <span className="text-[0.65rem] font-bold uppercase tracking-wider text-muted sm:text-xs">
            {dateLabel ? time : "Tugadi"}
          </span>
        ) : (
          <span className="font-display text-base font-bold tabular-nums text-accent sm:text-xl">{time || "—"}</span>
        )}
      </div>

      {/* 1-jamoa (logotip hisobga yaqin tomonda) */}
      <div className="flex min-w-0 flex-col items-center gap-1.5 sm:flex-row-reverse sm:justify-start sm:gap-3">
        <TeamCrest src={crest1} name={team1} size="lg" />
        {name(team1, href1, win1, win2, "right")}
      </div>

      {/* Hisob */}
      <div
        className={`min-w-[4.4rem] rounded-xl px-2.5 py-1.5 text-center font-display text-xl font-bold tabular-nums sm:min-w-[5.5rem] sm:text-2xl ${
          live
            ? "bg-[#C93B3B]/15 text-[#C93B3B] ring-1 ring-[#C93B3B]/30"
            : hasScore
            ? "bg-ink text-bg"
            : "text-sm font-semibold uppercase tracking-widest text-muted sm:text-base"
        }`}
        aria-label={hasScore ? `Hisob ${score1} ${score2}` : "Hali boshlanmagan"}
      >
        {hasScore ? `${score1} : ${score2}` : "vs"}
      </div>

      {/* 2-jamoa */}
      <div className="flex min-w-0 flex-col items-center gap-1.5 sm:flex-row sm:justify-start sm:gap-3">
        <TeamCrest src={crest2} name={team2} size="lg" />
        {name(team2, href2, win2, win1, "left")}
      </div>
    </div>
  );
}
