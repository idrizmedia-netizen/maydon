import TeamCrest from "./TeamCrest";
import type { GameStatus } from "@/lib/games";

// Bitta o'yin qatori: chapda vaqt/holat, o'rtada "Jamoa 1 [logo]  hisob  [logo] Jamoa 2".
// O'yinlar markazida ham, liga sahifasidagi natijalar ro'yxatida ham shu bir xil qator ishlatiladi.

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

  return (
    <div
      className={`grid grid-cols-[3.25rem_1fr_auto_1fr] items-center gap-2 px-3 py-3 sm:grid-cols-[4.5rem_1fr_auto_1fr] sm:gap-4 sm:px-4 ${
        bordered ? "border-t border-line" : ""
      }`}
    >
      <div className="text-xs leading-tight text-muted sm:text-sm">
        {dateLabel && <div className="font-semibold">{dateLabel}</div>}
        {live ? (
          <span className="inline-flex items-center gap-1 font-bold text-[#C93B3B]">
            <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#C93B3B] opacity-60" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#C93B3B]" />
            </span>
            jonli
          </span>
        ) : done ? (
          <span>{dateLabel ? time : "Tugadi"}</span>
        ) : (
          <span>{time || "—"}</span>
        )}
      </div>

      <div className="flex min-w-0 items-center justify-end gap-2 text-right">
        <span className={`truncate text-sm sm:text-base ${win1 ? "font-extrabold" : "font-semibold"}`}>{team1}</span>
        <TeamCrest src={crest1} name={team1} size="md" />
      </div>

      <div
        className={`min-w-[4.25rem] rounded-lg px-2.5 py-1.5 text-center text-sm font-extrabold tabular-nums sm:min-w-[5rem] sm:text-base ${
          live ? "bg-[#C93B3B]/10 text-[#C93B3B]" : hasScore ? "bg-bg" : "text-muted"
        }`}
      >
        {hasScore ? `${score1} : ${score2}` : "vs"}
      </div>

      <div className="flex min-w-0 items-center gap-2">
        <TeamCrest src={crest2} name={team2} size="md" />
        <span className={`truncate text-sm sm:text-base ${win2 ? "font-extrabold" : "font-semibold"}`}>{team2}</span>
      </div>
    </div>
  );
}
