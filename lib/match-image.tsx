// Maqola muqovasi: bitta o'yinning kartochkasi (1200x630, ijtimoiy tarmoqlarda ham chiroyli ko'rinadi).
// Rasmda: liga va sana, ikki jamoa logotipi va nomi, katta hisob, har bir tomonning gol urganlari (daqiqalari bilan),
// pastda sayt logotipi. Uslub, shriftlar va logotip yuklash lib/games-image.tsx bilan bir xil.

import { ImageResponse } from "next/og";
import { siteConfig } from "./config";
import { formatDate } from "./format";
import { Crest, GOLD, GREEN, MINT, cut, host, loadSiteLogo, prefetchImages, type ImagesMap } from "./games-image";
import { surname, type MatchReport } from "./match-report";
import { OG_FONTS } from "./og-fonts";
import { latinSafe, shortTeamName } from "./team-name";

const W = 1200;
const H = 630;

// ---------- Ranglar: jamoa rangidan fon gradienti ----------
const DEFAULT_HOME = "#1B8A4B";
const DEFAULT_AWAY = "#2B6CB0";

function rgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
// Juda to'q ranglar (qora, to'q ko'k) fonda ko'rinmaydi: ularni oq bilan aralashtirib yoritamiz.
export function lift(hex: string): string {
  const [r, g, b] = rgb(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const k = lum < 0.28 ? 0.38 : lum < 0.4 ? 0.18 : 0;
  const m = (v: number) => Math.round(v + (255 - v) * k);
  return `rgb(${m(r)}, ${m(g)}, ${m(b)})`;
}

// Futbolchi bo'yicha guruhlab: { name: "MakKonnell", mins: "36', 40'" }
type Scorer = { name: string; mins: string };
function scorers(r: MatchReport, side: "home" | "away"): Scorer[] {
  const by = new Map<string, string[]>();
  for (const g of r.goals.filter((x) => x.side === side)) {
    const list = by.get(g.player) ?? [];
    list.push(g.minute + (g.kind === "penalty" ? " (p)" : g.kind === "own" ? " (o'z)" : ""));
    by.set(g.player, list);
  }
  return [...by.entries()].map(([name, mins]) => ({ name: latinSafe(surname(name)), mins: mins.join(", ") }));
}

export type MatchImageData = { report: MatchReport; leagueLogo: string | null; images: ImagesMap };

export async function prepareMatchImage(report: MatchReport, leagueLogo: string | null): Promise<MatchImageData> {
  const images = await prefetchImages([report.homeLogo ?? "", report.awayLogo ?? "", leagueLogo ?? ""]);
  return { report, leagueLogo, images };
}

const MAX_LINES = 5;

function ScorerList({ list, align }: { list: Scorer[]; align: "left" | "right" }) {
  const shown = list.slice(0, MAX_LINES);
  const extra = list.length - shown.length;
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, alignItems: align === "right" ? "flex-end" : "flex-start" }}>
      {shown.map((sc, i) => (
        <div key={i} style={{ display: "flex", alignItems: "center", flexDirection: align === "right" ? "row-reverse" : "row", height: 31 }}>
          <div style={{ display: "flex", width: 11, height: 11, borderRadius: 6, background: GOLD, flexShrink: 0 }} />
          <div style={{ display: "flex", margin: "0 12px", fontFamily: "Inter", fontWeight: 700, fontSize: 23, color: "#ffffff", whiteSpace: "nowrap" }}>{cut(sc.name, 18)}</div>
          <div style={{ display: "flex", fontFamily: "Inter", fontWeight: 500, fontSize: 21, color: MINT, whiteSpace: "nowrap" }}>{cut(sc.mins, 24)}</div>
        </div>
      ))}
      {extra > 0 ? <div style={{ display: "flex", fontFamily: "Inter", fontSize: 19, color: "rgba(255,255,255,0.6)", height: 28 }}>{`+${extra} ta futbolchi`}</div> : null}
    </div>
  );
}

