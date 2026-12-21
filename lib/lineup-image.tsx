// Asosiy tarkiblar rasmi (Telegram uchun): futbol maydoni ustida har bir futbolchi o'z o'rnida (sxema bo'yicha: 4-3-3, 4-2-3-1 va h.k.).
//   "pair"   - ikkala jamoa bitta maydonda (mezbon pastda, mehmon tepada);
//   "single" - faqat bitta (yuqori reytingli) jamoa butun maydonda, raqib nomi sarlavhada.
// O'zbek futbolchilari tilla halqa va "UZ" belgisi bilan ajratiladi. Uslub lib/games-image.tsx bilan bir xil.

import { ImageResponse } from "next/og";
import { siteConfig } from "./config";
import type { LineupPlayer, TeamLineup } from "./espn";
import { Crest, GOLD, GREEN, WIDTH, cut, host, loadSiteLogo, prefetchImages, type ImagesMap } from "./games-image";
import { surname } from "./match-report";
import { lift } from "./match-image";
import { OG_FONTS } from "./og-fonts";
import { findPlayerPhoto } from "./player-photos";
import type { LeagueDef } from "./sports-api";
import { latinSafe, shortTeamName } from "./team-name";
import { isUzbekPlayer } from "./uz-players";

const PITCH_W = WIDTH - 80; // 1000
const SINGLE_H = 1200; // bitta jamoa: maydon balandligi
const PAIR_H = 1500; // ikki jamoa (rasmli belgilar sig'ishi uchun balandroq)

export type Fixture = { home: { name: string; logo: string | null }; away: { name: string; logo: string | null } };
export type LineupImageData = {
  def: LeagueDef;
  kickoff: string;
  fixture: Fixture;
  home: TeamLineup | null;
  away: TeamLineup | null;
  mode: "pair" | "single";
  focus: "home" | "away";
  leagueLogo: string | null;
  images: ImagesMap;
};

export async function prepareLineupImage(
  def: LeagueDef,
  kickoff: string,
  fixture: Fixture,
  lineups: { home: TeamLineup | null; away: TeamLineup | null },
  mode: "pair" | "single",
  focus: "home" | "away",
  leagueLogo: string | null
): Promise<LineupImageData> {
  const photos = [lineups.home, lineups.away].flatMap((l) => (l ? l.players.map((p) => p.photo ?? "") : []));
  const images = await prefetchImages([leagueLogo ?? "", fixture.home.logo ?? "", fixture.away.logo ?? "", lineups.home?.logo ?? "", lineups.away?.logo ?? "", ...photos]);

  // ESPN rasmi yuklanmagan futbolchilar uchun zaxira manba. Ketma-ket so'raladi va 15 soniyadan oshmaydi.
  const deadline = Date.now() + 15_000;
  const missing = [lineups.home, lineups.away].flatMap((l) => (l ? l.players.filter((p) => !p.photo || !images[p.photo]).map((p) => ({ p, team: l.team })) : []));
  for (const { p, team } of missing) {
    if (Date.now() > deadline) break;
    const url = await findPlayerPhoto(p.name, team);
    if (url === undefined) continue;
    p.photo = url || null;
  }
  Object.assign(images, await prefetchImages(missing.map(({ p }) => p.photo ?? "")));
  return { def, kickoff, fixture, home: lineups.home, away: lineups.away, mode, focus, leagueLogo, images };
}

/* ---------- Futbolchilarni maydonga joylash ---------- */

type Placed = { p: LineupPlayer; x: number; depth: number; uz: boolean }; // x: 0..1, depth: 0 (o'z darvozasi) .. 1 (hujum chizig'i)

function rowsFromFormation(formation: string | null): number[] | null {
  if (!formation) return null;
  const m = /^\d(?:-\d){1,4}$/.exec(formation.trim());
  if (!m) return null;
  const nums = formation.trim().split("-").map(Number);
  return nums.reduce((a, b) => a + b, 0) === 10 ? nums : null;
}

