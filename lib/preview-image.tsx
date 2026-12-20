// "O'yin oldidan tahlil" maqolasi muqovasi (1200x630): ikki jamoa gerbi, vaqt va jamoalar reytingi chizig'i.

import { ImageResponse } from "next/og";
import { siteConfig } from "./config";
import { formatDate } from "./format";
import { Crest, GOLD, GREEN, MINT, cut, host, loadSiteLogo, prefetchImages, type ImagesMap } from "./games-image";
import { OG_FONTS } from "./og-fonts";
import type { LeagueDef } from "./sports-api";
import { latinSafe, shortTeamName } from "./team-name";

export type PreviewImageData = {
  def: LeagueDef;
  date: string;
  time: string;
  home: string;
  away: string;
  homeLogo: string | null;
  awayLogo: string | null;
  ratings: [number, number]; // Maydon reytingi: mezbon / mehmon (0-100)
  leagueLogo: string | null;
  images: ImagesMap;
};

export async function preparePreviewImage(d: Omit<PreviewImageData, "images">): Promise<PreviewImageData> {
  return { ...d, images: await prefetchImages([d.leagueLogo ?? "", d.homeLogo ?? "", d.awayLogo ?? ""]) };
}

async function draw(d: PreviewImageData, withImages: boolean): Promise<ImageResponse> {
  const images = withImages ? d.images : {};
  const siteLogo = await loadSiteLogo();
  const emblem = d.leagueLogo ? images[d.leagueLogo] : undefined;
  const home = latinSafe(shortTeamName(d.home));
  const away = latinSafe(shortTeamName(d.away));
  const [rh, ra] = d.ratings;
  const total = Math.max(1, rh + ra);
  const wh = Math.round((rh / total) * 100);
  return new ImageResponse(
    (
      <div style={{ position: "relative", width: "100%", height: "100%", display: "flex", flexDirection: "column", overflow: "hidden", fontFamily: "Inter", background: "linear-gradient(150deg, #0a1424 0%, #0d2a2c 55%, #0e3a2b 100%)" }}>
        <div style={{ position: "absolute", left: 300, top: -240, width: 600, height: 600, borderRadius: 300, border: "3px solid rgba(255,255,255,0.06)", display: "flex" }} />
        <div style={{ display: "flex", alignItems: "center", padding: "30px 48px 0 48px", height: 92 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 60, height: 60, borderRadius: 16, background: emblem ? "#ffffff" : d.def.color }}>
            {emblem ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={emblem} alt="" width={44} height={44} style={{ width: 44, height: 44, objectFit: "contain" }} />
            ) : (
              <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 22, color: "#ffffff" }}>{latinSafe(d.def.short)}</div>
            )}
          </div>
          <div style={{ display: "flex", marginLeft: 16, fontFamily: "Oswald", fontWeight: 700, fontSize: 30, letterSpacing: 1.5, color: "#ffffff", textTransform: "uppercase" }}>{cut(latinSafe(d.def.label), 30)}</div>
          <div style={{ display: "flex", marginLeft: "auto", padding: "8px 22px", borderRadius: 999, background: GOLD, fontFamily: "Inter", fontWeight: 700, fontSize: 24, color: "#10200f" }}>O'YIN OLDIDAN TAHLIL</div>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 70px 0 70px", height: 300 }}>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 360 }}>
            <Crest src={d.homeLogo} name={home} size={150} images={images} />
            <div style={{ display: "flex", marginTop: 14, fontFamily: "Oswald", fontWeight: 700, fontSize: home.length > 12 ? 40 : 50, color: "#ffffff", textTransform: "uppercase", whiteSpace: "nowrap" }}>{cut(home, 16)}</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
            <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 84, lineHeight: 1, color: GOLD }}>{d.time || "VS"}</div>
            <div style={{ display: "flex", marginTop: 8, fontFamily: "Inter", fontWeight: 500, fontSize: 24, color: "rgba(255,255,255,0.75)" }}>{formatDate(d.date).replace(/\s+\d{4}$/, "")}</div>
            <div style={{ display: "flex", marginTop: 14, padding: "4px 18px", borderRadius: 999, background: "rgba(255,255,255,0.1)", border: "1px solid rgba(255,255,255,0.16)", fontFamily: "Inter", fontWeight: 700, fontSize: 21, color: MINT }}>Hisobni toping!</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 360 }}>
            <Crest src={d.awayLogo} name={away} size={150} images={images} />
            <div style={{ display: "flex", marginTop: 14, fontFamily: "Oswald", fontWeight: 700, fontSize: away.length > 12 ? 40 : 50, color: "#ffffff", textTransform: "uppercase", whiteSpace: "nowrap" }}>{cut(away, 16)}</div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", padding: "22px 70px 0 70px" }}>
          <div style={{ display: "flex", width: "100%", borderRadius: 12, overflow: "hidden" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-start", paddingLeft: 18, width: `${Math.min(Math.max(wh, 15), 85)}%`, height: 46, background: "#2fa866", fontFamily: "Oswald", fontWeight: 700, fontSize: 26, color: "#ffffff" }}>{rh}</div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", paddingRight: 18, flex: 1, height: 46, background: "#2B6CB0", fontFamily: "Oswald", fontWeight: 700, fontSize: 26, color: "#ffffff" }}>{ra}</div>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8, fontFamily: "Inter", fontWeight: 500, fontSize: 20, color: "rgba(255,255,255,0.7)" }}>
            <span>{cut(home, 16)}</span>
            <span>Maydon reytingi (100 ball)</span>
            <span>{cut(away, 16)}</span>
          </div>
        </div>

        <div style={{ position: "absolute", left: 48, right: 44, bottom: 22, height: 40, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          {siteLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={siteLogo} alt="" width={246} height={34} style={{ width: 246, height: 34 }} />
          ) : (
            <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 28, color: "#ffffff" }}>{siteConfig.name.toUpperCase()}</div>
          )}
          <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 25, color: MINT }}>{host(siteConfig.url)}</div>
        </div>
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 8, display: "flex", background: `linear-gradient(90deg, ${GREEN}, #f5c518)` }} />
      </div>
    ),
    { width: 1200, height: 630, fonts: OG_FONTS }
  );
}

export async function renderPreviewPng(d: PreviewImageData): Promise<ArrayBuffer> {
  try {
    return await (await draw(d, true)).arrayBuffer();
  } catch {
    return await (await draw(d, false)).arrayBuffer();
  }
}
