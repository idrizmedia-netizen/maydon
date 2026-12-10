import Image from "next/image";
import Link from "next/link";
import { getCategory } from "@/lib/config";
import { formatDate } from "@/lib/format";

type RowArticle = { slug: string; title: string; category: string; date: string; image?: string; commentCount?: number };

// Ixcham qator: chapda kichik rasm, o'ngda kategoriya, sana va sarlavha. Yon panellar uchun.
export default function ArticleRow({ article }: { article: RowArticle }) {
  const c = getCategory(article.category);
  return (
    <li className="group relative flex gap-3 border-b border-line py-3 last:border-0">
      <div className="relative h-[4.5rem] w-24 shrink-0 overflow-hidden rounded-lg bg-line/60">
        {article.image ? (
          <Image src={article.image} alt="" fill sizes="96px" className="object-cover transition-transform duration-500 group-hover:scale-110" />
        ) : (
          <div className="absolute inset-0" aria-hidden="true" style={{ backgroundColor: c?.color ?? "#1B8A4B" }} />
        )}
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-xs text-muted">
          <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: c?.color }} aria-hidden="true" />
          <span className="font-semibold">{c?.name}</span>
          <time dateTime={article.date} className="ml-auto">
            {formatDate(article.date)}
          </time>
        </div>
        <Link
          href={`/yangilik/${article.slug}`}
          className="mt-1 block text-[0.95rem] font-bold leading-snug after:absolute after:inset-0 group-hover:text-accent"
        >
          {article.title}
        </Link>
      </div>
    </li>
  );
}
