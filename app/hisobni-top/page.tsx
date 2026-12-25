import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import TeamCrest from "@/components/TeamCrest";
import LeagueBadge from "@/components/LeagueBadge";
import { formatDate, formatShortDate, matchDayOf, todayTashkent, shiftDate } from "@/lib/format";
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
import { loadAllBundles } from "@/lib/team-data";
import { forecast, percents } from "@/lib/match-model";
import PromoJoin from "@/components/PromoJoin";
import { getJoined, getPromos, isActive, multiplierFor } from "@/lib/promos";
import { FOOTBALL_LEAGUES } from "@/lib/sports-api";
import { rateTeam } from "@/lib/team-rating";
import { USER_SESSION_COOKIE, verifyUserSession } from "@/lib/user-auth";
import { getUserById } from "@/lib/users";
import { joinPromoAction, savePredictionAction } from "./actions";

export const metadata: Metadata = {
  title: "Hisobni top",
  description: "O'yin hisobini toping, ochko to'plang va reytingda yetakchilar qatoriga chiqing.",
  alternates: { canonical: "/hisobni-top" },
};
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ tab?: string; davr?: string; id?: string; saved?: string; xato?: string; qoshildi?: string }> };

const ERRORS: Record<string, string> = {
  hisob: `Hisobni 0 dan ${MAX_GOALS} gacha butun sonlar bilan kiriting.`,
  yopiq: "Bu o'yin boshlangan, hisobni o'zgartirib bo'lmaydi.",
  limit: "Juda ko'p urinish. Birozdan keyin qayta urinib ko'ring.",
  shart: "Qo'shilish uchun avval aksiya shartlarini o'qib chiqing.",
  aksiya: "Bu aksiya tugagan yoki topilmadi.",
  aniqlanmadi: "O'yin aniqlanmadi, hisob saqlanmadi. Sahifani yangilab qayta urinib ko'ring.",
};

