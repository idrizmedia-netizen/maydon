import Link from "next/link";
import { toggleFavoriteTeamAction } from "@/app/jamoa/actions";

export default function FavoriteButton({
  teamId,
  active,
  loggedIn,
  full,
}: {
  teamId: number;
  active: boolean;
  loggedIn: boolean;
  full: boolean; // 5 ta jamoa to'lgan
}) {
  const base = "inline-flex items-center gap-2 rounded border px-4 py-2 text-sm font-bold";
  if (!loggedIn) {
    return (
      <Link href="/kirish" className={`${base} border-line bg-surface hover:bg-bg`}>
        ☆ Sevimli qilish uchun kiring
      </Link>
    );
  }
  if (!active && full) {
    return (
      <span className={`${base} border-line bg-bg text-muted`} title="Ko'pi bilan 5 ta jamoa">
        ☆ 5 ta jamoa to'lgan
      </span>
    );
  }
  return (
    <form action={toggleFavoriteTeamAction.bind(null, teamId)}>
      <button
        type="submit"
        className={`${base} ${active ? "border-[#E0A100] bg-[#E0A100]/15 text-ink" : "border-line bg-surface hover:bg-bg"}`}
        aria-pressed={active}
      >
        <span aria-hidden="true">{active ? "★" : "☆"}</span>
        {active ? "Sevimli jamoa" : "Sevimli qilish"}
      </button>
    </form>
  );
}