function CrestBig({ src, name, images }: { src: string | null; name: string; images: ImagesMap }) {
  return (
    <div style={{ display: "flex", padding: 7, borderRadius: 120, background: "rgba(255,255,255,0.22)" }}>
      <Crest src={src} name={name} size={176} images={images} />
    </div>
  );
}

async function draw(d: MatchImageData, withImages: boolean): Promise<ImageResponse> {
  const r = d.report;
  const images = withImages ? d.images : {};
  const siteLogo = await loadSiteLogo();
  const emblem = d.leagueLogo ? images[d.leagueLogo] : undefined;
  const c1 = lift(r.homeColor ?? DEFAULT_HOME);
  const c2 = lift(r.awayColor ?? DEFAULT_AWAY);
  const homeName = latinSafe(shortTeamName(r.home));
  const awayName = latinSafe(shortTeamName(r.away));
  const homeLogo = withImages && r.homeLogo ? images[r.homeLogo] : undefined;
  const awayLogo = withImages && r.awayLogo ? images[r.awayLogo] : undefined;
  const pens = r.penHome !== null && r.penAway !== null;
  const sh = scorers(r, "home");
  const sa = scorers(r, "away");
  const hasPanel = sh.length + sa.length > 0;

  return new ImageResponse(
    (
      <div style={{ position: "relative", width: "100%", height: "100%", display: "flex", flexDirection: "column", overflow: "hidden", fontFamily: "Inter", background: "#070d18" }}>
        {/* Jamoa ranglaridan fon */}
        <div style={{ position: "absolute", left: 0, top: 0, width: 700, height: 630, display: "flex", background: `linear-gradient(115deg, ${c1} 0%, rgba(7,13,24,0) 80%)` }} />
        <div style={{ position: "absolute", right: 0, top: 0, width: 700, height: 630, display: "flex", background: `linear-gradient(245deg, ${c2} 0%, rgba(7,13,24,0) 80%)` }} />
        {/* Katta yarim shaffof gerblar */}
        {homeLogo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={homeLogo} alt="" width={520} height={520} style={{ position: "absolute", left: -110, top: 40, width: 520, height: 520, opacity: 0.1, objectFit: "contain" }} />
        ) : null}
        {awayLogo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={awayLogo} alt="" width={520} height={520} style={{ position: "absolute", right: -110, top: 40, width: 520, height: 520, opacity: 0.1, objectFit: "contain" }} />
        ) : null}
        {/* Pastga qarab qorayish: matn o'qilishi uchun */}
        <div style={{ position: "absolute", left: 0, top: 0, width: 1200, height: 630, display: "flex", background: "linear-gradient(180deg, rgba(7,13,24,0.1) 0%, rgba(7,13,24,0.05) 45%, rgba(7,13,24,0.82) 100%)" }} />

        <div style={{ position: "relative", display: "flex", flexDirection: "column", width: "100%", height: "100%", padding: "26px 44px 0 44px" }}>
          {/* Tepa: liga, bosqich, sana */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: 52, flexShrink: 0 }}>
            <div style={{ display: "flex", alignItems: "center" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 50, height: 50, borderRadius: 14, background: emblem ? "#ffffff" : r.def.color }}>
                {emblem ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={emblem} alt="" width={36} height={36} style={{ width: 36, height: 36, objectFit: "contain" }} />
                ) : (
                  <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 19, color: "#ffffff" }}>{latinSafe(r.def.short)}</div>
                )}
              </div>
              <div style={{ display: "flex", marginLeft: 16, fontFamily: "Oswald", fontWeight: 700, fontSize: 29, letterSpacing: 1.5, color: "#ffffff", textTransform: "uppercase" }}>{cut(latinSafe(r.def.label), 38)}</div>
              {r.note ? (
                <div style={{ display: "flex", marginLeft: 14, padding: "5px 16px", borderRadius: 999, background: "rgba(255,255,255,0.16)", fontFamily: "Inter", fontWeight: 700, fontSize: 19, color: "#ffffff" }}>{cut(latinSafe(r.note), 22)}</div>
              ) : null}
            </div>
            <div style={{ display: "flex", padding: "8px 22px", borderRadius: 999, background: "rgba(0,0,0,0.38)", border: "1px solid rgba(255,255,255,0.18)", fontFamily: "Inter", fontWeight: 700, fontSize: 22, color: "#ffffff" }}>{formatDate(r.date)}</div>
          </div>

          {/* O'rta: gerblar va hisob */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 14, height: 262, flexShrink: 0 }}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 330 }}>
              <CrestBig src={r.homeLogo} name={homeName} images={images} />
              <div style={{ display: "flex", marginTop: 10, fontFamily: "Oswald", fontWeight: 700, fontSize: homeName.length > 14 ? 34 : 42, color: "#ffffff", textTransform: "uppercase", letterSpacing: 1, textShadow: "0 3px 14px rgba(0,0,0,0.5)" }}>{cut(homeName, 18)}</div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 440, flexShrink: 0 }}>
              <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 186, lineHeight: 1, color: "#ffffff", letterSpacing: 2, whiteSpace: "nowrap", textShadow: "0 8px 34px rgba(0,0,0,0.55)" }}>{`${r.homeScore} : ${r.awayScore}`}</div>
              <div style={{ display: "flex", marginTop: 4, padding: "5px 22px", borderRadius: 999, background: GOLD, fontFamily: "Inter", fontWeight: 800, fontSize: 20, letterSpacing: 3, color: "#10200f" }}>
                {pens ? `PENALTILAR ${r.penHome}:${r.penAway}` : "O'YIN YAKUNI"}
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 330 }}>
              <CrestBig src={r.awayLogo} name={awayName} images={images} />
              <div style={{ display: "flex", marginTop: 10, fontFamily: "Oswald", fontWeight: 700, fontSize: awayName.length > 14 ? 34 : 42, color: "#ffffff", textTransform: "uppercase", letterSpacing: 1, textShadow: "0 3px 14px rgba(0,0,0,0.5)" }}>{cut(awayName, 18)}</div>
            </div>
          </div>

          {/* Gol urganlar paneli */}
          {hasPanel ? (
            <div style={{ display: "flex", marginTop: 18, padding: "14px 30px", borderRadius: 22, background: "rgba(5,10,20,0.55)", border: "1px solid rgba(255,255,255,0.14)" }}>
              <ScorerList list={sh} align="right" />
              <div style={{ display: "flex", width: 2, margin: "0 26px", background: "rgba(255,255,255,0.18)" }} />
              <ScorerList list={sa} align="left" />
            </div>
          ) : null}

          <div style={{ display: "flex", flex: 1 }} />
          {/* Past: sayt */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: 54, flexShrink: 0, marginBottom: 6 }}>
            {siteLogo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={siteLogo} alt="" width={146} height={32} style={{ width: 146, height: 32 }} />
            ) : (
              <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 28, color: "#ffffff", letterSpacing: 2 }}>{siteConfig.name.toUpperCase()}</div>
            )}
            <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 25, color: GOLD }}>{host(siteConfig.url)}</div>
          </div>
        </div>
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 8, display: "flex", background: `linear-gradient(90deg, ${GREEN}, #f5c518)` }} />
      </div>
    ),
    { width: W, height: H, fonts: OG_FONTS }
  );
}

// PNG baytlari. Logotiplar bilan chizish xato bersa, logotipsiz qayta uriniladi.
export async function renderMatchPng(d: MatchImageData): Promise<ArrayBuffer> {
  try {
    return await (await draw(d, true)).arrayBuffer();
  } catch {
    return await (await draw(d, false)).arrayBuffer();
  }
}
