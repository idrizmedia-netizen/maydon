// ESPN'ning ochiq natijalar (scoreboard) API'si: kalit va ro'yxatdan o'tish talab qilinmaydi.
// Biz bundan quyidagilar uchun foydalanamiz (TheSportsDB bepul kaliti ishlamay qolganda ham ma'lumot kelishi uchun):
//   - UEFA Yevropa Ligasi (va mavjud bo'lsa boshqa futbol ligalari)
//   - Tennis (ATP va WTA)
//   - MMA (UFC janglari)
// DIQQAT: bu rasmiy, kafolatlangan API emas - ESPN uni istalgan vaqt o'zgartirishi mumkin. Shuning uchun har bir
// qism xatoga chidamli yozilgan: javob kutilgandan boshqacha bo'lsa, o'yinlar bo'sh ro'yxat sifatida qaytadi, sayt buzilmaydi.

import { saveLeagueEmblem } from "./league-store";
import { shiftDate } from "./format";
import { tashkentDate, tashkentTime, type FetchedGame, type LeagueDef, type SyncFailReason, type SyncResult } from "./sports-api";
import type { GameStatus } from "./games";

// ESPN'ning "site.api.espn.com" manzili Vercel (data-markaz) serverlariga Akamai orqali 403 "Access Denied" qaytaradi.
// Xuddi shu ma'lumotni "site.web.api.espn.com" manzili beradi va u bloklanmaydi (bir necha mustaqil xabar, 2026-dekabr).
// Shuning uchun avval "web" manzili, keyin eski manzil sinaladi. Har birini ikki xil sarlavha bilan urinib ko'ramiz.
// Qo'lda boshqarish: Vercel'da ESPN_BASE_URL (masalan, o'z proxy manzilingiz) - u eng birinchi sinaladi.
const custom = process.env.ESPN_BASE_URL?.trim().replace(/\/$/, "");
export const ESPN_HOSTS = [
  ...(custom ? [custom] : []),
  "https://site.web.api.espn.com/apis/site/v2/sports",
  "https://site.api.espn.com/apis/site/v2/sports",
];
const HEADER_VARIANTS: Record<string, string>[] = [
  { Accept: "application/json" },
  {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
    Accept: "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
  },
];
export const ESPN_ATTEMPTS = ESPN_HOSTS.flatMap((base) => HEADER_VARIANTS.map((headers) => ({ base, headers })));
let goodAttempt = 0; // oxirgi ishlagan variant (server nusxasi ichida eslab qolinadi)

type Fail = { ok: false; reason: SyncFailReason; detail?: string };

type Competitor = {
  homeAway?: string;
  score?: string | number | null;
  winner?: boolean;
  team?: { displayName?: string; shortDisplayName?: string; logo?: string };
  athlete?: { displayName?: string; fullName?: string; flag?: { href?: string } };
  linescores?: { value?: number; winner?: boolean }[];
};
type Status = { type?: { state?: string; name?: string } };
type Competition = { date?: string; startDate?: string; competitors?: Competitor[]; status?: Status };
type EspnEvent = {
  name?: string;
  date?: string;
  status?: Status;
  competitions?: Competition[];
  groupings?: { competitions?: Competition[] }[];
};
type Scoreboard = { leagues?: { logos?: { href?: string }[] }[]; events?: EspnEvent[] };

// Javob matnidan HTML teglarini olib tashlab, qisqa ko'rinishga keltiradi (xato xabarlari uchun).
export function snippet(text: string): string {
  return text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 140);
}

