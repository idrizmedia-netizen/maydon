// Kunlik o'yinlar jadvalini rasm (PNG) qilib chizadi: Telegram kanalga yuborish va admin'da oldindan ko'rish uchun.
// Rasmda: sayt logotipi, sarlavha (masalan "Bugungi o'yinlar"), sana, ligalar bo'yicha kartochkalar (liga va jamoa
// logotiplari, vaqt/hisob/holat) va pastda sayt hamda Telegram kanal manzili.
//
// Rasm balandligi o'yinlar soniga qarab o'zgaradi. O'yin ko'p bo'lsa, bir nechta rasmga bo'linadi (GAMES_PER_IMAGE).
// Logotiplar oldindan yuklab olinadi (data-URL). Birortasi buzuq bo'lib rasm chizilmasa, logotipsiz qayta chiziladi.

import { ImageResponse } from "next/og";
import { promises as fs } from "node:fs";
import path from "node:path";
import { categories, siteConfig } from "./config";
import { formatDate, matchDay } from "./format";
import { getMatchDayGames, type Game } from "./games";
import { getLeagueLogos } from "./league-store";
import { OG_FONTS } from "./og-fonts";
import { FOOTBALL_LEAGUES } from "./sports-api";
import { getTeamLogos } from "./team-logo";
import { latinSafe, shortTeamName } from "./team-name";

export const GAMES_PER_IMAGE = 10;
export const WIDTH = 1080;
const HEAD_H = 310;
const LEAGUE_H = 84; // liga sarlavhasi
const CARD_PAD = 12; // kartochka ichki bo'shlig'i (tepa+past)
const GROUP_GAP = 20; // ligalar orasidagi masofa
const ROW_H = 100;
export const FOOT_H = 180;
const MIN_H = 700;

export const GREEN = "#1B8A4B";
export const MINT = "#7be0a4";
export const GOLD = "#ffd23f";
export const RED = "#ff5d5d";

export type LeagueMeta = { short: string; color: string; logo: string | null };
export type ImageGroup = { title: string; meta: LeagueMeta; games: Game[] };
export type ImagePart = { groups: ImageGroup[]; games: number; leagues: number };
export type ImagesMap = Record<string, string>; // asl manzil -> data-URL

export type ImageKind = "oyinlar" | "natijalar";

// "Bugungi o'yinlar", "Ertangi o'yinlar", keyin "16 dekabr o'yinlari"; natijalar uchun "Kechagi natijalar" va h.k.
// Sport turi: "all" - hammasi aralash, aks holda kategoriya slug'i ("futbol", "tennis", "mma", "boks", ...).
const SPORT_NOUNS: Record<string, { games: string; results: string }> = {
  tennis: { games: "tennis o'yinlari", results: "tennis natijalari" },
  mma: { games: "MMA janglari", results: "MMA natijalari" },
  boks: { games: "boks janglari", results: "boks natijalari" },
  kurash: { games: "kurash musobaqalari", results: "kurash natijalari" },
};
const sportNoun = (sport: string, kind: ImageKind): string | null => {
  if (sport === "all" || sport === "futbol") return null; // futbol va aralash rasmda eski sarlavhalar ("Bugungi o'yinlar")
  const n = SPORT_NOUNS[sport];
  if (n) return kind === "natijalar" ? n.results : n.games;
  const name = (catOf(sport)?.name ?? sport).toLowerCase();
  return kind === "natijalar" ? `${name} natijalari` : `${name} o'yinlari`;
};

export function gamesTitle(offset: number, date: string, kind: ImageKind = "oyinlar", sport = "all"): string {
  const noun = sportNoun(sport, kind);
  const short = formatDate(date).replace(/\s\d{4}$/, "");
  if (kind === "natijalar") {
    const word = offset === 0 ? "Bugungi" : offset === -1 ? "Kechagi" : null;
    if (noun) return word ? `${word} ${noun}` : `${short} ${noun}`;
    return word ? `${word} natijalar` : `${short} natijalari`;
  }
  const word = offset === 0 ? "Bugungi" : offset === 1 ? "Ertangi" : null;
  if (noun) return word ? `${word} ${noun}` : `${short} ${noun}`;
  return word ? `${word} o'yinlar` : `${short} o'yinlari`;
}

