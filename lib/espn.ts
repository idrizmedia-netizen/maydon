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

const BASE = "https://site.api.espn.com/apis/site/v2/sports";
const HEADERS = { "User-Agent": "Mozilla/5.0 (compatible; MaydonBot/1.0)", Accept: "application/json" };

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
  try {
    const res = await fetch(`${BASE}/${path}`, { headers: HEADERS, cache: "no-store" });
    if (res.status === 429) return { ok: false, reason: "rate_limited" };
    const text = await res.text().catch(() => "");
    if (!res.ok) return { ok: false, reason: "http_error", detail: `HTTP ${res.status}${text ? `: ${snippet(text)}` : ""}` };
    try {
      return { ok: true, json: JSON.parse(text) as Scoreboard };
    } catch {
      return { ok: false, reason: "http_error", detail: "ESPN javobi JSON emas" };
    }
  } catch {
    return { ok: false, reason: "network_error" };
  }
}

const ymd = (d: string) => d.replace(/-/g, "");
// UTC va Toshkent sanalari farq qilgani uchun bir kun oldingidan boshlab so'raymiz, keyin Toshkent sanasi bo'yicha saralaymiz.
const range = (date: string) => `${ymd(shiftDate(date, -1))}-${ymd(date)}`;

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
  const r = await espnGet(`soccer/${def.espnSlug}/scoreboard?dates=${range(date)}`);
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
    const r = await espnGet(`tennis/${tour}/scoreboard?dates=${range(date)}`);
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
  const r = await espnGet(`mma/ufc/scoreboard?dates=${range(date)}`);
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
