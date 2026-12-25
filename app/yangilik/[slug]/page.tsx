import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import ArticleCard from "@/components/ArticleCard";
import Comments from "@/components/Comments";
import CoverPanel from "@/components/CoverPanel";
import ReadingProgress from "@/components/ReadingProgress";
import ShareButtons from "@/components/ShareButtons";
import { getAllArticles, getArticle, getRelated, incrementViews } from "@/lib/articles";
import { formatDate, formatViews } from "@/lib/format";
import { getCategory, siteConfig } from "@/lib/config";
import { toEmbedUrl } from "@/lib/video";
import { visitorId } from "@/lib/rate-limit";

type Props = { params: Promise<{ slug: string }> };

export async function generateStaticParams() {
  // Build paytida baza vaqtincha javob bermasa, deploy yiqilmasin: sahifalar birinchi so'rovda yaratiladi.
  try {
    return (await getAllArticles()).map((a) => ({ slug: a.slug }));
  } catch (e) {
    console.error("generateStaticParams: maqolalar ro'yxati olinmadi", e);
    return [];
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const article = await getArticle(slug);
  if (!article) return {};
  // Muqova rasmi bo'lsa - o'shani, bo'lmasa avtomatik generatsiya qilingan OG rasmni ishlatamiz
  const images = [article.image || `/yangilik/${article.slug}/opengraph-image`];
  return {
    title: article.title,
    description: article.excerpt,
    alternates: { canonical: `/yangilik/${article.slug}` },
    openGraph: {
      type: "article",
      title: article.title,
      description: article.excerpt,
      publishedTime: article.date,
      authors: [article.author],
      url: `/yangilik/${article.slug}`,
      images,
    },
  };
}

export default async function ArticlePage({ params }: Props) {
  const { slug } = await params;
  const article = await getArticle(slug);
  if (!article) notFound();

  // O'quvchi sonini oshiramiz: bir tashrifchi 30 daqiqada bir marta, botlar sanalmaydi.
  // (sahifa ko'rsatilishini kutmaydi, xato bo'lsa jim o'tadi)
  // after(): javobdan keyin ishlaydi va serverless funksiya uni yarmida to'xtatmaydi.
  const visitor = await visitorId().catch(() => null);
  after(() => incrementViews(slug, visitor).catch(() => {}));

  const cat = getCategory(article.category);
  const related = await getRelated(article, 3);
  const url = `${siteConfig.url}/yangilik/${article.slug}`;
  const enc = encodeURIComponent;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: article.title,
    description: article.excerpt,
    datePublished: article.date,
    author: { "@type": "Person", name: article.author },
    publisher: { "@type": "Organization", name: siteConfig.name },
    mainEntityOfPage: url,
    ...(article.image ? { image: [article.image] } : {}),
  };

  return (
    <article>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />

      <ReadingProgress targetId="maqola-matni" />

      <CoverPanel
        image={article.image && article.media !== "video" ? article.image : undefined}
        color={cat?.color ?? "#1B8A4B"}
        sizes="(min-width: 1152px) 1152px, 100vw"
      >
        <div className="flex min-h-[300px] flex-col justify-end p-6 sm:min-h-[400px] sm:p-10">
          <Link
            href={`/kategoriya/${article.category}`}
            className="mb-4 inline-block w-fit rounded-full bg-white px-3 py-1 text-sm font-bold text-[#0f1b2d] hover:underline"
          >
            {cat?.name}
          </Link>
          <h1 className="max-w-3xl text-3xl font-bold leading-[1.1] text-white sm:text-5xl">
            {article.title}
          </h1>
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-white/85">
            <span>{article.kind === "yangilik" ? "Yangilik" : "Maqola"}</span>
            {article.media === "video" && <span>▶ Video</span>}
            {article.media === "photo" && <span>📷 Foto</span>}
            <span>{article.author}</span>
            <time dateTime={article.date}>{formatDate(article.date)}</time>
            <span>{article.readingMinutes} daqiqalik o'qish</span>
            <span>{formatViews(article.views)} ko'rishlar</span>
          </div>
        </div>
      </CoverPanel>

      <div className="mt-10">
        {article.excerpt && (
          <p className="max-w-[68ch] font-text text-xl leading-relaxed text-muted">{article.excerpt}</p>
        )}

        {article.media === "video" && article.videoUrl && toEmbedUrl(article.videoUrl) && (
          <div className="mt-8 aspect-video w-full max-w-3xl overflow-hidden rounded bg-black">
            <iframe
              src={toEmbedUrl(article.videoUrl)!}
              title={article.title}
              className="h-full w-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>
        )}

        <div id="maqola-matni" className="article-body mt-8" dangerouslySetInnerHTML={{ __html: article.html }} />

        {article.tags.length > 0 && (
          <ul className="mt-8 flex flex-wrap gap-2">
            {article.tags.map((t) => (
              <li key={t} className="rounded border border-line bg-surface px-2.5 py-1 text-sm text-muted">
                {t}
              </li>
            ))}
          </ul>
        )}

        <ShareButtons url={url} title={article.title} />
      </div>

      {related.length > 0 && (
        <section className="mt-14" aria-labelledby="oxshash">
          <h2 id="oxshash" className="section-title mb-5">
            Yana o'qing
          </h2>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((a) => (
              <ArticleCard key={a.slug} article={a} />
            ))}
          </div>
        </section>
      )}

      <Comments slug={article.slug} />
    </article>
  );
}