function PointsChip({ points, mult }: { points: number | null; mult?: number }) {
  if (points === null) return <span className="rounded-full bg-bg px-2.5 py-0.5 text-xs font-bold text-muted">kutilmoqda</span>;
  const cls = points >= 5 ? "bg-[#1B8A4B] text-white" : points >= 3 ? "bg-[#2B6CB0] text-white" : points >= 1 ? "bg-[#E0A100] text-black" : "bg-line text-muted";
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${cls}`}>
      +{points}
      {mult && mult > 1 ? ` (x${mult})` : ""}
    </span>
  );
}

export default async function PredictPage({ searchParams }: Props) {
  const sp = await searchParams;
  const tab = sp.tab === "mening" || sp.tab === "reyting" ? sp.tab : "oyin";
  const davr = sp.davr === "oy" || sp.davr === "hafta" || sp.davr === "aksiya" ? sp.davr : "hammasi";

  const userId = await verifyUserSession((await cookies()).get(USER_SESSION_COOKIE)?.value);
  const [bundles, user, preds, logos, promos] = await Promise.all([
    loadAllBundles(),
    userId ? getUserById(userId) : null,
    userId ? getUserPredictions(userId) : Promise.resolve({} as Record<string, Prediction>),
    getLeagueLogos().catch(() => ({} as Record<string, string>)),
    getPromos(),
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
  const shown = upcoming.slice(0, 90);
  const byDate = new Map<string, typeof shown>();
  for (const x of shown) {
    const d = matchDayOf(x.m.date, x.m.time);
    byDate.set(d, [...(byDate.get(d) ?? []), x]);
  }

  // Maydon prognozi (reyting + jadval asosida): har bir ko'rsatilgan o'yin uchun
  const forecasts = new Map<string, { score: string; pct: [number, number, number] }>();
  if (tab === "oyin") {
    for (const x of shown) {
      const def = FOOTBALL_LEAGUES.find((l) => l.key === x.key);
      const [rh, ra] = await Promise.all([rateTeam(x.m.team1, def), rateTeam(x.m.team2, def)]);
      const f = forecast(rh, ra);
      forecasts.set(x.m.id, { score: `${f.likely[0]}:${f.likely[1]}`, pct: percents(f) });
    }
  }

  const activePromos = promos.filter((p) => isActive(p, today));
  const chosenPromo = davr === "aksiya" ? promos.find((p) => p.id === sp.id) ?? activePromos[0] : undefined;
  const totals = totalsFor(preds, bundles, {}, promos);
  const rows = tab === "mening" ? myRows(preds, bundles, promos).slice(0, 60) : [];
  const joined = chosenPromo ? await getJoined(chosenPromo.id) : [];
  const leaders =
    tab === "reyting"
      ? await getLeaderboard(bundles, {
          promos,
          ...(davr === "oy" ? { monthPrefix: today.slice(0, 7) } : {}),
          ...(davr === "hafta" ? { from: shiftDate(today, -6), to: today } : {}),
          ...(davr === "aksiya" && chosenPromo ? { promo: chosenPromo, onlyUsers: joined } : {}),
        })
      : [];
  const myRank = userId ? leaders.findIndex((l) => l.userId === userId) + 1 : 0;
  const now = Date.now();

  const tabs = [
    { key: "oyin", label: "Hisobni toping" },
    { key: "mening", label: "Mening hisoblarim" },
    { key: "reyting", label: "Reyting" },
  ];
  const input = "w-12 rounded-lg border border-line bg-bg px-1 py-2 text-center text-lg font-extrabold tabular-nums";

  return (
    <div>
      <header className="mb-6 border-b border-line pb-6">
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Hisobni top <span aria-hidden="true">🎯</span></h1>
        <p className="mt-2 max-w-2xl text-muted">
          O'yin boshlanishidan oldin hisobni toping (yozing) va ochko to'plang. Eng ko'p ochko to'plaganlar reytingda va aksiyalarda sovrin uchun kurashadi.
        </p>
        <ul className="mt-4 grid max-w-2xl grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          {[
            ["5", "aniq hisob"],
            ["3", "natija + to'plar farqi"],
            ["2", "to'g'ri natija"],
            ["1", "bir jamoa to'plari"],
          ].map(([n, t]) => (
            <li key={t} className="rounded-xl border border-line bg-surface px-3 py-2">
              <span className="block font-display text-2xl leading-none text-accent">+{n}</span>
              <span className="text-xs text-muted">{t}</span>
            </li>
          ))}
        </ul>
        {user ? (
          <div className="mt-4 flex flex-wrap gap-2 text-sm font-semibold">
            <span className="rounded-full border border-line bg-surface px-3 py-1">Ochko: {totals.points}</span>
            <span className="rounded-full border border-line bg-surface px-3 py-1">Aniq hisob: {totals.exact}</span>
            <span className="rounded-full border border-line bg-surface px-3 py-1">O'yinlar: {totals.total}</span>
          </div>
        ) : (
          <p className="mt-4">
            <Link href="/kirish" className="inline-block rounded bg-hl px-4 py-2 font-bold text-ink hover:opacity-90">
              O'ynash uchun kiring
            </Link>
          </p>
        )}
      </header>

      {activePromos.length > 0 && (
        <section aria-label="Aksiyalar" className="mb-6 grid gap-3 sm:grid-cols-2">
          {activePromos.map((p) => (
            <Link
              key={p.id}
              href={`/hisobni-top?tab=reyting&davr=aksiya&id=${p.id}`}
              className="block rounded-2xl bg-gradient-to-br from-[#0a1424] via-[#0d2a2c] to-[#0e3a2b] p-4 text-white shadow-card hover:opacity-95"
            >
              <span className="inline-block rounded-full bg-hl px-2.5 py-0.5 text-xs font-extrabold text-ink">AKSIYA · ochko x{p.multiplier}</span>
              <h2 className="mt-2 font-display text-xl uppercase leading-tight">{p.title}</h2>
              {p.desc && <p className="mt-1 text-sm text-white/75">{p.desc}</p>}
              <p className="mt-2 text-xs text-white/60">
                {formatShortDate(p.from)} – {formatShortDate(p.to)} · {p.league === "all" ? "barcha musobaqalar" : FOOTBALL_LEAGUES.find((l) => l.key === p.league)?.label ?? p.league}
              </p>
              {p.prize && <p className="mt-1 text-sm font-bold text-[#7be0a4]">🎁 {p.prize}</p>}
            </Link>
          ))}
        </section>
      )}

      <nav aria-label="Bo'limlar" className="mb-6 flex flex-wrap gap-1 border-b border-line">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={t.key === "oyin" ? "/hisobni-top" : `/hisobni-top?tab=${t.key}`}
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

      {tab === "oyin" &&
        (shown.length === 0 ? (
          <p className="rounded-xl border border-line bg-surface p-6 text-muted">
            Yaqin 7 kunda hisobi topiladigan o'yin topilmadi. Ligalar jadvali admin tomonidan yuklangach (yoki yangi tur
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
                          {multiplierFor(promos, m.date, key) > 1 && (
                            <span className="rounded-full bg-hl px-2 py-0.5 text-[0.65rem] font-extrabold text-ink">x{multiplierFor(promos, m.date, key)}</span>
                          )}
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
                                Hisobingiz: <b className="text-base text-ink tabular-nums">{pred.a}:{pred.b}</b>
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
                        {forecasts.get(m.id) && (
                          <p className="mt-2 text-center text-xs text-muted">
                            Maydon tahlili: kutilgan hisob <b className="text-ink">{forecasts.get(m.id)!.score}</b> · G'alaba {forecasts.get(m.id)!.pct[0]}% · Durang {forecasts.get(m.id)!.pct[1]}% · {forecasts.get(m.id)!.pct[2]}%
                          </p>
                        )}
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
            Hisoblaringizni ko'rish uchun <Link href="/kirish" className="font-semibold text-accent underline underline-offset-4">kiring</Link>.
          </p>
        ) : rows.length === 0 ? (
          <p className="rounded-xl border border-line bg-surface p-6 text-muted">Hali hisob yozmagansiz. «Hisobni toping» bo'limidan boshlang.</p>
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
                  <PointsChip points={r.points} mult={r.mult} />
                </span>
              </div>
            ))}
          </div>
        ))}

      {tab === "reyting" && (
        <div>
          <div className="mb-4 flex flex-wrap gap-2 text-sm font-semibold">
            {[
              ["hammasi", "Butun vaqt", "/hisobni-top?tab=reyting"],
              ["oy", "Shu oy", "/hisobni-top?tab=reyting&davr=oy"],
              ["hafta", "So'nggi 7 kun", "/hisobni-top?tab=reyting&davr=hafta"],
            ].map(([k, label, href]) => (
              <Link key={k} href={href} className={`rounded border px-3 py-1.5 ${davr === k ? "border-ink bg-ink text-bg" : "border-line bg-surface hover:bg-bg"}`}>
                {label}
              </Link>
            ))}
            {promos.map((p) => (
              <Link key={p.id} href={`/hisobni-top?tab=reyting&davr=aksiya&id=${p.id}`} className={`rounded border px-3 py-1.5 ${chosenPromo?.id === p.id ? "border-hl bg-hl text-ink" : "border-line bg-surface hover:bg-bg"}`}>
                🎁 {p.title}
              </Link>
            ))}
          </div>
          {chosenPromo && (
            <div className="mb-4 rounded-xl border border-hl bg-hl/10 p-4 text-sm">
              <p className="font-extrabold">{chosenPromo.title} · ochko x{chosenPromo.multiplier}</p>
              {chosenPromo.desc && <p className="mt-1 text-muted">{chosenPromo.desc}</p>}
              <p className="mt-1 text-muted">
                {formatDate(chosenPromo.from)} – {formatDate(chosenPromo.to)}
              </p>
              {chosenPromo.prize && <p className="mt-1 font-bold">🎁 {chosenPromo.prize}</p>}
              <p className="mt-2 text-muted">
                Qatnashuvchilar: <b className="text-ink">{joined.length}</b>
                {leaders[0] && (
                  <>
                    {" "}· Yetakchi: <b className="text-ink">{leaders[0].nickname}</b> ({leaders[0].points} ochko)
                  </>
                )}
              </p>
              {sp.qoshildi === "1" && <p className="mt-2 font-bold text-[#1B8A4B]">Siz aksiyaga qo'shildingiz! Omad yor bo'lsin.</p>}
              {user ? (
                userId && joined.includes(userId) ? (
                  <p className="mt-1 font-semibold">
                    ✅ Siz aksiyada qatnashyapsiz.{" "}
                    {myRank > 0 ? `Siz ${myRank}-o'rindasiz: ${leaders[myRank - 1].points} ochko.` : "O'yinlar tugagach ochko shu yerda ko'rinadi."}
                  </p>
                ) : chosenPromo.to < today ? (
                  <p className="mt-1 font-semibold text-muted">Aksiya tugagan, qo'shilib bo'lmaydi.</p>
                ) : (
                  <PromoJoin rules={chosenPromo.rules ?? ""} file={chosenPromo.file} action={joinPromoAction.bind(null, chosenPromo.id)} />
                )
              ) : (
                <p className="mt-2">
                  <Link href="/kirish" className="inline-block rounded bg-hl px-4 py-2 font-bold text-ink hover:opacity-90">
                    Aksiyada qatnashish uchun saytga kiring
                  </Link>
                  <span className="mt-1 block text-xs text-muted">Aksiyada faqat ro'yxatdan o'tgan va saytga kirgan foydalanuvchilar qatnasha oladi.</span>
                </p>
              )}
            </div>
          )}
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
