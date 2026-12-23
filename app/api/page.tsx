import type { Metadata } from "next";
import Link from "next/link";
import ArticleCard from "@/components/ArticleCard";
import { getAllArticles } from "@/lib/articles";
import { visibleCategories } from "@/lib/config";

export const metadata: Metadata = {
  title: "Yangiliklar",
  description: "Maydon News: futbol yangiliklari, o'yin sharhlari, transferlar va tahlillar.",
  alternates: { canonical: "/yangiliklar" },
};
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ bolim?: string }> };

export default async function NewsPage({ searchParams }: Props) {
  const { bolim } = await searchParams;
  const cat = visibleCategories.find((c) => c.slug === bolim);
  const all = await getAllArticles();
  const items = cat ? all.filter((a) => a.category === cat.slug) : all;

  const chip = (active: boolean) =>
    `rounded-full border px-4 py-1.5 text-sm font-semibold ${active ? "border-ink bg-ink text-surface" : "border-line bg-surface text-muted hover:text-ink"}`;

  return (
    <div>
      <header className="mb-6 border-b border-line pb-5">
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Yangiliklar</h1>
        <nav aria-label="Bo'limlar" className="mt-4 flex flex-wrap gap-2">
          <Link href="/yangiliklar" className={chip(!cat)}>
            Barchasi
          </Link>
          {visibleCategories.map((c) => (
            <Link key={c.slug} href={`/yangiliklar?bolim=${c.slug}`} className={chip(cat?.slug === c.slug)}>
              {c.name}
            </Link>
          ))}
        </nav>
        {cat && <p className="mt-3 max-w-2xl text-muted">{cat.description}</p>}
      </header>

      {items.length === 0 ? (
        <p className="rounded border border-line bg-surface p-6 text-muted">Bu bo'limda hali maqola yo'q.</p>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((a) => (
            <ArticleCard key={a.slug} article={a} />
          ))}
        </div>
      )}
    </div>
  );
}