export function offsetOf(date: string): number {
  for (let o = -3; o <= 3; o++) if (matchDay(o) === date) return o;
  return 99;
}

const catOf = (slug: string) => categories.find((c) => c.slug === slug);

/* ---------- O'yinlarni tayyorlash ---------- */

// Football-data'dan kelmagan futbol o'yinlari (Superliga, Yevropa Ligasi, qo'lda kiritilgan) uchun logotipni nom bo'yicha qidiradi.
async function withTeamLogos(games: Game[]): Promise<Game[]> {
  const need = games.filter((g) => g.category === "futbol" && (!g.logo1 || !g.logo2));
  if (need.length === 0) return games;
  const logos = await getTeamLogos(need.flatMap((g) => [g.team1, g.team2])).catch(() => ({} as Record<string, string | null>));
  return games.map((g) => (g.category === "futbol" ? { ...g, logo1: g.logo1 ?? logos[g.team1] ?? null, logo2: g.logo2 ?? logos[g.team2] ?? null } : g));
}

function leagueMeta(title: string, category: string, leagueLogos: Record<string, string>): LeagueMeta {
  const def = FOOTBALL_LEAGUES.find((l) => l.label === title);
  if (def) return { short: def.short, color: def.color, logo: leagueLogos[def.key] ?? null };
  const cat = catOf(category);
  // Tennis, MMA va boks uchun saytdagi ikonka (public/icons/sport-*.svg): rasmda liga belgisi o'rnida chiqadi.
  const icon = ["tennis", "mma", "boks"].includes(category) ? `${siteConfig.url}/icons/sport-${category}.svg` : null;
  return { short: (cat?.name ?? title).slice(0, 2).toUpperCase(), color: cat?.color ?? GREEN, logo: icon };
}

// O'yinlarni vaqt bo'yicha tartiblab, liga/turnir bo'yicha guruhlaydi va rasmlarga bo'ladi.
export function buildParts(games: Game[], leagueLogos: Record<string, string> = {}, perImage = GAMES_PER_IMAGE): ImagePart[] {
  const at = (g: Game) => `${g.date ?? ""} ${g.time || "99:99"}`; // tungi o'yinlar oxirida
  const sorted = [...games].sort((a, b) => at(a).localeCompare(at(b)));
  const groups = new Map<string, Game[]>();
  for (const g of sorted) {
    const key = (g.league && g.league.trim()) || catOf(g.category)?.name || "Boshqa sport";
    const list = groups.get(key) ?? [];
    list.push(g);
    groups.set(key, list);
  }
  // Sport turlari config.ts'dagi tartibda (futbol birinchi), ularning ichida ligalar eng erta o'yin vaqti bo'yicha.
  const catRank = (g: Game) => {
    const i = categories.findIndex((c) => c.slug === g.category);
    return i === -1 ? categories.length : i;
  };
  const ordered = [...groups.entries()].sort(
    (a, b) => catRank(a[1][0]) - catRank(b[1][0]) || at(a[1][0]).localeCompare(at(b[1][0]))
  );

  const parts: ImagePart[] = [];
  let cur: ImagePart = { groups: [], games: 0, leagues: 0 };
  for (const [title, list] of ordered) {
    const meta = leagueMeta(title, list[0].category, leagueLogos);
    let group: ImageGroup | null = null;
    for (const g of list) {
      if (cur.games >= perImage) {
        parts.push(cur);
        cur = { groups: [], games: 0, leagues: 0 };
        group = null;
      }
      if (!group) {
        group = { title, meta, games: [] };
        cur.groups.push(group);
        cur.leagues++;
      }
      group.games.push(g);
      cur.games++;
    }
  }
  if (cur.games > 0) parts.push(cur);
  return parts;
}

/* ---------- Logotiplarni yuklash ---------- */

