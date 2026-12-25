import { ImageResponse } from "next/og";
import { Crest, loadSiteLogo, prefetchImages } from "./games-image";
import { OG_FONTS } from "./og-fonts";

export type CardRow = { team: string; value: string; crest?: string | null };

export async function renderAiCard(d: { title: string; label: string; color: string; rows: CardRow[] }): Promise<ArrayBuffer> {
  const [siteLogo, images] = await Promise.all([loadSiteLogo(), prefetchImages(d.rows.map((r) => r.crest ?? ""))]);
  const big = d.rows.length < 2;
  // Har sarlavhaga o'z ranglari
  const palettes = [["#1D2B64", "#7B2FF7", "#FFD166"], ["#0F5132", "#11998E", "#F9F871"], ["#7A0C2E", "#E94057", "#FFE29A"], ["#0B3C5D", "#1C92D2", "#A8FF78"], ["#5B1A00", "#F2711C", "#FFF1C1"], ["#2B0B45", "#C31C8B", "#7CF5FF"]];
  const [from, to, accent] = palettes[[...d.title].reduce((n, c) => n + c.charCodeAt(0), 0) % palettes.length];
  return new ImageResponse(
    (
      <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", padding: "40px 60px", backgroundImage: `linear-gradient(135deg, ${from} 0%, ${to} 100%)`, color: "#fff", fontFamily: "Inter", borderTop: `16px solid ${accent}` }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 28, color: "#fff" }}>
          <span style={{ padding: "8px 22px", borderRadius: 30, background: d.color, fontWeight: 700 }}>{d.label}</span>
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
            <div key={r.team} style={{ display: "flex", alignItems: "center", padding: "10px 24px", marginTop: 10, borderRadius: 16, background: i === 0 ? accent : "rgba(0,0,0,0.35)", color: i === 0 ? "#111" : "#fff", fontSize: 34 }}>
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
