import { loadPhoto } from "./ai-card";
// Tashqi manbalar: RSS yangiliklari va Vikipediya. Matn ko'chirilmaydi, AI o'z so'zlari bilan yozadi, manba havolasi qo'yiladi.
export type SourceItem = { title: string; text: string; link: string; birthday?: boolean };

const UA = { "User-Agent": "MaydonNews/1.0 (https://maydonnews.uz)" };
const get = (url: string) => fetch(url, { headers: UA, cache: "no-store", signal: AbortSignal.timeout(8000) });
// AI_RSS (vergul bilan) - o'z manbalaringiz
const FEEDS = "https://feeds.bbci.co.uk/sport/football/rss.xml,https://www.theguardian.com/football/rss,https://www.skysports.com/rss/12040,https://www.espn.com/espn/rss/soccer/news";

const clean = (s = "") =>
  s.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

export async function rssItems(): Promise<SourceItem[]> {
  const urls = (process.env.AI_RSS?.trim() || FEEDS).split(",").map((u) => u.trim()).filter(Boolean);
  const lists = await Promise.all(
    urls.map(async (u) => {
      try {
        const xml = await (await get(u)).text();
        return (xml.match(/<item[\s>][\s\S]*?<\/item>/g) ?? []).slice(0, 25).map((it) => {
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
  const q = new URLSearchParams({ action: "query", format: "json", prop: "extracts|info", inprop: "url", explaintext: "1", generator: "search", gsrlimit: "1", gsrsearch: `${team} football club` });
  const data = await (await get(`https://en.wikipedia.org/w/api.php?${q}`)).json();
  const page = Object.values(data.query?.pages ?? {})[0] as { title: string; extract?: string; fullurl: string } | undefined;
  return page?.extract ? { title: page.title, text: page.extract.slice(0, 7000), link: page.fullurl } : null;
}

export type Photo = { url: string; credit: string };

// Faqat erkin litsenziyali (Wikimedia Commons) surat; muallif va litsenziya rasm ustiga yoziladi
async function portrait(subject: string): Promise<Photo | undefined> {
  try {
    const api = async (host: string, p: Record<string, string>) => {
      const data = await (await get(`https://${host}/w/api.php?${new URLSearchParams({ action: "query", format: "json", redirects: "1", ...p })}`)).json();
      return Object.values(data.query?.pages ?? {})[0] as any;
    };
    const file = (await api("en.wikipedia.org", { titles: subject, prop: "pageimages", piprop: "name" }))?.pageimage;
    if (!file || !/\.jpe?g$/i.test(file)) return;
    const info = (await api("commons.wikimedia.org", { titles: `File:${file}`, prop: "imageinfo", iiprop: "url|extmetadata", iiurlwidth: "1000" }))?.imageinfo?.[0];
    const license = info?.extmetadata?.LicenseShortName?.value ?? "";
    if (!/^(CC|Public domain)/i.test(license)) return;
    const author = clean(info.extmetadata.Artist?.value).slice(0, 50) || "noma'lum muallif";
    return { url: info.thumburl, credit: `Foto: ${author} / ${license} / Wikimedia Commons` };
  } catch {
    return;
  }
}

// Shu kuni tarixda: futbolga oid voqealar va futbolchilarning tug'ilgan kunlari
export async function onThisDay(month: string, day: string, year: number): Promise<SourceItem[]> {
  try {
    const data = await (await get(`https://en.wikipedia.org/api/rest_v1/feed/onthisday/all/${month}/${day}`)).json();
    return ["selected", "events", "births"].flatMap((kind) =>
      ((data[kind] ?? []) as any[])
        .filter((e) => /footbal/i.test(e.text + (e.pages?.[0]?.description ?? "")) && !/American|Australian|gridiron|Canadian/i.test(e.text + (e.pages?.[0]?.description ?? "")) && e.pages?.[0])
        .map((e) => {
          const p = e.pages[0];
          return {
            title: p.normalizedtitle ?? p.title,
            birthday: kind === "births",
            text: `${kind === "births" ? "Tug'ilgan kun. " : ""}Sana: ${year - e.year} yil oldin, ${e.year}-yil. ${e.text}. ${p.extract ?? ""}`.slice(0, 2000),
            link: p.content_urls.desktop.page as string,
          };
        }),
    );
  } catch {
    return [];
  }
}

const freeInfo = (info: any): Photo | undefined => {
  const license = info?.extmetadata?.LicenseShortName?.value ?? "";
  if (!/^(CC|Public domain)/i.test(license) || info.mime !== "image/jpeg") return;
  return { url: info.thumburl, credit: `Foto: ${clean(info.extmetadata.Artist?.value).slice(0, 50) || "noma'lum muallif"} / ${license} / Wikimedia Commons` };
};

// Commons qidiruvi: fayl nomida qahramon ismi bo'lgan erkin surat
async function commonsSearch(subject: string): Promise<Photo | undefined> {
  const q = new URLSearchParams({ action: "query", format: "json", generator: "search", gsrnamespace: "6", gsrsearch: `${subject} filetype:bitmap`, gsrlimit: "10", prop: "imageinfo", iiprop: "url|extmetadata|mime", iiurlwidth: "1000" });
  const data = await (await get(`https://commons.wikimedia.org/w/api.php?${q}`)).json();
  const words = plain(subject).split(" ");
  for (const p of Object.values(data.query?.pages ?? {}) as any[]) {
    const photo = words.every((w) => plain(p.title).includes(w)) ? freeInfo(p.imageinfo?.[0]) : undefined;
    if (photo) return photo;
  }
}

// Pexels: mavzuga oid bepul surat (PEXELS_API_KEY bo'lsa)
const STOCK: Record<string, string> = { gol: "soccer goal net", kubok: "football trophy", transfer: "football shirt", jarohat: "soccer player injury", tarix: "vintage football", murabbiy: "soccer coach", kartochka: "referee card", stadion: "football stadium" };
async function stockPhoto(theme: string): Promise<Photo | undefined> {
  const key = process.env.PEXELS_API_KEY?.trim();
  if (!key) return;
  const q = new URLSearchParams({ query: STOCK[theme] ?? STOCK.stadion, per_page: "20", orientation: "square" });
  const res = await fetch(`https://api.pexels.com/v1/search?${q}`, { headers: { Authorization: key }, cache: "no-store", signal: AbortSignal.timeout(8000) });
  const list = res.ok ? ((await res.json()).photos ?? []) : [];
  const p = list[Math.floor(Math.random() * list.length)];
  return p && { url: p.src.large, credit: `Foto: ${p.photographer} / Pexels` };
}

const pick = <T,>(list: T[]): T | undefined => list[Math.floor(Math.random() * list.length)];
const json = async (url: string) => {
  const res = await get(url);
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
};

// Openverse: kalitsiz, ochiq litsenziyali suratlar. name berilsa, sarlavhada shu ism bo'lishi shart
async function openverse(query: string, name?: string): Promise<Photo | undefined> {
  const q = new URLSearchParams({ q: query, license: "cc0,pdm,by,by-sa", category: "photograph", page_size: "20" });
  const list = ((await json(`https://api.openverse.org/v1/images/?${q}`)).results ?? []) as any[];
  const p = name ? list.find((x) => plain(String(x.title)).includes(name)) : pick(list);
  return p && { url: p.url, credit: `Foto: ${String(p.creator ?? "noma'lum muallif").slice(0, 50)} / ${p.license === "pdm" ? "Public domain" : `CC ${String(p.license).toUpperCase()}`} / Openverse` };
}

async function pixabay(query: string): Promise<Photo | undefined> {
  const key = process.env.PIXABAY_API_KEY?.trim();
  if (!key) return;
  const q = new URLSearchParams({ key, q: query, image_type: "photo", safesearch: "true", per_page: "20" });
  const p = pick(((await json(`https://pixabay.com/api/?${q}`)).hits ?? []) as any[]);
  return p && { url: p.largeImageURL, credit: `Foto: ${p.user} / Pixabay` };
}

// Har bir manba navbati bilan sinaladi; rasm ochilmasa, keyingisiga o'tiladi. Hech biri bo'lmasa - chizma.
export async function findPhoto(subject: string | undefined, theme = "stadion", stock = true): Promise<Photo | undefined> {
  const query = STOCK[theme] ?? STOCK.stadion;
  const sources: (() => Promise<Photo | undefined>)[] = [
    ...(subject ? [() => portrait(subject), () => commonsSearch(subject), () => openverse(subject, plain(subject))] : []),
    // stock=false: aniq odam/klub surati bo'lmasa, tasodifiy fotobank rasmi qo'yilmaydi
    ...(stock ? [...[() => pixabay(query), () => stockPhoto(theme)].sort(() => Math.random() - 0.5), () => openverse(query)] : []),
  ];
  const deadline = Date.now() + 12_000; // post tayyorlash 60 soniyaga sig'ishi uchun
  for (const source of sources) {
    if (Date.now() > deadline) break;
    try {
      const photo = await source();
      if (photo && (await loadPhoto(photo.url))) return photo;
    } catch {
      // keyingi manba
    }
  }
}

// Ism solishtirish uchun: kichik harf, urg'u belgilarisiz
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s*\(.*?\)/g, "").toLowerCase().trim();

// Trenddagi futbolchilar: Vikipediyada oxirgi 60 kunda ko'p o'qilganlari
export async function trending(items: SourceItem[], min = 60_000): Promise<SourceItem[]> {
  const views = await Promise.all(
    items.slice(0, 25).map(async (i) => {
      try {
        const data = await json(`https://en.wikipedia.org/w/api.php?${new URLSearchParams({ action: "query", format: "json", prop: "pageviews", titles: i.title })}`);
        const page = Object.values(data.query?.pages ?? {})[0] as { pageviews?: Record<string, number | null> };
        return Object.values(page?.pageviews ?? {}).reduce<number>((n, v) => n + (v ?? 0), 0);
      } catch {
        return 0;
      }
    }),
  );
  return items.slice(0, 25).filter((_, i) => views[i] >= min);
}