function sniff(buf: Buffer): string | null {
  if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8) return "image/jpeg";
  const head = buf.subarray(0, 200).toString("utf8").trimStart().toLowerCase();
  if (head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg"))) return "image/svg+xml";
  return null;
}

async function toDataUri(url: string): Promise<string | null> {
  // "/api/img/<id>" kabi nisbiy manzillar (admin yuklagan logotip) saytning o'z manzili bilan to'ldiriladi.
  const abs = url.startsWith("/") ? `${siteConfig.url}${url}` : url;
  if (!/^https?:\/\//i.test(abs)) return null;
  try {
    const res = await fetch(abs, {
      signal: AbortSignal.timeout(5000),
      headers: { "User-Agent": "Mozilla/5.0 (compatible; MaydonBot/1.0)" },
    });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0 || buf.length > 400_000) return null;
    const mime = sniff(buf); // PNG, JPEG va SVG qo'llab-quvvatlanadi
    return mime ? `data:${mime};base64,${buf.toString("base64")}` : null;
  } catch {
    return null;
  }
}

export async function prefetchImages(urls: string[]): Promise<ImagesMap> {
  const unique = Array.from(new Set(urls.filter(Boolean)));
  const entries = await Promise.all(unique.map(async (u) => [u, await toDataUri(u)] as const));
  const out: ImagesMap = {};
  for (const [u, d] of entries) if (d) out[u] = d;
  return out;
}

export type PreparedGames = { parts: ImagePart[]; images: ImagesMap };

// Tayyor o'yinlar ro'yxatidan (masalan, kun natijalaridan saralangan) rasm qismlarini va logotiplarni tayyorlaydi.
export async function prepareImagesFor(inputGames: Game[], kind: ImageKind = "oyinlar", perImage = GAMES_PER_IMAGE): Promise<PreparedGames> {
  // Natijalar rasmida faqat tugagan o'yinlar (hisobi bor) bo'ladi.
  const games = await withTeamLogos(kind === "natijalar" ? inputGames.filter((g) => g.status === "tugadi" && g.score1 !== null && g.score2 !== null) : inputGames);
  const leagueLogos = await getLeagueLogos().catch(() => ({} as Record<string, string>));
  const parts = buildParts(games, leagueLogos, perImage);
  const urls: string[] = [];
  for (const p of parts)
    for (const gr of p.groups) {
      if (gr.meta.logo) urls.push(gr.meta.logo);
      for (const g of gr.games) urls.push(g.logo1 ?? "", g.logo2 ?? "");
    }
  return { parts, images: await prefetchImages(urls) };
}

// Kun o'yinlarini bazadan olib, logotiplarni topadi va yuklab, rasmga tayyorlaydi.
export async function prepareGamesImages(date: string, kind: ImageKind = "oyinlar", sport = "all"): Promise<PreparedGames> {
  const all = (await getMatchDayGames(date)).filter((g) => sport === "all" || g.category === sport);
  return prepareImagesFor(all, kind);
}

let logoCache: string | null | undefined;

// Sayt logotipini data-URL sifatida oladi. Vercel'da public/ papkasi funksiya ichida bo'lmasligi mumkin,
// shuning uchun avval saytning o'zidan yuklaymiz, bo'lmasa fayldan o'qiymiz.
export async function loadSiteLogo(): Promise<string | null> {
  if (logoCache !== undefined) return logoCache;
  const rel = "/brand/maydon-logo-white.png";
  try {
    const res = await fetch(`${siteConfig.url}${rel}`, { signal: AbortSignal.timeout(6000) });
    if (res.ok) {
      const buf = Buffer.from(await res.arrayBuffer());
      if (sniff(buf) === "image/png") return (logoCache = `data:image/png;base64,${buf.toString("base64")}`);
    }
  } catch {
    /* faylga o'tamiz */
  }
  try {
    const buf = await fs.readFile(path.join(process.cwd(), "public", rel));
    return (logoCache = `data:image/png;base64,${buf.toString("base64")}`);
  } catch {
    return (logoCache = null);
  }
}

/* ---------- Chizish ---------- */

