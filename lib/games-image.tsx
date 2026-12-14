// Kunlik o'yinlar jadvalini rasm (PNG) qilib chizadi: Telegram kanalga yuborish va admin'da oldindan ko'rish uchun.
// Rasmda: sayt logotipi, sarlavha (masalan "Bugungi o'yinlar"), sana, ligalar bo'yicha o'yinlar va pastda
// sayt hamda Telegram kanal manzili.
//
// Rasm balandligi o'yinlar soniga qarab o'zgaradi. O'yin ko'p bo'lsa, bir nechta rasmga bo'linadi (GAMES_PER_IMAGE).

import { ImageResponse } from "next/og";
import { promises as fs } from "node:fs";
import path from "node:path";
import { categories, siteConfig } from "./config";
import { dateTashkent, formatDate } from "./format";
import type { Game } from "./games";

export const GAMES_PER_IMAGE = 12;
const WIDTH = 1080;
const HEAD_H = 290;
const LEAGUE_H = 70;
const GAME_H = 86;
const FOOT_H = 150;
const MIN_H = 640;

type Row = { type: "league"; title: string } | { type: "game"; game: Game };
export type ImagePart = { rows: Row[]; games: number; leagues: number };

// "Bugungi o'yinlar", "Ertangi o'yinlar", keyin esa "16 dekabr o'yinlari"
export function gamesTitle(offset: number, date: string): string {
  if (offset === 0) return "Bugungi o'yinlar";
  if (offset === 1) return "Ertangi o'yinlar";
  return `${formatDate(date).replace(/\s\d{4}$/, "")} o'yinlari`;
}

export function offsetOf(date: string): number {
  for (let o = 0; o <= 3; o++) if (dateTashkent(o) === date) return o;
  return -1;
}

const catName = (slug: string) => categories.find((c) => c.slug === slug)?.name ?? "Boshqa sport";

// O'yinlarni vaqt bo'yicha tartiblab, liga/turnir bo'yicha guruhlaydi va rasmlarga bo'ladi.
export function buildParts(games: Game[]): ImagePart[] {
  const sorted = [...games].sort((a, b) => (a.time || "99:99").localeCompare(b.time || "99:99"));
  const groups = new Map<string, Game[]>();
  for (const g of sorted) {
    const key = (g.league && g.league.trim()) || catName(g.category);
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
    (a, b) => catRank(a[1][0]) - catRank(b[1][0]) || (a[1][0].time || "99:99").localeCompare(b[1][0].time || "99:99")
  );

  const parts: ImagePart[] = [];
  let cur: ImagePart = { rows: [], games: 0, leagues: 0 };
  for (const [title, list] of ordered) {
    let headerShown = false;
    for (const g of list) {
      if (cur.games >= GAMES_PER_IMAGE) {
        parts.push(cur);
        cur = { rows: [], games: 0, leagues: 0 };
        headerShown = false;
      }
      if (!headerShown) {
        cur.rows.push({ type: "league", title });
        cur.leagues++;
        headerShown = true;
      }
      cur.rows.push({ type: "game", game: g });
      cur.games++;
    }
  }
  if (cur.games > 0) parts.push(cur);
  return parts;
}

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const host = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/$/, "");

let logoCache: string | null | undefined;

