// "N-tur yakunlandi" maqolasi muqovasi (1200x630): sarlavha, tur statistikasi va eng muhim natijalar (gerblar bilan).
// Uslub lib/match-image.tsx bilan bir xil (shriftlar, logotip, pastki sayt qismi).

import { ImageResponse } from "next/og";
import { siteConfig } from "./config";
import { formatDate } from "./format";
import { Crest, GOLD, GREEN, MINT, cut, host, loadSiteLogo, prefetchImages, type ImagesMap } from "./games-image";
import { OG_FONTS } from "./og-fonts";
import type { LeagueDef } from "./sports-api";
import { latinSafe, shortTeamName } from "./team-name";

export type RoundRow = { home: string; away: string; homeLogo: string | null; awayLogo: string | null; hs: number; as: number };
export type RoundImageData = {
  def: LeagueDef;
  title: string; // masalan "17-tur yakunlandi"
  date: string;
  games: number;
  goals: number;
  rows: RoundRow[]; // eng muhim 5 tasi
  leagueLogo: string | null;
  images: ImagesMap;
};

export async function prepareRoundImage(d: Omit<RoundImageData, "images">): Promise<RoundImageData> {
  const urls = [d.leagueLogo ?? "", ...d.rows.flatMap((r) => [r.homeLogo ?? "", r.awayLogo ?? ""])];
  return { ...d, images: await prefetchImages(urls) };
}

const avg = (goals: number, games: number) => (games ? (goals / games).toFixed(1).replace(".", ",") : "0");

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "12px 26px", borderRadius: 20, background: "rgba(255,255,255,0.1)", border: "1px solid rgba(255,255,255,0.16)" }}>
      <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 52, lineHeight: 1, color: GOLD }}>{value}</div>
      <div style={{ display: "flex", marginTop: 4, fontFamily: "Inter", fontWeight: 500, fontSize: 19, color: "rgba(255,255,255,0.75)" }}>{label}</div>
    </div>
  );
}