export const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
export const host = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/$/, "");
const initials = (name: string) => {
  const w = latinSafe(name).replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
  return (w.length === 1 ? w[0].slice(0, 3) : (w[0]?.[0] ?? "?") + (w[1]?.[0] ?? "")).toUpperCase();
};

// Nom uzun bo'lsa shrift kichrayadi (kesilmasligi uchun); juda uzun bo'lsa oxirida "…".
function nameStyle(text: string): { text: string; size: number } {
  const t = latinSafe(shortTeamName(text));
  const n = t.length;
  const size = n <= 12 ? 32 : n <= 15 ? 29 : n <= 18 ? 25 : 21;
  return { text: cut(t, 24), size };
}

export function Crest({ src, name, size, images }: { src?: string | null; name: string; size: number; images: ImagesMap }) {
  const data = src ? images[src] : undefined;
  const inner = Math.round(size * 0.72);
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        width: size,
        height: size,
        borderRadius: size / 2,
        background: data ? "rgba(255,255,255,0.96)" : "rgba(255,255,255,0.14)",
      }}
    >
      {data ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={data} alt="" width={inner} height={inner} style={{ width: inner, height: inner, objectFit: "contain" }} />
      ) : (
        <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: size * 0.36, color: "#ffffff" }}>{initials(name)}</div>
      )}
    </div>
  );
}

function TeamName({ name, align, dim }: { name: string; align: "left" | "right"; dim: boolean }) {
  const s = nameStyle(name);
  return (
    <div
      style={{
        display: "flex",
        flex: 1,
        minWidth: 0,
        justifyContent: align === "right" ? "flex-end" : "flex-start",
        fontFamily: "Inter",
        fontWeight: 700,
        fontSize: s.size,
        whiteSpace: "nowrap",
        color: dim ? "rgba(255,255,255,0.62)" : "#ffffff",
      }}
    >
      {s.text}
    </div>
  );
}

function GameRow({ g, first, images, results }: { g: Game; first: boolean; images: ImagesMap; results: boolean }) {
  const live = g.status === "jonli";
  const done = g.status === "tugadi";
  const hasScore = (live || done) && g.score1 !== null && g.score2 !== null;
  const win1 = done && hasScore && g.score1! > g.score2!;
  const win2 = done && hasScore && g.score2! > g.score1!;

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        height: ROW_H,
        flexShrink: 0,
        padding: "0 24px",
        borderTop: first ? "0" : "1px solid rgba(255,255,255,0.09)",
      }}
    >
      {/* Vaqt / holat */}
      <div style={{ display: "flex", width: 118, alignItems: "center" }}>
        {live ? (
          <div style={{ display: "flex", alignItems: "center", background: "#e5484d", borderRadius: 10, padding: "6px 14px", fontFamily: "Inter", fontWeight: 700, fontSize: 21, color: "#ffffff", letterSpacing: 1 }}>
            JONLI
          </div>
        ) : done && results ? (
          <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 30, color: "rgba(255,255,255,0.5)" }}>{g.time || "--:--"}</div>
        ) : done ? (
          <div style={{ display: "flex", fontFamily: "Inter", fontWeight: 700, fontSize: 21, color: "rgba(255,255,255,0.5)", letterSpacing: 1.5 }}>TUGADI</div>
        ) : (
          <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 38, color: MINT }}>{g.time || "--:--"}</div>
        )}
      </div>

      {/* 1-jamoa */}
      <TeamName name={g.team1} align="right" dim={win2} />
      <div style={{ display: "flex", marginLeft: 16 }}>
        <Crest src={g.logo1} name={g.team1} size={64} images={images} />
      </div>

      {/* Hisob */}
      <div style={{ display: "flex", width: 150, justifyContent: "center" }}>
        {hasScore ? (
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              minWidth: 118,
              padding: "6px 14px",
              borderRadius: 14,
              background: live ? "rgba(229,72,77,0.22)" : "rgba(0,0,0,0.38)",
              fontFamily: "Oswald",
              fontWeight: 700,
              fontSize: 46,
              color: live ? RED : GOLD,
            }}
          >
            {`${g.score1} : ${g.score2}`}
          </div>
        ) : (
          <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 30, color: "rgba(255,255,255,0.4)", letterSpacing: 2 }}>VS</div>
        )}
      </div>

      {/* 2-jamoa */}
      <div style={{ display: "flex", marginRight: 16 }}>
        <Crest src={g.logo2} name={g.team2} size={64} images={images} />
      </div>
      <TeamName name={g.team2} align="left" dim={win1} />
    </div>
  );
}

