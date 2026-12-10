import Image from "next/image";
import Link from "next/link";
import type { ArticleMeta } from "@/lib/articles";
import { formatDate, formatViews } from "@/lib/format";
import { getCategory } from "@/lib/config";

type CardArticle = Pick<ArticleMeta, "slug" | "title" | "excerpt" | "category" | "date"> & {
  image?: string;
  views?: number;
  commentCount?: number;
  media?: ArticleMeta["media"];
};

export default function ArticleCard({ article }: { article: CardArticle }) {
  const cat = getCategory(article.category);
  const color = cat?.color ?? "#0E7C86";

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-card transition duration-200 hover:-translate-y-1 hover:shadow-card-lg">
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-line/60">
        {article.image ? (
          <Image
            src={article.image}
            alt=""
            fill
            loading="lazy"
            sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
            className="object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div
            className="absolute inset-0"
            aria-hidden="true"
            style={{
              backgroundColor: color,
              backgroundImage: "repeating-linear-gradient(90deg, rgba(255,255,255,.08) 0 28px, transparent 28px 56px)",
            }}
          />
        )}
        <span
          className="absolute left-3 top-3 rounded-full px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-white shadow"
          style={{ backgroundColor: color }}
        >
          {cat?.name}
        </span>
        {article.media === "video" && (
          <span className="absolute inset-0 flex items-center justify-center bg-black/25">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/90 text-xl shadow-lg transition-transform group-hover:scale-110">▶</span>
          </span>
        )}
        {article.media === "photo" && (
          <span className="absolute bottom-2 right-2 rounded bg-black/60 px-2 py-1 text-xs font-semibold text-white">📷 Foto</span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center gap-2 text-xs text-muted">
          <time dateTime={article.date}>{formatDate(article.date)}</time>
          {typeof article.commentCount === "number" && article.commentCount > 0 && (
            <span className="ml-auto flex items-center gap-1">💬 {article.commentCount}</span>
          )}
        </div>
        <h3 className="mt-2 text-xl font-bold leading-snug">
          <Link
            href={`/yangilik/${article.slug}`}
            className="after:absolute after:inset-0 group-hover:text-accent"
          >
            {article.title}
          </Link>
        </h3>
        {article.excerpt && (
          <p className="mt-2 line-clamp-2 text-[0.95rem] leading-relaxed text-muted">{article.excerpt}</p>
        )}
        {typeof article.views === "number" && article.views > 0 && (
          <p className="mt-auto pt-3 text-xs text-muted">{formatViews(article.views)} ko'rish</p>
        )}
      </div>
    </article>
  );
}