// Sxema bo'lmasa, o'rin belgisi bo'yicha: darvozabon / himoya / yarim himoya / hujum
function rowsFromPositions(players: LineupPlayer[]): number[] {
  const cat = (a: string) => (/^(G|GK)$/i.test(a) ? 0 : /^(CD|LB|RB|SW|LWB|RWB|D)/i.test(a) ? 1 : /^(DM|CM|LM|RM|M|AM)/i.test(a) ? 2 : 3);
  const counts = [0, 0, 0, 0];
  for (const p of players) counts[cat(p.pos)]++;
  if (counts[0] === 1 && counts[1] + counts[2] + counts[3] === 10) return counts.slice(1);
  return [4, 4, 2];
}

function layout(l: TeamLineup): Placed[] {
  const rows = rowsFromFormation(l.formation) ?? rowsFromPositions(l.players);
  const all = [1, ...rows];
  const out: Placed[] = [];
  let idx = 0;
  all.forEach((n, ri) => {
    for (let j = 0; j < n; j++) {
      const p = l.players[idx++];
      if (!p) return;
      out.push({ p, x: (j + 1) / (n + 1), depth: all.length === 1 ? 0 : ri / (all.length - 1), uz: isUzbekPlayer(p.name) });
    }
  });
  return out;
}

/* ---------- Ranglar ---------- */

const rgb = (c: string): [number, number, number] => {
  const m = /rgb\((\d+), (\d+), (\d+)\)/.exec(c);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  const h = c.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};
const dist = (a: string, b: string) => {
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
};
const lum = (c: string) => {
  const [r, g, b] = rgb(c);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
};

function colorsOf(d: LineupImageData): { home: string; away: string } {
  const home = lift(d.home?.color ?? "#e5484d");
  let away = lift(d.away?.color ?? "#2B6CB0");
  // Ikki jamoa rangi o'xshash bo'lsa (ikkalasi qizil), mehmonga boshqa rang beramiz.
  if (dist(home, away) < 110) away = dist(home, "#2B6CB0") > 140 ? "#2B6CB0" : "#f5c518";
  return { home, away };
}

/* ---------- Maydon ---------- */

function Pitch({ H }: { H: number }) {
  const line = "rgba(255,255,255,0.7)";
  const stripes = Array.from({ length: 10 }, (_, i) => i);
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: PITCH_W, height: H, display: "flex", background: "linear-gradient(180deg, #1f8a4e 0%, #197a43 100%)" }}>
      {stripes.map((i) => (
        <div key={i} style={{ position: "absolute", left: 0, top: (i * H) / 10, width: PITCH_W, height: H / 10, display: "flex", background: i % 2 === 0 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.05)" }} />
      ))}
      <div style={{ position: "absolute", left: 0, top: H / 2 - 2, width: PITCH_W, height: 4, display: "flex", background: line }} />
      <div style={{ position: "absolute", left: PITCH_W / 2 - 110, top: H / 2 - 110, width: 220, height: 220, borderRadius: 110, border: `4px solid ${line}`, display: "flex" }} />
      <div style={{ position: "absolute", left: PITCH_W / 2 - 8, top: H / 2 - 8, width: 16, height: 16, borderRadius: 8, display: "flex", background: line }} />
      {/* Jarima maydonchalari */}
      <div style={{ position: "absolute", left: 220, top: 0, width: 560, height: 168, borderLeft: `4px solid ${line}`, borderRight: `4px solid ${line}`, borderBottom: `4px solid ${line}`, display: "flex" }} />
      <div style={{ position: "absolute", left: 360, top: 0, width: 280, height: 66, borderLeft: `4px solid ${line}`, borderRight: `4px solid ${line}`, borderBottom: `4px solid ${line}`, display: "flex" }} />
      <div style={{ position: "absolute", left: 220, bottom: 0, width: 560, height: 168, borderLeft: `4px solid ${line}`, borderRight: `4px solid ${line}`, borderTop: `4px solid ${line}`, display: "flex" }} />
      <div style={{ position: "absolute", left: 360, bottom: 0, width: 280, height: 66, borderLeft: `4px solid ${line}`, borderRight: `4px solid ${line}`, borderTop: `4px solid ${line}`, display: "flex" }} />
    </div>
  );
}