function LeagueHeader({ group, images }: { group: ImageGroup; images: ImagesMap }) {
  const data = group.meta.logo ? images[group.meta.logo] : undefined;
  return (
    <div style={{ display: "flex", alignItems: "center", height: LEAGUE_H, flexShrink: 0, paddingTop: 16, paddingBottom: 12 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: 52,
          height: 52,
          borderRadius: 14,
          background: data ? "#ffffff" : group.meta.color,
        }}
      >
        {data ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={data} alt="" width={38} height={38} style={{ width: 38, height: 38, objectFit: "contain" }} />
        ) : (
          <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: group.meta.short.length > 2 ? 17 : 22, color: "#ffffff" }}>
            {latinSafe(group.meta.short)}
          </div>
        )}
      </div>
      <div style={{ display: "flex", marginLeft: 16, fontFamily: "Oswald", fontWeight: 700, fontSize: 32, letterSpacing: 1.5, color: "#ffffff", textTransform: "uppercase" }}>
        {cut(latinSafe(group.title), 38)}
      </div>
      <div style={{ display: "flex", flex: 1, height: 2, marginLeft: 22, background: "rgba(255,255,255,0.16)" }} />
    </div>
  );
}

export type RenderInput = {
  title: string;
  date: string;
  part: ImagePart | null;
  partNo?: number;
  partTotal?: number;
  channelLink: string; // masalan "https://t.me/maydon_uz" yoki ""
  images?: ImagesMap;
  kind?: ImageKind;
  subtitle?: string; // "N ta o'yin · M ta musobaqa" o'rniga o'zingizning matningiz
};

function heightOf(part: ImagePart | null): number {
  if (!part || part.games === 0) return MIN_H;
  const body = part.groups.reduce((h, g) => h + LEAGUE_H + CARD_PAD + g.games.length * ROW_H + GROUP_GAP, 0);
  return Math.max(MIN_H, HEAD_H + body + FOOT_H);
}

