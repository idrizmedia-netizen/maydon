import { ImageResponse } from "next/og";
import { OG_FONTS } from "./og-fonts";

export type CardRow = { team: string; value: string };

export async function renderAiCard(d: { title: string; label: string; color: string; rows: CardRow[] }): Promise<ArrayBuffer> {
  return new ImageResponse(
    (
      <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", padding: 60, background: "#0E1621", color: "#fff", fontFamily: "Inter", borderTop: `16px solid ${d.color}` }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 28, color: "#9FB0C3" }}>
          <span>{d.label}</span>
          <span>MAYDON NEWS</span>
        </div>
        <div style={{ display: "flex", marginTop: 28, fontFamily: "Oswald", fontSize: 56, lineHeight: 1.2 }}>{d.title.slice(0, 80)}</div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: "auto" }}>
          {d.rows.map((r, i) => (
            <div key={r.team} style={{ display: "flex", justifyContent: "space-between", padding: "14px 24px", marginTop: 10, background: "#1A2635", fontSize: 34 }}>
              <span>{`${i + 1}. ${r.team}`}</span>
              <span>{r.value}</span>
            </div>
          ))}
        </div>
      </div>
    ),
    { width: 1200, height: 630, fonts: OG_FONTS },
  ).arrayBuffer();
}
