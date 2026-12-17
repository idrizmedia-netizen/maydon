// Maqola muqovasi: bitta o'yinning kartochkasi (1200x630, ijtimoiy tarmoqlarda ham chiroyli ko'rinadi).
// Rasmda: liga va sana, ikki jamoa logotipi va nomi, katta hisob, har bir tomonning gol urganlari (daqiqalari bilan),
// pastda sayt logotipi. Uslub, shriftlar va logotip yuklash lib/games-image.tsx bilan bir xil.

import { ImageResponse } from "next/og";
import { siteConfig } from "./config";
import { formatDate } from "./format";
import { Crest, GOLD, GREEN, MINT, cut, host, loadSiteLogo, prefetchImages, type ImagesMap } from "./games-image";
import type { MatchReport } from "./match-report";
import { OG_FONTS } from "./og-fonts";
import { latinSafe, shortTeamName } from "./team-name";

const W = 1200;
const H = 630;

// Futbolchi bo'yicha guruhlab: { name: "Raphinha", mins: "23', 45+2' (pen.)" }
type Scorer = { name: string; mins: string };
function scorers(r: MatchReport, side: "home" | "away"): Scorer[] {
  const by = new Map<string, string[]>();
  for (const g of r.goals.filter((x) => x.side === side)) {
    const list = by.get(g.player) ?? [];
    list.push(g.minute + (g.kind === "penalty" ? " (pen.)" : g.kind === "own" ? " (o'z)" : ""));
    by.set(g.player, list);
  }
  return [...by.entries()].map(([name, mins]) => ({ name: latinSafe(name), mins: mins.join(", ") }));
}

export type MatchImageData = { report: MatchReport; leagueLogo: string | null; images: ImagesMap };

export async function prepareMatchImage(report: MatchReport, leagueLogo: string | null): Promise<MatchImageData> {
  const images = await prefetchImages([report.homeLogo ?? "", report.awayLogo ?? "", leagueLogo ?? ""]);
  return { report, leagueLogo, images };
}

const MAX_LINES = 7; // tepa-pastdagi bo'sh joyga sig'adigan qatorlar soni

function Side({ r, side, images }: { r: MatchReport; side: "home" | "away"; images: ImagesMap }) {
  const name = latinSafe(shortTeamName(side === "home" ? r.home : r.away));
  const logo = side === "home" ? r.homeLogo : r.awayLogo;
  const all = scorers(r, side);
  // Ro'yxat sig'masa, kesiladi; uzun daqiqalar ro'yxati ikkinchi qatorga tushadi.
  const shown: (Scorer & { two: boolean })[] = [];
  let lines = 0;
  for (const sc of all) {
    const two = `${sc.name}  ${sc.mins}`.length > 30;
    if (lines + (two ? 2 : 1) > MAX_LINES) break;
    shown.push({ ...sc, two });
    lines += two ? 2 : 1;
  }
  const extra = all.length - shown.length;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 380, flexShrink: 0 }}>
      <Crest src={logo} name={name} size={150} images={images} />
      <div style={{ display: "flex", marginTop: 14, fontFamily: "Oswald", fontWeight: 700, fontSize: name.length > 14 ? 38 : 46, color: "#ffffff", textTransform: "uppercase", letterSpacing: 1 }}>
        {cut(name, 18)}
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginTop: 10 }}>
        {shown.map((sc, i) =>
          sc.two ? (
            <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", marginBottom: 2 }}>
              <div style={{ display: "flex", fontFamily: "Inter", fontWeight: 700, fontSize: 23, color: "rgba(255,255,255,0.95)", lineHeight: 1.3, whiteSpace: "nowrap" }}>{cut(sc.name, 26)}</div>
              <div style={{ display: "flex", fontFamily: "Inter", fontWeight: 500, fontSize: 21, color: MINT, lineHeight: 1.25, whiteSpace: "nowrap" }}>{cut(sc.mins, 34)}</div>
            </div>
          ) : (
            <div key={i} style={{ display: "flex", fontFamily: "Inter", fontWeight: 500, fontSize: 23, color: "rgba(255,255,255,0.92)", lineHeight: 1.35, whiteSpace: "nowrap" }}>
              <span style={{ fontWeight: 700 }}>{cut(sc.name, 22)}</span>
              <span style={{ marginLeft: 10, color: MINT }}>{sc.mins}</span>
            </div>
          )
        )}
        {extra > 0 ? <div style={{ display: "flex", fontFamily: "Inter", fontSize: 20, color: "rgba(255,255,255,0.55)" }}>{`+${extra} ta futbolchi`}</div> : null}
      </div>
    </div>
  );
}

