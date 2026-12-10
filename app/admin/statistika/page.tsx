import type { Metadata } from "next";
import Link from "next/link";
import { getMostViewed, getAllArticles } from "@/lib/articles";
import { formatDate, formatShortDate, formatViews } from "@/lib/format";
import { kvMode } from "@/lib/kv";
import { getDailyStats, topByPrefix } from "@/lib/stats";
import { FOOTBALL_LEAGUES } from "@/lib/sports-api";
import { getTeamIndex } from "@/lib/team-data";

export const metadata: Metadata = { title: "Statistika" };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ kun?: string }> };

function Bars({ data, label, color }: { data: { date: string; value: number }[]; label: string; color: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <p className="mb-3 text-sm font-extrabold uppercase tracking-wide text-muted">{label}</p>
      <div className="flex h-36 items-end gap-1" role="img" aria-label={`${label}: ${data.map((d) => `${d.date} ${d.value}`).join(", ")}`}>
        {data.map((d) => (
          <div key={d.date} className="group flex h-full min-w-0 flex-1 flex-col justify-end" title={`${formatDate(d.date)}: ${d.value}`}>
            <span className="mb-1 text-center text-[0.65rem] font-bold tabular-nums text-muted">{d.value || ""}</span>
            <span
              className="block w-full rounded-t transition-opacity group-hover:opacity-80"
              style={{ height: `${Math.max(d.value ? 4 : 1, (d.value / max) * 100)}%`, backgroundColor: color, opacity: d.value ? 1 : 0.25 }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-1">
        {data.map((d, i) => (
          <span key={d.date} className="min-w-0 flex-1 truncate text-center text-[0.6rem] text-muted">
            {data.length <= 14 || i % 2 === 0 ? formatShortDate(d.date) : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

function TopList({ title, rows }: { title: string; rows: { label: string; href?: string; count: number }[] }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <p className="mb-3 text-sm font-extrabold uppercase tracking-wide text-muted">{title}</p>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">Hali ma'lumot yo'q.</p>
      ) : (
        <ol className="space-y-1.5 text-sm">
          {rows.map((r, i) => (
            <li key={r.label + i} className="flex items-baseline gap-3">
              <span className="w-5 shrink-0 text-right tabular-nums text-muted">{i + 1}</span>
              {r.href ? (
                <Link href={r.href} target="_blank" className="min-w-0 flex-1 truncate font-semibold hover:underline">
                  {r.label}
                </Link>
              ) : (
                <span className="min-w-0 flex-1 truncate font-semibold">{r.label}</span>
              )}
              <span className="shrink-0 font-extrabold tabular-nums">{formatViews(r.count)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export default async function StatsPage({ searchParams }: Props) {
  const sp = await searchParams;
  const days = sp.kun === "30" ? 30 : sp.kun === "7" ? 7 : 14;
  const mode = kvMode();

  const [stats, articles, topAllTime, teams] = await Promise.all([
    getDailyStats(days),
    getAllArticles().catch(() => []),
    getMostViewed(10).catch(() => []),
    getTeamIndex().catch(() => []),
  ]);

  const totalViews = stats.reduce((s, d) => s + d.views, 0);
  const totalVisitors = stats.reduce((s, d) => s + d.visitors, 0); // kunlik noyob tashrifchilar yig'indisi
  const best = stats.reduce((b, d) => (d.views > b.views ? d : b), stats[0]);

  const titleOf = new Map(articles.map((a) => [a.slug, a.title]));
  const leagueName = new Map(FOOTBALL_LEAGUES.map((l) => [l.key as string, l.label]));
  const teamName = new Map(teams.map((t) => [String(t.id), t.name]));

  const topArticles = topByPrefix(stats, "a:", 10).map((r) => ({
    label: String(titleOf.get(r.id) ?? r.id),
    href: `/yangilik/${r.id}`,
    count: r.count,
  }));
  const topLeagues = topByPrefix(stats, "l:", 8).map((r) => ({
    label: leagueName.get(r.id) ?? r.id,
    href: `/oyinlar/ligalar/${r.id}`,
    count: r.count,
  }));
  const topTeams = topByPrefix(stats, "t:", 8).map((r) => ({
    label: teamName.get(r.id) ?? `Jamoa ${r.id}`,
    href: `/jamoa/${r.id}`,
    count: r.count,
  }));

  const tab = (d: number) =>
    `rounded border px-3 py-1.5 text-sm font-semibold ${
      days === d ? "border-ink bg-ink text-bg" : "border-line bg-surface hover:bg-bg"
    }`;

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold tracking-tight">Statistika</h1>
        <nav aria-label="Davr" className="flex gap-2">
          <Link href="/admin/statistika?kun=7" className={tab(7)}>7 kun</Link>
          <Link href="/admin/statistika" className={tab(14)}>14 kun</Link>
          <Link href="/admin/statistika?kun=30" className={tab(30)}>30 kun</Link>
        </nav>
      </div>

      {mode === "none" && (
        <p role="alert" className="mb-4 rounded border border-[#C93B3B] px-4 py-3 text-sm text-[#C93B3B]">
          Ma'lumotlar bazasi ulanmagan, statistika yig'ilmaydi.
        </p>
      )}

      <p className="mb-5 text-sm text-muted">
        Hisob maqola, liga va jamoa sahifalari ochilishidan olinadi: bir tashrifchi bir sahifani 30 daqiqada bir marta
        sanaladi, botlar sanalmaydi. Statistika shu funksiya deploy qilingan kundan boshlab yig'iladi.
      </p>

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        {[
          { label: `Ko'rishlar (${days} kun)`, value: formatViews(totalViews) },
          { label: "Tashrifchilar (kunlik yig'indi)", value: formatViews(totalVisitors) },
          { label: "Eng gavjum kun", value: best && best.views > 0 ? `${formatShortDate(best.date)} · ${best.views}` : "—" },
        ].map((c) => (
          <div key={c.label} className="rounded-xl border border-line bg-surface p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-muted">{c.label}</p>
            <p className="mt-1 text-3xl font-extrabold tabular-nums">{c.value}</p>
          </div>
        ))}
      </div>

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Bars label="Kunlik ko'rishlar" color="#1B8A4B" data={stats.map((d) => ({ date: d.date, value: d.views }))} />
        <Bars label="Kunlik noyob tashrifchilar" color="#2456C7" data={stats.map((d) => ({ date: d.date, value: d.visitors }))} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <TopList title={`Eng ko'p o'qilgan maqolalar (${days} kun)`} rows={topArticles} />
        <TopList
          title="Eng ko'p o'qilgan maqolalar (butun vaqt)"
          rows={topAllTime.map((a) => ({ label: String(a.title), href: `/yangilik/${a.slug}`, count: Number(a.views) || 0 }))}
        />
        <TopList title={`Ko'p ochilgan ligalar (${days} kun)`} rows={topLeagues} />
        <TopList title={`Ko'p ochilgan jamoalar (${days} kun)`} rows={topTeams} />
      </div>
    </div>
  );
}
