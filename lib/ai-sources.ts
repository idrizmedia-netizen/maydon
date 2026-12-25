// Tashqi manbalar: RSS yangiliklari va Vikipediya. Matn ko'chirilmaydi, AI o'z so'zlari bilan yozadi, manba havolasi qo'yiladi.
export type SourceItem = { title: string; text: string; link: string };

const UA = { "User-Agent": "MaydonNews/1.0 (https://maydonnews.uz)" };
const get = (url: string) => fetch(url, { headers: UA, cache: "no-store", signal: AbortSignal.timeout(8000) });
// AI_RSS (vergul bilan) - o'z manbalaringiz
const FEEDS = "https://feeds.bbci.co.uk/sport/football/rss.xml,https://www.theguardian.com/football/rss";

const clean = (s = "") =>
  s.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

export async function rssItems(): Promise<SourceItem[]> {
  const urls = (process.env.AI_RSS?.trim() || FEEDS).split(",").map((u) => u.trim()).filter(Boolean);
  const lists = await Promise.all(
    urls.map(async (u) => {
      try {
        const xml = await (await get(u)).text();
        return (xml.match(/<item[\s>][\s\S]*?<\/item>/g) ?? []).slice(0, 8).map((it) => {
          const tag = (t: string) => clean(it.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`))?.[1]);
          return { title: tag("title"), text: tag("description").slice(0, 700), link: tag("link") };
        });
      } catch {
        return [];
      }
    }),
  );
  return lists.flat().filter((i) => i.title && i.text && /^https:\/\//.test(i.link));
}

export async function wikiClub(team: string): Promise<SourceItem | null> {
  const q = new URLSearchParams({ action: "query", format: "json", prop: "extracts|info", inprop: "url", exintro: "1", explaintext: "1", generator: "search", gsrlimit: "1", gsrsearch: `${team} football club` });
  const data = await (await get(`https://en.wikipedia.org/w/api.php?${q}`)).json();
  const page = Object.values(data.query?.pages ?? {})[0] as { title: string; extract?: string; fullurl: string } | undefined;
  return page?.extract ? { title: page.title, text: page.extract.slice(0, 2500), link: page.fullurl } : null;
}