async function draw(d: MatchImageData, withImages: boolean): Promise<ImageResponse> {
  const r = d.report;
  const images = withImages ? d.images : {};
  const siteLogo = await loadSiteLogo();
  const emblem = d.leagueLogo ? images[d.leagueLogo] : undefined;
  return new ImageResponse(
    (
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          padding: "34px 48px 0 48px",
          overflow: "hidden",
          fontFamily: "Inter",
          background: "linear-gradient(165deg, #0a1424 0%, #0d2a2c 55%, #0e3a2b 100%)",
        }}
      >
        <div style={{ position: "absolute", top: -330, right: -250, width: 780, height: 780, borderRadius: 390, border: "3px solid rgba(255,255,255,0.05)", display: "flex" }} />
        <div style={{ position: "absolute", bottom: -380, left: -260, width: 700, height: 700, borderRadius: 350, border: "3px solid rgba(255,255,255,0.04)", display: "flex" }} />

        {/* Tepa: liga va sana */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: 56, flexShrink: 0 }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 52, height: 52, borderRadius: 14, background: emblem ? "#ffffff" : r.def.color }}>
              {emblem ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={emblem} alt="" width={38} height={38} style={{ width: 38, height: 38, objectFit: "contain" }} />
              ) : (
                <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 20, color: "#ffffff" }}>{latinSafe(r.def.short)}</div>
              )}
            </div>
            <div style={{ display: "flex", marginLeft: 16, fontFamily: "Oswald", fontWeight: 700, fontSize: 30, letterSpacing: 1.5, color: "#ffffff", textTransform: "uppercase" }}>
              {cut(latinSafe(r.def.label), 40)}
            </div>
          </div>
          <div style={{ display: "flex", padding: "8px 22px", borderRadius: 999, background: "rgba(255,255,255,0.1)", border: "1px solid rgba(255,255,255,0.14)", fontFamily: "Inter", fontWeight: 700, fontSize: 24, color: "rgba(255,255,255,0.92)" }}>
            {formatDate(r.date)}
          </div>
        </div>

        {/* O'rta: jamoalar va hisob */}
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginTop: 22, flex: 1 }}>
          <Side r={r} side="home" images={images} />
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 320, flexShrink: 0, marginTop: 8 }}>
            <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 124, lineHeight: 1.1, color: GOLD, letterSpacing: 1, whiteSpace: "nowrap" }}>{`${r.homeScore} : ${r.awayScore}`}</div>
            <div style={{ display: "flex", marginTop: 6, padding: "4px 18px", borderRadius: 999, background: "rgba(0,0,0,0.35)", fontFamily: "Inter", fontWeight: 700, fontSize: 20, letterSpacing: 3, color: MINT }}>
              O&apos;YIN YAKUNI
            </div>
            {r.note ? <div style={{ display: "flex", marginTop: 12, fontFamily: "Inter", fontWeight: 500, fontSize: 20, color: "rgba(255,255,255,0.6)" }}>{cut(latinSafe(r.note), 26)}</div> : null}
          </div>
          <Side r={r} side="away" images={images} />
        </div>

        {/* Past: sayt */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: 70, flexShrink: 0, borderTop: "1px solid rgba(255,255,255,0.14)" }}>
          {siteLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={siteLogo} alt="" width={164} height={36} style={{ width: 164, height: 36 }} />
          ) : (
            <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 32, color: "#ffffff", letterSpacing: 2 }}>{siteConfig.name.toUpperCase()}</div>
          )}
          <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 28, color: GOLD }}>{host(siteConfig.url)}</div>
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