async function draw(d: RoundImageData, withImages: boolean): Promise<ImageResponse> {
  const images = withImages ? d.images : {};
  const siteLogo = await loadSiteLogo();
  const emblem = d.leagueLogo ? images[d.leagueLogo] : undefined;
  return new ImageResponse(
    (
      <div style={{ position: "relative", width: "100%", height: "100%", display: "flex", overflow: "hidden", fontFamily: "Inter", background: "linear-gradient(150deg, #0a1424 0%, #0d2a2c 55%, #0e3a2b 100%)" }}>
        <div style={{ position: "absolute", left: 0, top: 0, width: 640, height: 630, display: "flex", background: `linear-gradient(115deg, ${d.def.color} 0%, rgba(7,13,24,0) 75%)`, opacity: 0.55 }} />
        <div style={{ position: "absolute", top: -260, right: -240, width: 700, height: 700, borderRadius: 350, border: "3px solid rgba(255,255,255,0.06)", display: "flex" }} />

        {/* Chap: sarlavha va statistika */}
        <div style={{ position: "relative", display: "flex", flexDirection: "column", width: 600, padding: "34px 0 0 48px" }}>
          <div style={{ display: "flex", alignItems: "center", height: 70 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 66, height: 66, borderRadius: 18, background: emblem ? "#ffffff" : d.def.color }}>
              {emblem ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={emblem} alt="" width={48} height={48} style={{ width: 48, height: 48, objectFit: "contain" }} />
              ) : (
                <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 24, color: "#ffffff" }}>{latinSafe(d.def.short)}</div>
              )}
            </div>
            <div style={{ display: "flex", marginLeft: 16, fontFamily: "Oswald", fontWeight: 700, fontSize: 31, letterSpacing: 1.5, color: "#ffffff", textTransform: "uppercase" }}>{cut(latinSafe(d.def.label), 26)}</div>
          </div>
          <div style={{ display: "flex", marginTop: 34, fontFamily: "Oswald", fontWeight: 700, fontSize: d.title.length > 22 ? 70 : 88, lineHeight: 1.02, letterSpacing: 1, color: "#ffffff", textTransform: "uppercase" }}>{latinSafe(d.title)}</div>
          <div style={{ display: "flex", marginTop: 16, width: 110, height: 7, borderRadius: 4, background: `linear-gradient(90deg, ${GREEN}, #f5c518)` }} />
          <div style={{ display: "flex", marginTop: 18, fontFamily: "Inter", fontWeight: 500, fontSize: 25, color: "rgba(255,255,255,0.75)" }}>{formatDate(d.date)}</div>
          <div style={{ display: "flex", marginTop: 26 }}>
            <Stat value={String(d.games)} label="o'yin" />
            <div style={{ display: "flex", width: 14 }} />
            <Stat value={String(d.goals)} label="gol" />
            <div style={{ display: "flex", width: 14 }} />
            <Stat value={avg(d.goals, d.games)} label="o'rtacha" />
          </div>
        </div>

        {/* O'ng: eng muhim natijalar */}
        <div style={{ position: "relative", display: "flex", flexDirection: "column", justifyContent: "center", width: 600, padding: "28px 44px 70px 0" }}>
          <div style={{ display: "flex", flexDirection: "column", borderRadius: 28, background: "rgba(5,10,20,0.55)", border: "1px solid rgba(255,255,255,0.14)", overflow: "hidden" }}>
            {d.rows.map((r, i) => {
              const h = latinSafe(shortTeamName(r.home));
              const a = latinSafe(shortTeamName(r.away));
              return (
                <div key={i} style={{ display: "flex", alignItems: "center", height: 84, padding: "0 20px", borderTop: i === 0 ? "0" : "1px solid rgba(255,255,255,0.1)" }}>
                  <div style={{ display: "flex", flex: 1, justifyContent: "flex-end", fontFamily: "Inter", fontWeight: 700, fontSize: 24, color: r.hs < r.as ? "rgba(255,255,255,0.6)" : "#ffffff", whiteSpace: "nowrap" }}>{cut(h, 14)}</div>
                  <div style={{ display: "flex", marginLeft: 10 }}>
                    <Crest src={r.homeLogo} name={h} size={46} images={images} />
                  </div>
                  <div style={{ display: "flex", justifyContent: "center", width: 104, fontFamily: "Oswald", fontWeight: 700, fontSize: 40, color: GOLD }}>{`${r.hs}:${r.as}`}</div>
                  <div style={{ display: "flex", marginRight: 10 }}>
                    <Crest src={r.awayLogo} name={a} size={46} images={images} />
                  </div>
                  <div style={{ display: "flex", flex: 1, fontFamily: "Inter", fontWeight: 700, fontSize: 24, color: r.as < r.hs ? "rgba(255,255,255,0.6)" : "#ffffff", whiteSpace: "nowrap" }}>{cut(a, 14)}</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Past: sayt */}
        <div style={{ position: "absolute", left: 48, right: 44, bottom: 24, height: 44, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          {siteLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={siteLogo} alt="" width={246} height={34} style={{ width: 246, height: 34 }} />
          ) : (
            <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 28, color: "#ffffff", letterSpacing: 2 }}>{siteConfig.name.toUpperCase()}</div>
          )}
          <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 25, color: MINT }}>{host(siteConfig.url)}</div>
        </div>
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 8, display: "flex", background: `linear-gradient(90deg, ${GREEN}, #f5c518)` }} />
      </div>
    ),
    { width: 1200, height: 630, fonts: OG_FONTS }
  );
}

export async function renderRoundPng(d: RoundImageData): Promise<ArrayBuffer> {
  try {
    return await (await draw(d, true)).arrayBuffer();
  } catch {
    return await (await draw(d, false)).arrayBuffer();
  }
}