async function draw(input: RenderInput, withImages: boolean): Promise<ImageResponse> {
  const { title, date, part, partNo = 1, partTotal = 1, channelLink } = input;
  const images = withImages ? input.images ?? {} : {};
  const siteLogo = await loadSiteLogo();
  const empty = !part || part.games === 0;
  const parts = [
    empty ? "" : `${part!.games} ta o'yin`,
    empty ? "" : `${part!.leagues} ta musobaqa`,
    partTotal > 1 ? `${partNo}/${partTotal} qism` : "",
  ].filter(Boolean);

  return new ImageResponse(
    (
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          padding: "48px 48px 0 48px",
          overflow: "hidden",
          fontFamily: "Inter",
          background: "linear-gradient(165deg, #0a1424 0%, #0d2a2c 55%, #0e3a2b 100%)",
        }}
      >
        {/* Bezak: maydon markaz doirasi */}
        <div style={{ position: "absolute", top: -300, right: -260, width: 760, height: 760, borderRadius: 380, border: "3px solid rgba(255,255,255,0.05)", display: "flex" }} />
        <div style={{ position: "absolute", top: -90, right: -50, width: 330, height: 330, borderRadius: 165, border: "3px solid rgba(255,255,255,0.05)", display: "flex" }} />
        <div style={{ position: "absolute", bottom: -330, left: -260, width: 700, height: 700, borderRadius: 350, border: "3px solid rgba(255,255,255,0.04)", display: "flex" }} />

        {/* Sarlavha qismi */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: 64, flexShrink: 0 }}>
          {siteLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={siteLogo} alt="" width={344} height={48} style={{ width: 344, height: 48 }} />
          ) : (
            <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 46, color: "#ffffff", letterSpacing: 2 }}>{siteConfig.name.toUpperCase()}</div>
          )}
          <div
            style={{
              display: "flex",
              padding: "10px 24px",
              borderRadius: 999,
              background: "rgba(255,255,255,0.1)",
              border: "1px solid rgba(255,255,255,0.14)",
              fontFamily: "Inter",
              fontWeight: 700,
              fontSize: 26,
              color: "rgba(255,255,255,0.92)",
            }}
          >
            {formatDate(date)}
          </div>
        </div>
        <div style={{ display: "flex", flexShrink: 0, marginTop: 34, height: 90, fontFamily: "Oswald", fontWeight: 700, fontSize: title.length <= 20 ? 86 : title.length <= 26 ? 72 : 60, lineHeight: 1, letterSpacing: 1.5, color: "#ffffff", textTransform: "uppercase" }}>
          {latinSafe(title)}
        </div>
        <div style={{ display: "flex", alignItems: "center", flexShrink: 0, marginTop: 14, height: 36 }}>
          <div style={{ display: "flex", width: 90, height: 6, borderRadius: 3, background: `linear-gradient(90deg, ${GREEN}, #f5c518)` }} />
          <div style={{ display: "flex", marginLeft: 18, fontFamily: "Inter", fontWeight: 500, fontSize: 27, color: "rgba(255,255,255,0.68)" }}>{input.subtitle ?? parts.join("  ·  ")}</div>
        </div>
        <div style={{ display: "flex", height: 20, flexShrink: 0 }} />

        {/* O'yinlar */}
        <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          {empty ? (
            <div style={{ display: "flex", fontSize: 34, color: "rgba(255,255,255,0.7)", marginTop: 40 }}>{input.kind === "natijalar" ? "Bu kun uchun natijalar hali yo'q." : "Bu kun uchun o'yinlar hali qo'shilmagan."}</div>
          ) : (
            part!.groups.map((gr, gi) => (
              <div key={gi} style={{ display: "flex", flexDirection: "column", flexShrink: 0, marginBottom: GROUP_GAP }}>
                <LeagueHeader group={gr} images={images} />
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    padding: `${CARD_PAD / 2}px 0`,
                    borderRadius: 26,
                    background: "rgba(255,255,255,0.07)",
                    border: "1px solid rgba(255,255,255,0.1)",
                  }}
                >
                  {gr.games.map((g, i) => (
                    <GameRow key={g.id} g={g} first={i === 0} images={images} results={input.kind === "natijalar"} />
                  ))}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Pastki qism: sayt va kanal manzili */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexShrink: 0,
            height: 112,
            marginBottom: 44,
            padding: "0 32px",
            borderRadius: 24,
            background: "rgba(255,255,255,0.08)",
            border: "1px solid rgba(255,255,255,0.12)",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontFamily: "Inter", fontWeight: 500, fontSize: 19, letterSpacing: 2.5, color: "rgba(255,255,255,0.55)" }}>SAYT</div>
            <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 40, color: "#ffffff" }}>{host(siteConfig.url)}</div>
          </div>
          {channelLink ? (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
              <div style={{ display: "flex", fontFamily: "Inter", fontWeight: 500, fontSize: 19, letterSpacing: 2.5, color: "rgba(255,255,255,0.55)" }}>TELEGRAM KANAL</div>
              <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 40, color: GOLD }}>{host(channelLink)}</div>
            </div>
          ) : null}
        </div>

        {/* Pastki rangli chiziq */}
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 10, display: "flex", background: `linear-gradient(90deg, ${GREEN}, #f5c518)` }} />
      </div>
    ),
    { width: WIDTH, height: heightOf(part), fonts: OG_FONTS }
  );
}

// PNG baytlarini qaytaradi. Logotiplar bilan chizish xato bersa (masalan, buzuq SVG), logotipsiz qayta uriniladi.
export async function renderGamesPng(input: RenderInput): Promise<ArrayBuffer> {
  try {
    return await (await draw(input, true)).arrayBuffer();
  } catch {
    return await (await draw(input, false)).arrayBuffer();
  }
}
