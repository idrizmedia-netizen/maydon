// Asosiy tarkiblar rasmi (Telegram uchun): ikkala jamoaning 11 tadan boshlang'ich futbolchisi, raqami va o'rni, sxema (4-3-3 va h.k.).
// Uslub lib/games-image.tsx va lib/match-image.tsx bilan bir xil (shriftlar, jamoa ranglari, pastki sayt qismi).

import { ImageResponse } from "next/og";
import { siteConfig } from "./config";
import type { TeamLineup } from "./espn";
import { Crest, GOLD, GREEN, MINT, WIDTH, cut, host, loadSiteLogo, prefetchImages, type ImagesMap } from "./games-image";
import { lift } from "./match-image";
import { OG_FONTS } from "./og-fonts";
import type { LeagueDef } from "./sports-api";
import { latinSafe, shortTeamName } from "./team-name";

const ROW_H = 64;
const COL_W = 488;

export type LineupImageData = { def: LeagueDef; kickoff: string; lineups: [TeamLineup, TeamLineup]; leagueLogo: string | null; images: ImagesMap };

export async function prepareLineupImage(def: LeagueDef, kickoff: string, lineups: [TeamLineup, TeamLineup], leagueLogo: string | null): Promise<LineupImageData> {
  const images = await prefetchImages([leagueLogo ?? "", lineups[0].logo ?? "", lineups[1].logo ?? ""]);
  return { def, kickoff, lineups, leagueLogo, images };
}

function Column({ l, images }: { l: TeamLineup; images: ImagesMap }) {
  const color = lift(l.color ?? (l.side === "home" ? "#1B8A4B" : "#2B6CB0"));
  const name = latinSafe(shortTeamName(l.team));
  return (
    <div style={{ display: "flex", flexDirection: "column", width: COL_W, borderRadius: 26, background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.12)", overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", height: 118, padding: "0 22px", background: `linear-gradient(100deg, ${color} 0%, rgba(8,16,28,0) 100%)` }}>
        <div style={{ display: "flex", padding: 5, borderRadius: 40, background: "rgba(255,255,255,0.25)" }}>
          <Crest src={l.logo} name={name} size={66} images={images} />
        </div>
        <div style={{ display: "flex", flexDirection: "column", marginLeft: 16 }}>
          <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: name.length > 13 ? 34 : 40, color: "#ffffff", textTransform: "uppercase", letterSpacing: 1 }}>{cut(name, 16)}</div>
          {l.formation ? <div style={{ display: "flex", fontFamily: "Inter", fontWeight: 700, fontSize: 21, color: GOLD }}>{`Sxema: ${l.formation}`}</div> : null}
        </div>
      </div>
      {l.players.map((p, i) => {
        const pn = latinSafe(p.name);
        return (
          <div key={i} style={{ display: "flex", alignItems: "center", height: ROW_H, padding: "0 20px", borderTop: "1px solid rgba(255,255,255,0.08)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 44, height: 44, borderRadius: 22, background: color, fontFamily: "Oswald", fontWeight: 700, fontSize: 24, color: "#ffffff" }}>{p.jersey || "-"}</div>
            <div style={{ display: "flex", flex: 1, marginLeft: 16, fontFamily: "Inter", fontWeight: 700, fontSize: pn.length > 17 ? 23 : 27, color: "#ffffff", whiteSpace: "nowrap" }}>{cut(pn, 24)}</div>
            <div style={{ display: "flex", fontFamily: "Inter", fontWeight: 500, fontSize: 19, color: MINT, letterSpacing: 1 }}>{p.pos}</div>
          </div>
        );
      })}
    </div>
  );
}

async function draw(d: LineupImageData, withImages: boolean): Promise<ImageResponse> {
  const images = withImages ? d.images : {};
  const siteLogo = await loadSiteLogo();
  const emblem = d.leagueLogo ? images[d.leagueLogo] : undefined;
  const height = 48 + 64 + 30 + 92 + 16 + 40 + 30 + (118 + 11 * ROW_H + 2) + 36 + 112 + 44;
  return new ImageResponse(
    (
      <div style={{ position: "relative", width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: "48px 40px 0 40px", overflow: "hidden", fontFamily: "Inter", background: "linear-gradient(165deg, #0a1424 0%, #0d2a2c 55%, #0e3a2b 100%)" }}>
        <div style={{ position: "absolute", top: -300, right: -260, width: 760, height: 760, borderRadius: 380, border: "3px solid rgba(255,255,255,0.05)", display: "flex" }} />
        <div style={{ position: "absolute", bottom: -330, left: -260, width: 700, height: 700, borderRadius: 350, border: "3px solid rgba(255,255,255,0.04)", display: "flex" }} />

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: 64, flexShrink: 0 }}>
          {siteLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={siteLogo} alt="" width={256} height={56} style={{ width: 256, height: 56 }} />
          ) : (
            <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 46, color: "#ffffff", letterSpacing: 2 }}>{siteConfig.name.toUpperCase()}</div>
          )}
          <div style={{ display: "flex", alignItems: "center", padding: "8px 24px", borderRadius: 999, background: GOLD, fontFamily: "Inter", fontWeight: 800, fontSize: 26, color: "#10200f" }}>{`${d.kickoff}  Toshkent vaqti`}</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", flexShrink: 0, marginTop: 30, height: 92 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 80, height: 80, borderRadius: 22, background: emblem ? "#ffffff" : d.def.color }}>
            {emblem ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={emblem} alt="" width={58} height={58} style={{ width: 58, height: 58, objectFit: "contain" }} />
            ) : (
              <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 30, color: "#ffffff" }}>{latinSafe(d.def.short)}</div>
            )}
          </div>
          <div style={{ display: "flex", marginLeft: 22, fontFamily: "Oswald", fontWeight: 700, fontSize: 76, lineHeight: 1, letterSpacing: 1.5, color: "#ffffff", textTransform: "uppercase" }}>Asosiy tarkiblar</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", flexShrink: 0, marginTop: 16, height: 40 }}>
          <div style={{ display: "flex", width: 90, height: 6, borderRadius: 3, background: `linear-gradient(90deg, ${GREEN}, #f5c518)` }} />
          <div style={{ display: "flex", marginLeft: 18, fontFamily: "Inter", fontWeight: 500, fontSize: 27, color: "rgba(255,255,255,0.7)" }}>{cut(latinSafe(d.def.label), 44)}</div>
        </div>
        <div style={{ display: "flex", height: 30, flexShrink: 0 }} />

        <div style={{ display: "flex", justifyContent: "space-between", flexShrink: 0 }}>
          <Column l={d.lineups[0]} images={images} />
          <Column l={d.lineups[1]} images={images} />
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
