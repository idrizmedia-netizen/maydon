import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import TeamCrest from "@/components/TeamCrest";
import LeagueBadge from "@/components/LeagueBadge";
import { formatDate, formatShortDate, todayTashkent, shiftDate } from "@/lib/format";
import { getLeagueLogos, type LeagueMatch } from "@/lib/league-store";
import {
  getLeaderboard,
  getUserPredictions,
  isOpen,
  type Prediction,
  kickoffMs,
  myRows,
  totalsFor,
  MAX_GOALS,
} from "@/lib/predictions";
import { loadLeagueBundles } from "@/lib/team-data";
import { USER_SESSION_COOKIE, verifyUserSession } from "@/lib/user-auth";
import { getUserById } from "@/lib/users";
import { savePredictionAction } from "./actions";

export const metadata: Metadata = {
  title: "Bashorat o'yini",
  description: "O'yin hisobini bashorat qiling, ochko to'plang va reytingda yetakchilar qatoriga chiqing.",
  alternates: { canonical: "/bashorat" },
};
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ tab?: string; davr?: string; saved?: string; xato?: string }> };

const ERRORS: Record<string, string> = {
  hisob: `Hisobni 0 dan ${MAX_GOALS} gacha butun sonlar bilan kiriting.`,
  yopiq: "Bu o'yin boshlangan, bashoratni o'zgartirib bo'lmaydi.",
  limit: "Juda ko'p urinish. Birozdan keyin qayta urinib ko'ring.",
};