// Futbolchi belgisi: rasmi bo'lsa romb (olmos) shaklidagi ramkada, bo'lmasa shu shakldagi ramkada forma raqami.
function Marker({ pl, cx, cy, color, big, photo }: { pl: Placed; cx: number; cy: number; color: string; big: boolean; photo?: string }) {
  const S = big ? 80 : 58; // romb tomoni
  const box = Math.round(S * 1.42); // romb diagonali (ramka kengligi)
  const name = cut(latinSafe(surname(pl.p.name)).replace(/\s*(Junior|Jr\.?)$/i, " Jr"), big ? 16 : 15);
  const dark = lum(color) > 0.72;
  const ring = pl.uz ? GOLD : "#ffffff";
  return (
    <div style={{ position: "absolute", left: cx - 100, top: cy - box / 2, width: 200, height: box + 42, display: "flex", flexDirection: "column", alignItems: "center" }}>
      <div style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "center", width: box, height: box }}>
        <div style={{ display: "flex", width: S, height: S, transform: "rotate(45deg)", overflow: "hidden", borderRadius: 7, border: `${pl.uz ? 4 : 3}px solid ${ring}`, background: color }}>
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="" width={Math.round(S * 1.5)} height={Math.round(S * 1.5)} style={{ width: Math.round(S * 1.5), height: Math.round(S * 1.5), marginLeft: -Math.round(S * 0.25), marginTop: -Math.round(S * 0.22), transform: "rotate(-45deg)", objectFit: "cover" }} />
          ) : (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "100%", height: "100%", transform: "rotate(-45deg)", fontFamily: "Oswald", fontWeight: 700, fontSize: big ? 32 : 28, color: dark ? "#0b1220" : "#ffffff" }}>{pl.p.jersey || "-"}</div>
          )}
        </div>
        {photo ? (
          <div style={{ position: "absolute", left: box / 2 - S / 2 - 16, top: box - 26, display: "flex", alignItems: "center", justifyContent: "center", minWidth: 28, height: 28, padding: "0 6px", borderRadius: 14, background: color, border: "2px solid #ffffff", fontFamily: "Oswald", fontWeight: 700, fontSize: 18, color: dark ? "#0b1220" : "#ffffff" }}>{pl.p.jersey || "-"}</div>
        ) : null}
        {pl.uz ? (
          <div style={{ position: "absolute", right: box / 2 - S / 2 - 18, top: 0, display: "flex", padding: "1px 7px", borderRadius: 8, background: GOLD, fontFamily: "Oswald", fontWeight: 700, fontSize: 16, color: "#10200f" }}>UZ</div>
        ) : null}
      </div>
      <div style={{ display: "flex", marginTop: 4, padding: "2px 12px", borderRadius: 10, background: pl.uz ? GOLD : "rgba(6,12,22,0.78)", fontFamily: "Inter", fontWeight: 700, fontSize: big ? 25 : 21, color: pl.uz ? "#10200f" : "#ffffff", whiteSpace: "nowrap" }}>{name}</div>
    </div>
  );
}

function Markers({ d, images }: { d: LineupImageData; images: ImagesMap }) {
  const H = d.mode === "single" ? SINGLE_H : PAIR_H;
  const col = colorsOf(d);
  if (d.mode === "single") {
    const l = d.focus === "home" ? d.home : d.away;
    if (!l) return null;
    const placed = layout(l);
    const color = d.focus === "home" ? col.home : col.away;
    return (
      <>
        {placed.map((pl, i) => (
          <Marker key={i} pl={pl} cx={pl.x * PITCH_W} cy={H - (112 + pl.depth * (H - 112 - 110))} color={color} big photo={pl.p.photo ? images[pl.p.photo] : undefined} />
        ))}
      </>
    );
  }
  const half = H / 2;
  return (
    <>
      {d.home
        ? layout(d.home).map((pl, i) => <Marker key={`h${i}`} pl={pl} cx={pl.x * PITCH_W} cy={H - (100 + pl.depth * (half - 100 - 100))} color={col.home} big={false} photo={pl.p.photo ? images[pl.p.photo] : undefined} />)
        : null}
      {d.away
        ? layout(d.away).map((pl, i) => <Marker key={`a${i}`} pl={pl} cx={(1 - pl.x) * PITCH_W} cy={62 + pl.depth * (half - 62 - 96)} color={col.away} big={false} photo={pl.p.photo ? images[pl.p.photo] : undefined} />)
        : null}
    </>
  );
}

