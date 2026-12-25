import type { MetadataRoute } from "next";
import { getAllArticles } from "@/lib/articles";
import { siteConfig, visibleCategories } from "@/lib/config";
import { FOOTBALL_LEAGUES } from "@/lib/sports-api";
import { getTeamIndex } from "@/lib/team-data";
import { slugify } from "@/lib/slug";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteConfig.url;
  const articles = await getAllArticles();
  const teams = await getTeamIndex().catch(() => []);

  return [
    { url: base, lastModified: new Date(), changeFrequency: "daily", priority: 1 },
    { url: `${base}/oyinlar`, changeFrequency: "hourly" as const, priority: 0.8 },
    { url: `${base}/hisobni-top`, changeFrequency: "daily" as const, priority: 0.6 },
    { url: `${base}/oyinlar/ligalar`, changeFrequency: "daily" as const, priority: 0.7 },
    ...FOOTBALL_LEAGUES.map((l) => ({
      url: `${base}/oyinlar/ligalar/${l.key}`,
      changeFrequency: "daily" as const,
      priority: 0.8,
    })),
    ...teams.map((t) => ({
      url: `${base}/jamoa/${t.id}-${slugify(t.name)}`,
      changeFrequency: "daily" as const,
      priority: 0.6,
    })),
    { url: `${base}/video`, changeFrequency: "daily" as const, priority: 0.6 },
    { url: `${base}/photo`, changeFrequency: "daily" as const, priority: 0.6 },
    ...visibleCategories.map((c) => ({
      url: `${base}/kategoriya/${c.slug}`,
      changeFrequency: "daily" as const,
      priority: 0.7,
    })),
    ...articles.map((a) => ({
      url: `${base}/yangilik/${a.slug}`,
      lastModified: new Date(a.date),
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
  ];
}