// Logotipni data-URL sifatida oladi. Vercel'da public/ papkasi funksiya ichida bo'lmasligi mumkin,
// shuning uchun avval saytning o'zidan yuklaymiz, bo'lmasa fayldan o'qiymiz.
async function loadLogo(): Promise<string | null> {
  if (logoCache !== undefined) return logoCache;
  const rel = "/brand/maydon-logo-white.png";
  try {
    const res = await fetch(`${siteConfig.url}${rel}`, { signal: AbortSignal.timeout(6000) });
    if (res.ok) {
      const buf = Buffer.from(await res.arrayBuffer());
      return (logoCache = `data:image/png;base64,${buf.toString("base64")}`);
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

const GREEN = "#1B8A4B";
const NAVY = "#0f1b2d";

function GameRow({ g }: { g: Game }) {
  const live = g.status === "jonli";
  const done = g.status === "tugadi" && g.score1 !== null && g.score2 !== null;
  const hasScore = (live || done) && g.score1 !== null && g.score2 !== null;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        height: GAME_H - 10,
        flexShrink: 0,
        marginBottom: 10,
        padding: "0 22px",
        borderRadius: 14,
        background: "rgba(255,255,255,0.07)",
      }}
    >
      <div style={{ display: "flex", width: 110, fontSize: 32, fontWeight: 800, color: live ? "#ff5a5a" : "#7be0a4" }}>
        {live ? "JONLI" : g.time || "--:--"}
      </div>
      <div style={{ display: "flex", flex: 1, justifyContent: "flex-end", fontSize: 31, fontWeight: 700, color: "#ffffff", whiteSpace: "nowrap" }}>
        {cut(g.team1, 19)}
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          width: 140,
          fontSize: hasScore ? 36 : 26,
          fontWeight: 800,
          color: hasScore ? (live ? "#ff5a5a" : "#ffd23f") : "rgba(255,255,255,0.55)",
        }}
      >
        {hasScore ? `${g.score1} : ${g.score2}` : "vs"}
      </div>
      <div style={{ display: "flex", flex: 1, justifyContent: "flex-start", fontSize: 31, fontWeight: 700, color: "#ffffff", whiteSpace: "nowrap" }}>
        {cut(g.team2, 19)}
      </div>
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
};

export async function renderGamesImage(input: RenderInput): Promise<ImageResponse> {
  const { title, date, part, partNo = 1, partTotal = 1, channelLink } = input;
  const logo = await loadLogo();
  const empty = !part || part.games === 0;
  const height = empty
    ? MIN_H
    : Math.max(MIN_H, HEAD_H + part!.leagues * LEAGUE_H + part!.games * GAME_H + FOOT_H);
  const subtitle = partTotal > 1 ? `${formatDate(date)} · ${partNo}/${partTotal}` : formatDate(date);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          padding: "44px 48px 0 48px",
          background: `linear-gradient(170deg, ${NAVY} 0%, #12302a 100%)`,
          fontFamily: "sans-serif",
        }}
      >
        {/* Sarlavha qismi */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: 70 }}>
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt="" width={256} height={56} style={{ width: 256, height: 56 }} />
          ) : (
            <div style={{ display: "flex", fontSize: 46, fontWeight: 900, color: "#ffffff", letterSpacing: 1 }}>{siteConfig.name.toUpperCase()}</div>
          )}
          <div style={{ display: "flex", fontSize: 30, fontWeight: 700, color: "rgba(255,255,255,0.75)" }}>{subtitle}</div>
        </div>
        <div style={{ display: "flex", marginTop: 26, marginBottom: 26, fontSize: 68, fontWeight: 900, color: "#ffffff", letterSpacing: -1 }}>
          {title}
        </div>
        <div style={{ display: "flex", height: 5, width: 120, background: GREEN, borderRadius: 3, marginBottom: 22 }} />

        {/* O'yinlar */}
        <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          {empty ? (
            <div style={{ display: "flex", fontSize: 34, color: "rgba(255,255,255,0.7)", marginTop: 40 }}>Bu kun uchun o'yinlar hali qo'shilmagan.</div>
          ) : (
            part!.rows.map((r, i) =>
              r.type === "league" ? (
                <div
                  key={i}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    height: LEAGUE_H,
                    flexShrink: 0,
                    paddingTop: 12,
                    fontSize: 27,
                    fontWeight: 800,
                    letterSpacing: 1.5,
                    color: "#7be0a4",
                  }}
                >
                  {cut(r.title, 40).toUpperCase()}
                </div>
              ) : (
                <GameRow key={i} g={r.game} />
              )
            )
          )}
        </div>

        {/* Pastki qism: sayt va kanal manzili */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            height: FOOT_H - 30,
            marginBottom: 30,
            paddingTop: 22,
            borderTop: "2px solid rgba(255,255,255,0.18)",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 22, color: "rgba(255,255,255,0.6)" }}>Sayt</div>
            <div style={{ display: "flex", fontSize: 34, fontWeight: 800, color: "#ffffff" }}>{host(siteConfig.url)}</div>
          </div>
          {channelLink ? (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
              <div style={{ display: "flex", fontSize: 22, color: "rgba(255,255,255,0.6)" }}>Telegram kanal</div>
              <div style={{ display: "flex", fontSize: 34, fontWeight: 800, color: "#ffd23f" }}>{host(channelLink)}</div>
            </div>
          ) : null}
        </div>
      </div>
    ),
    { width: WIDTH, height }
  );
}
