import { ImageResponse } from "next/og";
import { Crest, loadSiteLogo, prefetchImages } from "./games-image";
import { OG_FONTS } from "./og-fonts";

export type CardRow = { team: string; value: string; crest?: string | null };

export async function renderAiCard(d: { title: string; label: string; color: string; rows: CardRow[] }): Promise<ArrayBuffer> {
  const [siteLogo, images] = await Promise.all([loadSiteLogo(), prefetchImages(d.rows.map((r) => r.crest ?? ""))]);
  const big = d.rows.length < 2;
  return new ImageResponse(
    (
      <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", padding: "40px 60px", background: "#0E1621", color: "#fff", fontFamily: "Inter", borderTop: `16px solid ${d.color}` }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 28, color: "#9FB0C3" }}>
          <span>{d.label}</span>
          {siteLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={siteLogo} alt="" width={344} height={48} style={{ width: 344, height: 48 }} />
          ) : (
            <span>MAYDON NEWS</span>
          )}
        </div>
        <div style={{ display: "flex", marginTop: big ? 60 : 24, fontFamily: "Oswald", fontSize: big ? 72 : 50, lineHeight: 1.2 }}>{d.title.slice(0, 90)}</div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: "auto" }}>
          {d.rows.map((r, i) => (
            <div key={r.team} style={{ display: "flex", alignItems: "center", padding: "10px 24px", marginTop: 10, background: "#1A2635", fontSize: 34 }}>
              {!big && <span style={{ width: 50 }}>{i + 1}</span>}
              <Crest src={r.crest} name={r.team} size={64} images={images} />
              <span style={{ marginLeft: 20 }}>{r.team}</span>
              <span style={{ marginLeft: "auto" }}>{r.value}</span>
            </div>
          ))}
        </div>
      </div>
    ),
    { width: 1200, height: 630, fonts: OG_FONTS },
  ).arrayBuffer();
}