function Chip({ text, color }: { text: string; color: string }) {
  return <div style={{ display: "flex", padding: "5px 18px", borderRadius: 999, background: color, fontFamily: "Oswald", fontWeight: 700, fontSize: 26, letterSpacing: 1, color: lum(color) > 0.72 ? "#0b1220" : "#ffffff" }}>{text}</div>;
}

async function draw(d: LineupImageData, withImages: boolean): Promise<ImageResponse> {
  const images = withImages ? d.images : {};
  const siteLogo = await loadSiteLogo();
  const emblem = d.leagueLogo ? images[d.leagueLogo] : undefined;
  const col = colorsOf(d);
  const homeName = latinSafe(shortTeamName(d.fixture.home.name));
  const awayName = latinSafe(shortTeamName(d.fixture.away.name));
  const single = d.mode === "single";
  const fl = single ? (d.focus === "home" ? d.home : d.away) : null;
  const uzNames = [d.home, d.away]
    .flatMap((l) => (single && l !== fl ? [] : l?.players ?? []))
    .filter((p) => isUzbekPlayer(p.name))
    .map((p) => latinSafe(surname(p.name)));
  const uzLine = uzNames.length ? `O'zbek futbolchisi: ${uzNames.join(", ")}` : "";
  const H = single ? SINGLE_H : PAIR_H;
  const height = 48 + 64 + 26 + 92 + 18 + 84 + (uzLine ? 66 : 20) + H + 30 + 112 + 44;
  const focusName = d.focus === "home" ? homeName : awayName;
  const oppName = d.focus === "home" ? awayName : homeName;

  return new ImageResponse(
    (
      <div style={{ position: "relative", width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: "48px 40px 0 40px", overflow: "hidden", fontFamily: "Inter", background: "linear-gradient(165deg, #0a1424 0%, #0d2a2c 55%, #0e3a2b 100%)" }}>
        <div style={{ position: "absolute", top: -300, right: -260, width: 760, height: 760, borderRadius: 380, border: "3px solid rgba(255,255,255,0.05)", display: "flex" }} />
        <div style={{ position: "absolute", bottom: -330, left: -260, width: 700, height: 700, borderRadius: 350, border: "3px solid rgba(255,255,255,0.04)", display: "flex" }} />

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: 64, flexShrink: 0 }}>
          {siteLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={siteLogo} alt="" width={344} height={48} style={{ width: 344, height: 48 }} />
          ) : (
            <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 46, color: "#ffffff", letterSpacing: 2 }}>{siteConfig.name.toUpperCase()}</div>
          )}
          <div style={{ display: "flex", alignItems: "center", padding: "8px 24px", borderRadius: 999, background: GOLD, fontFamily: "Inter", fontWeight: 700, fontSize: 26, color: "#10200f" }}>{`${d.kickoff}  Toshkent vaqti`}</div>
        </div>

        <div style={{ display: "flex", alignItems: "center", flexShrink: 0, marginTop: 26, height: 92 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 80, height: 80, borderRadius: 22, background: emblem ? "#ffffff" : d.def.color }}>
            {emblem ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={emblem} alt="" width={58} height={58} style={{ width: 58, height: 58, objectFit: "contain" }} />
            ) : (
              <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 30, color: "#ffffff" }}>{latinSafe(d.def.short)}</div>
            )}
          </div>
          <div style={{ display: "flex", flexDirection: "column", marginLeft: 22 }}>
            <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 70, lineHeight: 1, letterSpacing: 1.5, color: "#ffffff", textTransform: "uppercase" }}>{single ? "Asosiy tarkib" : "Asosiy tarkiblar"}</div>
            <div style={{ display: "flex", marginTop: 6, fontFamily: "Inter", fontWeight: 500, fontSize: 25, color: "rgba(255,255,255,0.7)" }}>{cut(latinSafe(d.def.label), 46)}</div>
          </div>
        </div>

        {/* Uchrashuv: gerblar, nomlar va sxemalar */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0, marginTop: 18, height: 84, padding: "0 22px", borderRadius: 24, background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.12)" }}>
          <div style={{ display: "flex", alignItems: "center", flex: 1, minWidth: 0 }}>
            <Crest src={d.fixture.home.logo} name={homeName} size={58} images={images} />
            <div style={{ display: "flex", marginLeft: 14, fontFamily: "Oswald", fontWeight: 700, fontSize: homeName.length > 12 ? 30 : 36, color: single && d.focus === "away" ? "rgba(255,255,255,0.6)" : "#ffffff", textTransform: "uppercase", whiteSpace: "nowrap" }}>{cut(homeName, 15)}</div>
            {d.home?.formation && (!single || d.focus === "home") ? <div style={{ display: "flex", marginLeft: 12 }}><Chip text={d.home.formation} color={col.home} /></div> : null}
          </div>
          <div style={{ display: "flex", margin: "0 14px", fontFamily: "Oswald", fontWeight: 700, fontSize: 26, color: GOLD, letterSpacing: 2 }}>VS</div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", flex: 1, minWidth: 0 }}>
            {d.away?.formation && (!single || d.focus === "away") ? <div style={{ display: "flex", marginRight: 12 }}><Chip text={d.away.formation} color={col.away} /></div> : null}
            <div style={{ display: "flex", marginRight: 14, fontFamily: "Oswald", fontWeight: 700, fontSize: awayName.length > 12 ? 30 : 36, color: single && d.focus === "home" ? "rgba(255,255,255,0.6)" : "#ffffff", textTransform: "uppercase", whiteSpace: "nowrap" }}>{cut(awayName, 15)}</div>
            <Crest src={d.fixture.away.logo} name={awayName} size={58} images={images} />
          </div>
        </div>

        {uzLine ? (
          <div style={{ display: "flex", alignItems: "center", flexShrink: 0, marginTop: 14, height: 40, padding: "0 20px", alignSelf: "flex-start", borderRadius: 999, background: "rgba(255,210,63,0.16)", border: `1px solid ${GOLD}`, fontFamily: "Inter", fontWeight: 700, fontSize: 22, color: GOLD }}>{cut(uzLine, 64)}</div>
        ) : (
          <div style={{ display: "flex", height: 20, flexShrink: 0 }} />
        )}
        <div style={{ display: "flex", height: uzLine ? 12 : 0, flexShrink: 0 }} />

        {/* Maydon */}
        <div style={{ position: "relative", display: "flex", width: PITCH_W, height: H, flexShrink: 0, borderRadius: 22, border: "4px solid rgba(255,255,255,0.75)", overflow: "hidden" }}>
          <Pitch H={H} />
          <Markers d={d} images={images} />
          {single ? (
            <div style={{ position: "absolute", left: 24, top: 20, display: "flex", padding: "6px 18px", borderRadius: 999, background: "rgba(6,12,22,0.7)", fontFamily: "Inter", fontWeight: 700, fontSize: 22, color: "#ffffff" }}>{`${cut(focusName, 16)}  ·  raqib: ${cut(oppName, 16)}`}</div>
          ) : null}
        </div>

        <div style={{ display: "flex", flex: 1 }} />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, height: 112, marginBottom: 44, fontFamily: "Oswald", fontWeight: 700, fontSize: 38, color: GOLD }}>{host(siteConfig.url)}</div>
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 10, display: "flex", background: `linear-gradient(90deg, ${GREEN}, #f5c518)` }} />
      </div>
    ),
    { width: WIDTH, height, fonts: OG_FONTS }
  );
}

export async function renderLineupPng(d: LineupImageData): Promise<ArrayBuffer> {
  try {
    return await (await draw(d, true)).arrayBuffer();
  } catch {
    return await (await draw(d, false)).arrayBuffer();
  }
}
