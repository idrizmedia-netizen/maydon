import Link from "next/link";
import ArticleCard from "@/components/ArticleCard";
import GamesWidget from "@/components/GamesWidget";
import ArticleRow from "@/components/ArticleRow";
import { getAllArticles, getArticlesByMedia, getMostViewed } from "@/lib/articles";
import { getGamesForView } from "@/lib/games";
import Image from "next/image";
import LeagueBadge from "@/components/LeagueBadge";
import { dateTashkent, formatDate, formatViews, matchDayToday, todayTashkent } from "@/lib/format";
import { getLeagueLogos } from "@/lib/league-store";
import { FOOTBALL_LEAGUES } from "@/lib/sports-api";
import { getCategory, siteConfig, visibleCategories } from "@/lib/config";
import { scheduleAutoSync } from "@/lib/auto-sync";
import FavoriteTeams from "@/components/FavoriteTeams";
import { getTeamBriefs } from "@/lib/team-data";
import { USER_SESSION_COOKIE, verifyUserSession } from "@/lib/user-auth";
import { getUserById } from "@/lib/users";
import { cookies } from "next/headers";

export const maxDuration = 60; // o'yinlarni avtomatik yangilash javobdan keyin ishlaydi

export default async function HomePage() {
  scheduleAutoSync();
  // Bir-biriga bog'liq bo'lmagan so'rovlar parallel ketadi (sahifa tezroq chiqadi).
  const favsPromise = (async () => {
    const userId = await verifyUserSession((await cookies()).get(USER_SESSION_COOKIE)?.value);
    // Kirgan foydalanuvchining sevimli jamoalari (bo'lsa): ularning o'yinlari birinchi chiqadi va alohida blok ko'rsatiladi.
    const favs = userId ? (await getUserById(userId))?.favTeams ?? [] : [];
    return { favs, favBriefs: await getTeamBriefs(favs).catch(() => []) };
  })();
  const [all, games, logos, { favs, favBriefs }] = await Promise.all([
    getAllArticles(),
    getGamesForView(matchDayToday()).catch(() => []),
    getLeagueLogos().catch(() => ({} as Record<string, string>)),
    favsPromise,
  ]);

  const orgJsonLd = {
    "@context": "https://schema.org",
    "@type": "NewsMediaOrganization",
    name: siteConfig.name,
    url: siteConfig.url,
    description: siteConfig.description,
    logo: `${siteConfig.url}/icon.svg`,
  };

  if (all.length === 0) {
    return (
      <div className="rounded border border-line bg-surface p-8">
        <h1 className="text-2xl font-extrabold tracking-tight">Hozircha maqola yo'q</h1>
        <p className="mt-2 text-muted">
          Admin paneldan (<code>/admin</code>) birinchi maqolani qo'shing, u shu yerda paydo bo'ladi.
        </p>
      </div>
    );
  }

  // Tahririyat tanlovi: "asosiy" deb belgilangan maqolalar (yo'q bo'lsa - eng so'nggilari)
  const picks = all.filter((a) => a.featured).slice(0, 5);
  const editorial = picks.length > 0 ? picks : all.slice(0, 5);
  const [lead, ...pickList] = editorial;
  const leadCat = getCategory(lead.category);

  const rest = all.filter((a) => a.slug !== lead.slug);
  const cards = rest.slice(0, 6); // 2 ustunli kartalar
  const sideList = rest.slice(6, 14); // o'ng ustundagi so'nggi yangiliklar

  const today = todayTashkent();
  const rel = (d: string) => (d === today ? "bugun" : d === dateTashkent(-1) ? "kecha" : formatDate(d));
  const POPULAR = ["champions-league", "europa-league", "premier-league", "serie-a", "la-liga", "bundesliga", "ligue-1", "uzbekistan"];
  const popular = POPULAR.map((k) => FOOTBALL_LEAGUES.find((l) => l.key === k)).filter((l): l is (typeof FOOTBALL_LEAGUES)[number] => !!l).slice(0, 8);

  // Qaynoq yangiliklar: eng ko'p o'qilgan maqolalar (lead'dan tashqari)
  const hot = await getMostViewed(8, lead.slug);

  // Video va Foto bo'limlari uchun so'nggi materiallar
  const [videos, photos] = await Promise.all([getArticlesByMedia("video", 4), getArticlesByMedia("photo", 4)]);

  return (
    <div className="space-y-14">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(orgJsonLd) }}
      />
      <FavoriteTeams briefs={favBriefs} />

      {/* Yangiliklar */}
      <section aria-labelledby="yangiliklar">
        <div className="mb-5 flex items-end justify-between">
          <h1 id="yangiliklar" className="section-title">
            Yangiliklar
          </h1>
          <Link href="/yangiliklar" className="text-sm font-semibold text-accent underline underline-offset-4">
            Barcha yangiliklar
          </Link>
        </div>

        {/* Birinchi maqola: chapda rasm, o'ngda sarlavha */}
        <article className="group relative mb-8 grid overflow-hidden rounded-2xl border border-line bg-surface shadow-card transition hover:shadow-card-lg md:grid-cols-[1.2fr_1fr]">
          <div className="relative aspect-[16/10] w-full overflow-hidden bg-line/60 md:aspect-auto md:min-h-[320px]">
            {lead.image ? (
              <Image src={lead.image} alt="" fill priority sizes="(min-width: 768px) 55vw, 100vw" className="object-cover transition-transform duration-700 group-hover:scale-105" />
            ) : (
              <div className="absolute inset-0" aria-hidden="true" style={{ backgroundColor: leadCat?.color ?? "#1B8A4B", backgroundImage: "repeating-linear-gradient(90deg, rgba(255,255,255,.08) 0 28px, transparent 28px 56px)" }} />
            )}
          </div>
          <div className="flex flex-col justify-between p-6 sm:p-8">
            <div>
              <span className="inline-block rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide text-white" style={{ backgroundColor: leadCat?.color ?? "#1B8A4B" }}>
                {leadCat?.name}
              </span>
              <h2 className="mt-4 text-2xl font-extrabold leading-[1.15] tracking-tight sm:text-3xl">
                <Link href={`/yangilik/${lead.slug}`} className="after:absolute after:inset-0 group-hover:text-accent">
                  {lead.title}
                </Link>
              </h2>
              {lead.excerpt && <p className="mt-3 line-clamp-3 text-muted">{lead.excerpt}</p>}
            </div>
            <p className="mt-5 flex items-center gap-3 text-sm text-muted">
              <time dateTime={lead.date}>{rel(lead.date)}</time>
              {lead.commentCount > 0 && <span>💬 {lead.commentCount}</span>}
            </p>
          </div>
        </article>

        <div className="grid gap-8 lg:grid-cols-3 lg:items-start">
          <div className="grid gap-5 sm:grid-cols-2 lg:col-span-2">
            {cards.map((a) => (
              <ArticleCard key={a.slug} article={a} />
            ))}
          </div>
          <aside className="space-y-6">
            {games.length > 0 && <GamesWidget games={games} favIds={favs.map((f) => f.id)} />}
            {sideList.length > 0 && (
              <div aria-labelledby="songgi">
                <h3 id="songgi" className="mb-1 border-b border-line pb-2 text-sm font-semibold uppercase tracking-wide text-muted">
                  So'nggi yangiliklar
                </h3>
                <ol>
                  {sideList.map((a) => (
                    <ArticleRow key={a.slug} article={a} />
                  ))}
                </ol>
              </div>
            )}
          </aside>
        </div>
      </section>

      {/* Musobaqalar */}
      <section aria-labelledby="musobaqalar">
        <div className="mb-5 flex items-end justify-between">
          <h2 id="musobaqalar" className="section-title">
            Musobaqalar
          </h2>
          <Link href="/oyinlar/ligalar" className="text-sm font-semibold text-accent underline underline-offset-4">
            Barcha musobaqalar
          </Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {popular.map((l) => (
            <Link
              key={l.key}
              href={`/oyinlar/ligalar/${l.key}`}
              className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <LeagueBadge short={l.short} color={l.color} logo={logos[l.key] ?? null} size="lg" />
              <span className="min-w-0">
                <span className="block truncate font-extrabold tracking-tight">{l.label}</span>
                <span className="block truncate text-sm text-muted">{l.sub}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Qaynoq yangiliklar */}
      {hot.length > 0 && (
        <section aria-labelledby="qaynoq">
          <div className="mb-5 flex items-end justify-between">
            <h2 id="qaynoq" className="section-title">
              Qaynoq yangiliklar <span aria-hidden="true">🔥</span>
            </h2>
            <Link href="/qidiruv" className="text-sm font-semibold text-accent underline underline-offset-4">
              Barchasi
            </Link>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {hot.map((a, i) => {
              const c = getCategory(a.category);
              return (
                <article key={a.slug} className="relative flex gap-3 border-b border-line pb-4 sm:border-0 sm:pb-0">
                  <span className="text-2xl font-extrabold text-muted/40">{i + 1}</span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-muted">
                      <span
                        className="inline-block h-2 w-2 rounded-full"
                        style={{ backgroundColor: c?.color }}
                        aria-hidden="true"
                      />
                      <span>{c?.name}</span>
                    </div>
                    <h3 className="mt-1 text-[0.95rem] font-bold leading-snug">
                      <Link href={`/yangilik/${a.slug}`} className="after:absolute after:inset-0 hover:underline hover:underline-offset-4">
                        {a.title}
                      </Link>
                    </h3>
                    <p className="mt-1.5 flex items-center gap-3 text-xs text-muted">
                      <span>{formatViews(a.views)} ko'rish</span>
                      {a.commentCount > 0 && <span>💬 {a.commentCount}</span>}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Video va Foto */}
      {(videos.length > 0 || photos.length > 0) && (
        <section className="grid gap-10 lg:grid-cols-2">
          {videos.length > 0 && (
            <div aria-labelledby="kun-videosi">
              <div className="mb-5 flex items-end justify-between">
                <h2 id="kun-videosi" className="section-title">
                  Kun videosi <span aria-hidden="true">▶</span>
                </h2>
                <Link href="/video" className="text-sm font-semibold text-accent underline underline-offset-4">
                  Barchasi
                </Link>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {videos.map((a) => (
                  <ArticleCard key={a.slug} article={a} />
                ))}
              </div>
            </div>
          )}
          {photos.length > 0 && (
            <div aria-labelledby="kun-fotosi">
              <div className="mb-5 flex items-end justify-between">
                <h2 id="kun-fotosi" className="section-title">
                  Kun fotosi <span aria-hidden="true">📷</span>
                </h2>
                <Link href="/photo" className="text-sm font-semibold text-accent underline underline-offset-4">
                  Barchasi
                </Link>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {photos.map((a) => (
                  <ArticleCard key={a.slug} article={a} />
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Kategoriyalar bo'yicha */}
      {visibleCategories.map((cat) => {
        const items = rest.filter((a) => a.category === cat.slug).slice(0, 3);
        if (items.length === 0) return null;
        return (
          <section key={cat.slug} aria-labelledby={`cat-${cat.slug}`}>
            <div className="mb-4 flex items-end justify-between border-b border-line pb-2">
              <h2 id={`cat-${cat.slug}`} className="flex items-center gap-3 text-2xl font-extrabold tracking-tight">
                <span className="inline-block h-6 w-1.5 rounded-sm" style={{ backgroundColor: cat.color }} aria-hidden="true" />
                {cat.name}
              </h2>
              <Link href={`/kategoriya/${cat.slug}`} className="text-sm font-semibold text-accent underline underline-offset-4">
                Barcha {cat.name.toLowerCase()} maqolalari
              </Link>
            </div>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((a) => (
                <ArticleCard key={a.slug} article={a} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
