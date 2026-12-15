// Tashqi manbalarni tekshirish (admin -> Diagnostika): har biriga haqiqiy so'rov yuborib, HTTP holati,
// javob vaqti, o'yinlar soni va xato bo'lsa javob matnining boshini ko'rsatadi. Qaysi manba ishlamayotganini
// va nima uchunligini aniq bilish uchun.

import { shiftDate } from "./format";
import { ESPN_HOSTS, snippet } from "./espn";

export type Probe = { name: string; url: string; status: number | null; ms: number; count: number | null; ok: boolean; note: string };

const UA = { "User-Agent": "Mozilla/5.0 (compatible; MaydonBot/1.0)", Accept: "application/json" };

type CountFn = (json: unknown) => number;
const len = (v: unknown) => (Array.isArray(v) ? v.length : 0);
const eventsCount: CountFn = (j) => len((j as { events?: unknown } | null)?.events);

async function probe(name: string, url: string, count: CountFn, headers: Record<string, string> = UA, maskedUrl?: string): Promise<Probe> {
  const started = Date.now();
  const shown = maskedUrl ?? url;
  try {
    const res = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(9000) });
    const text = await res.text().catch(() => "");
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* JSON emas */
    }
    const n = json !== null ? count(json) : null;
    return {
      name,
      url: shown,
      status: res.status,
      ms: Date.now() - started,
      count: n,
      ok: res.ok,
      note: res.ok ? (n === null ? "JSON emas: " + snippet(text) : "") : snippet(text),
    };
  } catch (e) {
    return { name, url: shown, status: null, ms: Date.now() - started, count: null, ok: false, note: `Ulanib bo'lmadi: ${e instanceof Error ? e.message : "xato"}` };
  }
}

export async function runDiagnostics(date: string): Promise<Probe[]> {
  const d = date.replace(/-/g, "");
  const r = `${shiftDate(date, -1).replace(/-/g, "")}-${d}`;
  const espnWeb = ESPN_HOSTS.find((h) => h.includes("site.web.api")) ?? ESPN_HOSTS[0];
  const espnOld = "https://site.api.espn.com/apis/site/v2/sports";
  const tsdb = (key: string) => `https://www.thesportsdb.com/api/v1/json/${key}/eventsday.php?d=${date}&s=Soccer`;
  const fdToken = process.env.FOOTBALL_DATA_TOKEN;
  const apiKey = process.env.API_SPORTS_KEY;
  const customTsdb = process.env.THESPORTSDB_KEY;

  const jobs: Promise<Probe>[] = [
    // Asosiy ESPN manzili (site.web.api): Vercel'da ishlashi kerak. Eski manzil (site.api) taqqoslash uchun.
    // Futbolda ESPN kunlar oralig'ini rad etadi (400), shuning uchun bitta kun yuboriladi.
    probe("ESPN (web): Yevropa Ligasi", `${espnWeb}/soccer/uefa.europa/scoreboard?dates=${d}`, eventsCount),
    probe("ESPN (web): Chempionlar Ligasi (taqqoslash uchun)", `${espnWeb}/soccer/uefa.champions/scoreboard?dates=${d}`, eventsCount),
    probe("ESPN (web): O'zbekiston Superligasi (uzb.1)", `${espnWeb}/soccer/uzb.1/scoreboard?dates=${d}`, eventsCount),
    probe("ESPN (web): tennis ATP", `${espnWeb}/tennis/atp/scoreboard?dates=${r}`, eventsCount),
    probe("ESPN (web): tennis WTA", `${espnWeb}/tennis/wta/scoreboard?dates=${r}`, eventsCount),
    probe("ESPN (web): MMA (UFC)", `${espnWeb}/mma/ufc/scoreboard?dates=${r}`, eventsCount),
    probe("ESPN (eski site.api, taqqoslash uchun): Yevropa Ligasi", `${espnOld}/soccer/uefa.europa/scoreboard?dates=${d}`, eventsCount),
    probe("TheSportsDB: eski kalit 3 (o'chirilgan, taqqoslash uchun)", tsdb("3"), eventsCount),
    probe("TheSportsDB: kalit 123 (futbol)", tsdb("123"), eventsCount),
    probe("TheSportsDB: boks", `https://www.thesportsdb.com/api/v1/json/${customTsdb || "123"}/eventsday.php?d=${date}&s=Boxing`, eventsCount),
  ];
  if (customTsdb) jobs.push(probe("TheSportsDB: sizning kalitingiz", tsdb(customTsdb), eventsCount, UA, tsdb("***")));
  if (fdToken) {
    jobs.push(
      probe(
        "football-data.org: Premier Liga",
        `https://api.football-data.org/v4/competitions/PL/matches?dateFrom=${shiftDate(date, -1)}&dateTo=${date}`,
        (j) => len((j as { matches?: unknown } | null)?.matches),
        { "X-Auth-Token": fdToken }
      )
    );
  }
  if (apiKey) {
    jobs.push(
      probe(
        "API-Sports: MMA",
        `https://v1.mma.api-sports.io/fights?date=${date}`,
        (j) => len((j as { response?: unknown } | null)?.response),
        { "x-apisports-key": apiKey }
      )
    );
  }
  return Promise.all(jobs);
}