function PointsChip({ points }: { points: number | null }) {
  if (points === null) return <span className="rounded-full bg-bg px-2.5 py-0.5 text-xs font-bold text-muted">kutilmoqda</span>;
  const cls = points === 3 ? "bg-[#1B8A4B] text-white" : points === 1 ? "bg-[#E0A100] text-black" : "bg-line text-muted";
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${cls}`}>+{points}</span>;
}

export default async function PredictPage({ searchParams }: Props) {
  const sp = await searchParams;
  const tab = sp.tab === "mening" || sp.tab === "reyting" ? sp.tab : "bashorat";
  const month = sp.davr === "oy";

  const userId = await verifyUserSession((await cookies()).get(USER_SESSION_COOKIE)?.value);
  const [bundles, user, preds, logos] = await Promise.all([
    loadLeagueBundles(),
    userId ? getUserById(userId) : null,
    userId ? getUserPredictions(userId) : Promise.resolve({} as Record<string, Prediction>),
    getLeagueLogos().catch(() => ({} as Record<string, string>)),
  ]);

  const today = todayTashkent();
  const until = shiftDate(today, 7);

  // Yaqin 7 kundagi o'yinlar (hali tugamagan)
  const upcoming: { m: LeagueMatch; label: string; short: string; color: string; key: string }[] = [];
  for (const b of bundles) {
    for (const m of b.matches) {
      if (m.status === "tugadi" || m.date < today || m.date > until) continue;
      upcoming.push({ m, label: b.def.label, short: b.def.short, color: b.def.color, key: b.def.key });
    }
  }
  upcoming.sort((a, b) => kickoffMs(a.m) - kickoffMs(b.m));
  const shown = upcoming.slice(0, 60);
  const byDate = new Map<string, typeof shown>();
  for (const x of shown) byDate.set(x.m.date, [...(byDate.get(x.m.date) ?? []), x]);

  const totals = totalsFor(preds, bundles);
  const rows = tab === "mening" ? myRows(preds, bundles).slice(0, 60) : [];
  const leaders = tab === "reyting" ? await getLeaderboard(bundles, { monthPrefix: month ? today.slice(0, 7) : undefined }) : [];
  const myRank = userId ? leaders.findIndex((l) => l.userId === userId) + 1 : 0;
  const now = Date.now();

  const tabs = [
    { key: "bashorat", label: "Bashorat qilish" },
    { key: "mening", label: "Mening bashoratlarim" },
    { key: "reyting", label: "Reyting" },
  ];
  const input = "w-12 rounded-lg border border-line bg-bg px-1 py-2 text-center text-lg font-extrabold tabular-nums";

  return (
    <div>
      <header className="mb-6 border-b border-line pb-6">
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Bashorat o'yini <span aria-hidden="true">🎯</span></h1>
        <p className="mt-2 max-w-2xl text-muted">
          O'yin boshlanishidan oldin hisobni bashorat qiling. <b className="text-ink">Aniq hisob - 3 ochko</b>,{" "}
          <b className="text-ink">to'g'ri natija (g'alaba yoki durang) - 1 ochko</b>. Eng ko'p ochko to'plaganlar reytingda.
        </p>
        {user ? (
          <div className="mt-4 flex flex-wrap gap-2 text-sm font-semibold">
            <span className="rounded-full border border-line bg-surface px-3 py-1">Ochko: {totals.points}</span>
            <span className="rounded-full border border-line bg-surface px-3 py-1">Aniq hisob: {totals.exact}</span>
            <span className="rounded-full border border-line bg-surface px-3 py-1">Bashoratlar: {totals.total}</span>
          </div>
        ) : (
          <p className="mt-4">
            <Link href="/kirish" className="inline-block rounded bg-hl px-4 py-2 font-bold text-ink hover:opacity-90">
              Bashorat qilish uchun kiring
            </Link>
          </p>
        )}
      </header>

      <nav aria-label="Bo'limlar" className="mb-6 flex flex-wrap gap-1 border-b border-line">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={t.key === "bashorat" ? "/bashorat" : `/bashorat?tab=${t.key}`}
            aria-current={t.key === tab ? "page" : undefined}
            className={`-mb-px border-b-[3px] px-4 py-2.5 text-sm font-semibold ${
              t.key === tab ? "border-hl text-ink" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {sp.xato && ERRORS[sp.xato] && (
        <p role="alert" className="mb-4 rounded border border-[#C93B3B] px-4 py-3 text-sm font-semibold text-[#C93B3B]">
          {ERRORS[sp.xato]}
        </p>
      )}

      {tab === "bashorat" &&
        (shown.length === 0 ? (
          <p className="rounded-xl border border-line bg-surface p-6 text-muted">
            Yaqin 7 kunda bashorat qilinadigan o'yin topilmadi. Ligalar jadvali admin tomonidan yuklangach (yoki yangi tur
            boshlangach) o'yinlar shu yerda paydo bo'ladi.
          </p>
        ) : (
          <div className="space-y-8">
            {Array.from(byDate, ([date, items]) => (
              <section key={date} aria-label={formatDate(date)}>
                <h2 className="mb-3 text-sm font-extrabold uppercase tracking-wide text-muted">{formatDate(date)}</h2>
                <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-sm">
                  {items.map(({ m, label, short, color, key }, i) => {
                    const pred = preds[m.id];
                    const open = isOpen(m, now);
                    return (
                      <div key={m.id} id={`m-${m.id}`} className={`px-3 py-3 sm:px-4 ${i > 0 ? "border-t border-line" : ""}`}>
                        <div className="mb-2 flex items-center gap-2 text-xs text-muted">
                          <LeagueBadge short={short} color={color} logo={logos[key]} size="sm" />
                          <span className="truncate font-semibold">{label}</span>
                          <span className="ml-auto shrink-0">{m.time || "—"}</span>
                        </div>
                        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
                          <div className="flex min-w-0 items-center justify-end gap-2 text-right">
                            <span className="truncate text-sm font-semibold sm:text-base">{m.team1}</span>
                            <TeamCrest src={m.crest1} name={m.team1} size="md" />
                          </div>

                          <div className="flex min-w-[8.5rem] flex-col items-center gap-1.5">
                            {user && open ? (
                              <form action={savePredictionAction.bind(null, m.id)} className="flex flex-col items-center gap-1.5">
                                <div className="flex items-center gap-1.5">
                                  <input name="s1" type="number" inputMode="numeric" min={0} max={MAX_GOALS} required defaultValue={pred?.a} aria-label={`${m.team1} to'plari`} className={input} />
                                  <span className="font-extrabold text-muted">:</span>
                                  <input name="s2" type="number" inputMode="numeric" min={0} max={MAX_GOALS} required defaultValue={pred?.b} aria-label={`${m.team2} to'plari`} className={input} />
                                </div>
                                <button type="submit" className="rounded bg-ink px-3.5 py-1 text-xs font-bold text-bg hover:opacity-90">
                                  {pred ? "Yangilash" : "Saqlash"}
                                </button>
                                {sp.saved === m.id && <span className="text-xs font-bold text-[#1B8A4B]">✓ Saqlandi</span>}
                              </form>
                            ) : pred ? (
                              <span className="text-sm text-muted">
                                Bashoratingiz: <b className="text-base text-ink tabular-nums">{pred.a}:{pred.b}</b>
                                {!open && <span className="block text-center text-xs">o'yin yopiq</span>}
                              </span>
                            ) : (
                              <span className="text-sm font-bold text-muted">{open ? "vs" : "yopiq"}</span>
                            )}
                          </div>

                          <div className="flex min-w-0 items-center gap-2">
                            <TeamCrest src={m.crest2} name={m.team2} size="md" />
                            <span className="truncate text-sm font-semibold sm:text-base">{m.team2}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        ))}

      {tab === "mening" &&
        (!user ? (
          <p className="rounded-xl border border-line bg-surface p-6 text-muted">
            Bashoratlaringizni ko'rish uchun <Link href="/kirish" className="font-semibold text-accent underline underline-offset-4">kiring</Link>.
          </p>
        ) : rows.length === 0 ? (
          <p className="rounded-xl border border-line bg-surface p-6 text-muted">Hali bashorat qilmagansiz. «Bashorat qilish» bo'limidan boshlang.</p>
        ) : (
          <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-sm">
            {rows.map((r, i) => (
              <div key={r.matchId} className={`grid grid-cols-[3.5rem_1fr_auto] items-center gap-3 px-3 py-3 sm:px-4 ${i > 0 ? "border-t border-line" : ""}`}>
                <span className="text-xs text-muted">{r.match ? formatShortDate(r.match.date) : "—"}</span>
                {r.match ? (
                  <span className="flex min-w-0 items-center gap-2 text-sm font-semibold">
                    <TeamCrest src={r.match.crest1} name={r.match.team1} size="sm" />
                    <span className="truncate">{r.match.team1} - {r.match.team2}</span>
                    <TeamCrest src={r.match.crest2} name={r.match.team2} size="sm" />
                  </span>
                ) : (
                  <span className="text-sm text-muted">O'yin ma'lumoti topilmadi</span>
                )}
                <span className="flex items-center gap-2 text-sm">
                  <span className="tabular-nums text-muted">
                    siz <b className="text-ink">{r.pred.a}:{r.pred.b}</b>
                    {r.match && r.match.score1 !== null && r.match.status === "tugadi" && (
                      <> · natija <b className="text-ink">{r.match.score1}:{r.match.score2}</b></>
                    )}
                  </span>
                  <PointsChip points={r.points} />
                </span>
              </div>
            ))}
          </div>
        ))}

      {tab === "reyting" && (
        <div>
          <div className="mb-4 flex gap-2 text-sm font-semibold">
            <Link href="/bashorat?tab=reyting" className={`rounded border px-3 py-1.5 ${!month ? "border-ink bg-ink text-bg" : "border-line bg-surface hover:bg-bg"}`}>Butun vaqt</Link>
            <Link href="/bashorat?tab=reyting&davr=oy" className={`rounded border px-3 py-1.5 ${month ? "border-ink bg-ink text-bg" : "border-line bg-surface hover:bg-bg"}`}>Shu oy</Link>
          </div>
          {leaders.length === 0 ? (
            <p className="rounded-xl border border-line bg-surface p-6 text-muted">
              Reyting hali bo'sh: ochko o'yinlar tugagach hisoblanadi. Birinchi bo'ling!
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-line bg-surface shadow-sm">
              <table className="w-full min-w-[320px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-line bg-bg text-xs font-bold uppercase tracking-wide text-muted">
                    <th className="w-12 py-2.5 pl-3 text-left">#</th>
                    <th className="py-2.5 text-left">Ishtirokchi</th>
                    <th className="hidden w-20 py-2.5 text-center sm:table-cell" title="Aniq hisoblar">Aniq</th>
                    <th className="hidden w-24 py-2.5 text-center sm:table-cell">Hisoblangan</th>
                    <th className="w-16 py-2.5 pr-3 text-center">Ochko</th>
                  </tr>
                </thead>
                <tbody>
                  {leaders.map((l, i) => (
                    <tr key={l.userId} className={`border-t border-line ${l.userId === userId ? "bg-hl/15" : "hover:bg-bg"}`}>
                      <td className="py-2.5 pl-3 font-extrabold tabular-nums">{i < 3 ? ["🥇", "🥈", "🥉"][i] : i + 1}</td>
                      <td className="py-2.5">
                        <span className="flex items-center gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-line bg-bg text-xs font-bold">
                            {l.avatar ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={l.avatar} alt="" className="h-full w-full object-cover" />
                            ) : (
                              l.nickname[0]?.toUpperCase()
                            )}
                          </span>
                          <span className="font-semibold">{l.nickname}{l.userId === userId ? " (siz)" : ""}</span>
                        </span>
                      </td>
                      <td className="hidden py-2.5 text-center tabular-nums sm:table-cell">{l.exact}</td>
                      <td className="hidden py-2.5 text-center tabular-nums sm:table-cell">{l.settled}</td>
                      <td className="py-2.5 pr-3 text-center text-base font-extrabold tabular-nums">{l.points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {user && leaders.length > 0 && myRank === 0 && (
            <p className="mt-3 text-sm text-muted">Siz hali reytingda yo'qsiz: ochko o'yinlar tugagach hisoblanadi.</p>
          )}
        </div>
      )}
    </div>
  );
}