async function espnGet(path: string): Promise<{ ok: true; json: Scoreboard } | Fail> {
  // Ishlagan variantdan boshlaymiz, keyin qolganlarini sinaymiz.
  const order = [goodAttempt, ...ESPN_ATTEMPTS.map((_, i) => i).filter((i) => i !== goodAttempt)];
  let last: Fail = { ok: false, reason: "network_error" };
  for (const i of order) {
    const { base, headers } = ESPN_ATTEMPTS[i];
    try {
      const res = await fetch(`${base}/${path}`, { headers, cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (res.status === 429) {
        last = { ok: false, reason: "rate_limited" };
        continue;
      }
      const text = await res.text().catch(() => "");
      if (!res.ok) {
        last = { ok: false, reason: "http_error", detail: `HTTP ${res.status}${text ? `: ${snippet(text)}` : ""}` };
        continue; // 403 va boshqa xatolarda keyingi variantni sinaymiz
      }
      try {
        const json = JSON.parse(text) as Scoreboard;
        goodAttempt = i;
        return { ok: true, json };
      } catch {
        last = { ok: false, reason: "http_error", detail: "ESPN javobi JSON emas" };
      }
    } catch {
      last = { ok: false, reason: "network_error" };
    }
  }
  return last;
}

const ymd = (d: string) => d.replace(/-/g, "");
// UTC va Toshkent sanalari farq qilgani uchun bir kun oldingidan boshlab so'raymiz, keyin Toshkent sanasi bo'yicha saralaymiz.

// ESPN futbol scoreboard'i kunlar ORALIG'ini ("20261214-20261215") qabul qilmaydi: noto'g'ri liga nomiga o'xshash bir xil
// 400 "Failed to get events endpoint" qaytaradi. Shuning uchun har kunni alohida so'raymiz va natijalarni birlashtiramiz.
async function espnDays(path: string, date: string): Promise<{ ok: true; json: Scoreboard } | Fail> {
  const days = [ymd(shiftDate(date, -1)), ymd(date)];
  const results = await Promise.all(days.map((d) => espnGet(`${path}/scoreboard?dates=${d}`)));
  const good = results.filter((r): r is { ok: true; json: Scoreboard } => r.ok);
  if (good.length === 0) return results[0] as Fail;
  const seen = new Set<string>();
  const events: EspnEvent[] = [];
  for (const g of good)
    for (const ev of g.json.events ?? []) {
      const key = `${ev.name ?? ""}|${ev.competitions?.[0]?.date ?? ev.date ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      events.push(ev);
    }
  return { ok: true, json: { ...good[0].json, events } };
}

// Liga logotipini ESPN'dan oladi (scoreboard javobidagi liga ma'lumoti; o'yin bo'lmagan kunda ham keladi).
export async function espnLeagueLogoSafe(slug: string): Promise<string | null> {
  const r = await espnGet(`soccer/${slug}/scoreboard`).catch(() => null);
  const logo = r && r.ok ? r.json.leagues?.[0]?.logos?.[0]?.href : null;
  return logo && logo.startsWith("https://") ? logo : null;
}

function mapState(st?: Status): GameStatus | "skip" {
  const name = (st?.type?.name ?? "").toUpperCase();
  if (/POSTPONED|CANCEL|SUSPENDED|ABANDON/.test(name)) return "skip";
  const s = st?.type?.state;
  if (s === "in") return "jonli";
  if (s === "post") return "tugadi";
  return "rejalashtirilgan";
}

function toNum(v: string | number | null | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

const nameOf = (c: Competitor | undefined) =>
  c?.team?.displayName ?? c?.team?.shortDisplayName ?? c?.athlete?.displayName ?? c?.athlete?.fullName ?? null;

const logoOf = (c: Competitor | undefined) => c?.team?.logo ?? c?.athlete?.flag?.href ?? null;

/* ---------- Futbol ---------- */

export async function fetchEspnSoccerGames(def: LeagueDef, date: string): Promise<SyncResult> {
  if (!def.espnSlug) return { ok: false, reason: "not_found" };
  const r = await espnDays(`soccer/${def.espnSlug}`, date);
  if (!r.ok) return r;

  // Liga logotipi (bo'lsa) avtomatik saqlanadi: Yevropa Ligasi logotipi shu yerdan keladi.
  const logo = r.json.leagues?.[0]?.logos?.[0]?.href;
  if (logo && logo.startsWith("https://")) await saveLeagueEmblem(def.key, logo).catch(() => {});

  const games: FetchedGame[] = [];
  for (const ev of r.json.events ?? []) {
    const comp = ev.competitions?.[0];
    const cs = comp?.competitors ?? [];
    const home = cs.find((c) => c.homeAway === "home") ?? cs[0];
    const away = cs.find((c) => c.homeAway === "away") ?? cs[1];
    const iso = comp?.date ?? ev.date;
    const t1 = nameOf(home);
    const t2 = nameOf(away);
    if (!iso || !t1 || !t2 || tashkentDate(iso) !== date) continue;
    const status = mapState(comp?.status ?? ev.status);
    if (status === "skip") continue;
    const played = status !== "rejalashtirilgan";
    games.push({
      team1: t1,
      team2: t2,
      time: tashkentTime(iso),
      status,
      score1: played ? toNum(home?.score) : null,
      score2: played ? toNum(away?.score) : null,
      league: def.label,
      logo1: logoOf(home),
      logo2: logoOf(away),
    });
  }
  return { ok: true, games };
}

/* ---------- Tennis ---------- */

export async function fetchEspnTennisGames(date: string): Promise<SyncResult> {
  const games: FetchedGame[] = [];
  let anyOk = false;
  let lastFail: Fail | null = null;

  for (const tour of ["atp", "wta"]) {
    const r = await espnDays(`tennis/${tour}`, date);
    if (!r.ok) {
      lastFail = r;
      continue;
    }
    anyOk = true;
    for (const ev of r.json.events ?? []) {
      // Tennisda turnir -> bo'limlar (yakkalik/juftlik) -> o'yinlar tuzilishi bo'lishi mumkin
      const comps = [...(ev.groupings ?? []).flatMap((g) => g.competitions ?? []), ...(ev.competitions ?? [])];
      for (const comp of comps) {
        const cs = comp.competitors ?? [];
        const iso = comp.date ?? comp.startDate ?? ev.date;
        const a = cs[0];
        const b = cs[1];
        const t1 = nameOf(a);
        const t2 = nameOf(b);
        if (!iso || !t1 || !t2 || tashkentDate(iso) !== date) continue;
        const status = mapState(comp.status ?? ev.status);
        if (status === "skip") continue;
        const played = status !== "rejalashtirilgan";
        // Hisob sifatida yutilgan setlar soni olinadi (masalan 2:1)
        const sets = (c?: Competitor) => (c?.linescores?.length ? c.linescores.filter((l) => l.winner).length : null);
        games.push({
          team1: t1,
          team2: t2,
          time: tashkentTime(iso),
          status,
          score1: played ? sets(a) : null,
          score2: played ? sets(b) : null,
          league: ev.name ?? tour.toUpperCase(),
          logo1: logoOf(a),
          logo2: logoOf(b),
        });
      }
    }
  }
  if (!anyOk) return lastFail ?? { ok: false, reason: "network_error" };
  return { ok: true, games };
}

/* ---------- MMA (UFC) ---------- */

export async function fetchEspnMmaGames(date: string): Promise<SyncResult> {
  const r = await espnDays("mma/ufc", date);
  if (!r.ok) return r;
  const games: FetchedGame[] = [];
  for (const ev of r.json.events ?? []) {
    for (const comp of ev.competitions ?? []) {
      const cs = comp.competitors ?? [];
      const a = cs[0];
      const b = cs[1];
      const iso = comp.date ?? comp.startDate ?? ev.date;
      const t1 = nameOf(a);
      const t2 = nameOf(b);
      if (!iso || !t1 || !t2 || tashkentDate(iso) !== date) continue;
      const status = mapState(comp.status ?? ev.status);
      if (status === "skip") continue;
      games.push({
        team1: t1,
        team2: t2,
        time: tashkentTime(iso),
        status,
        score1: null,
        score2: null,
        league: ev.name ?? "UFC",
        logo1: logoOf(a),
        logo2: logoOf(b),
      });
    }
  }
  return { ok: true, games };
}
