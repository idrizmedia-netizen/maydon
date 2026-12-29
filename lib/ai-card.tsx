import { ImageResponse } from "next/og";
import { Crest, loadSiteLogo, prefetchImages } from "./games-image";
import { kvGet } from "./kv";
import { OG_FONTS } from "./og-fonts";

export type CardRow = { team: string; value: string; crest?: string | null };
export type TableRow = { pos: number; team: string; crest?: string | null; p: number; w: number; d: number; l: number; gf: number; ga: number; pts: number };

// Mavzuga mos chizma (bepul, kod bilan chiziladi)
const ART = {
  gol: '<path d="M15 170V30h170v140" stroke-width="8"/><path d="M15 65h170M15 100h170M15 135h170M50 30v140M85 30v140M120 30v140M155 30v140" stroke-width="2"/><circle cx="125" cy="80" r="27" fill="#fff"/><path d="M45 160L95 105" stroke-width="7"/>',
  kubok: '<path d="M60 30h80v45c0 30-18 48-40 48s-40-18-40-48zM60 45H30c0 30 15 42 35 42M140 45h30c0 30-15 42-35 42M100 123v30M65 170h70l-8-17H73z" stroke-width="9"/>',
  transfer: '<path d="M30 70h125l-30-32M170 130H45l30 32" stroke-width="14"/>',
  jarohat: '<circle cx="100" cy="100" r="80" stroke-width="8"/><path d="M100 55v90M55 100h90" stroke-width="24"/>',
  tarix: '<circle cx="100" cy="100" r="80" stroke-width="9"/><path d="M100 50v52l35 22" stroke-width="10"/>',
  murabbiy: '<path d="M20 25h160v150H20zM20 100h160" stroke-width="6"/><circle cx="100" cy="100" r="25" stroke-width="5"/><path d="M45 50l24 24M69 50L45 74M125 135l24 24M149 135l-24 24M70 145q40-5 65-85l-18 8m18-8l3 20" stroke-width="7"/>',
  kartochka: '<path d="M40 50l65-18 30 110-65 18z" fill="#FFD400" stroke="none"/><path d="M105 45h65v115h-65z" fill="#E5383B" stroke="none"/>',
  stadion: '<ellipse cx="100" cy="135" rx="85" ry="38" stroke-width="7"/><ellipse cx="100" cy="135" rx="45" ry="17" stroke-width="4"/><path d="M35 105V35M165 105V35" stroke-width="7"/><path d="M15 20h42v22H15zM143 20h42v22h-42z" fill="#fff"/>',
};
export type Theme = keyof typeof ART;
export const THEMES = Object.keys(ART) as Theme[];

const art = (t: Theme) =>
  `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="400" height="400" fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round">${ART[t] ?? ART.stadion}</svg>`).toString("base64")}`;

type Card = { title: string; label: string; color: string; rows: CardRow[]; table?: TableRow[]; theme?: Theme; photo?: { url: string; credit: string } };
const COLS = [["O'", "p"], ["G'", "w"], ["D", "d"], ["M", "l"], ["UG", "gf"], ["O'G", "ga"]] as const;

// Havoladagi rasmni (jpg, png, webp) 900x900 JPEG'ga keltiradi
export async function loadPhoto(url: string): Promise<string> {
  // Yuklangan rasm bazadan o'qiladi
  if (url.startsWith("/api/img/")) {
    const stored = JSON.parse((await kvGet(`img:${url.slice(9)}`, { fresh: true })) || "null");
    if (!stored) throw new Error("rasm topilmadi");
    return `data:image/${stored.type};base64,${stored.data}`;
  }
  const res = await fetch(url, { headers: { "User-Agent": "MaydonNews/1.0 (https://maydonnews.uz)" }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error("rasm ochilmadi");
  const sharp = (await import("sharp")).default;
  const jpg = await sharp(Buffer.from(await res.arrayBuffer())).rotate().resize(900, 900, { fit: "cover", position: "top" }).jpeg().toBuffer();
  return `data:image/jpeg;base64,${jpg.toString("base64")}`;
}

// Surat + pastda sarlavha, muallif yozuvi bilan
async function photoCard(d: Card, photo: { url: string; credit: string }) {
  const src = await loadPhoto(photo.url);
  const logo = await loadSiteLogo();
  return new ImageResponse(
    (
      <div style={{ display: "flex", position: "relative", width: "100%", height: "100%", background: "#0B1026", color: "#fff", fontFamily: "Inter" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" width={900} height={900} style={{ width: 900, height: 900, objectFit: "cover", objectPosition: "top" }} />
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "flex-end", position: "absolute", left: 0, bottom: 0, width: 900, height: 520, padding: "0 40px 18px", backgroundImage: "linear-gradient(180deg, rgba(5,8,20,0) 0%, rgba(5,8,20,0.95) 70%)" }}>
          <div style={{ display: "flex" }}>
            <span style={{ padding: "8px 22px", borderRadius: 30, background: "#F5C518", color: "#111", fontSize: 24, fontWeight: 700 }}>{d.label}</span>
          </div>
          <div style={{ display: "flex", marginTop: 16, fontFamily: "Oswald", fontSize: 52, lineHeight: 1.2 }}>{d.title.slice(0, 80)}</div>
          <div style={{ display: "flex", marginTop: 16, fontSize: 17, color: "#C9D1E0" }}>{photo.credit}</div>
        </div>
        {logo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt="" width={287} height={40} style={{ position: "absolute", top: 28, right: 28 }} />
        )}
      </div>
    ),
    { width: 900, height: 900, fonts: OG_FONTS },
  ).arrayBuffer();
}

export async function renderAiCard(d: Card): Promise<ArrayBuffer> {
  if (d.photo) {
    const card = await photoCard(d, d.photo).catch(() => null);
    if (card) return card;
  }
  const table = d.table ?? [];
  const [siteLogo, images] = await Promise.all([loadSiteLogo(), prefetchImages([...d.rows, ...table].map((r) => r.crest ?? ""))]);
  const palettes = [["#0B1026", "#3A1C71", "#FFD166"], ["#04150F", "#0F5132", "#C6FF4A"], ["#17030A", "#7A0C2E", "#FFB454"], ["#031521", "#0B4F7A", "#4DF3FF"], ["#12051F", "#4A126B", "#FF6BD6"]];
  const [from, to, accent] = palettes[[...d.title].reduce((n, c) => n + c.charCodeAt(0), 0) % palettes.length];
  const height = table.length ? 820 : 675;
  const club = !table.length ? d.rows[0] : undefined;

  return new ImageResponse(
    (
      <div style={{ display: "flex", position: "relative", flexDirection: "column", width: "100%", height: "100%", padding: "40px 52px", backgroundImage: `linear-gradient(140deg, ${from} 0%, ${to} 100%)`, color: "#fff", fontFamily: "Inter" }}>
        {/* bezak: doiralar va mavzu chizmasi */}
        <div style={{ display: "flex", position: "absolute", right: -150, top: -170, width: 520, height: 520, borderRadius: 260, border: `60px solid ${accent}`, opacity: 0.12 }} />
        {!table.length && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={art(d.theme ?? "stadion")} alt="" width={400} height={400} style={{ position: "absolute", right: 40, bottom: 40, opacity: 0.9 }} />
        )}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ padding: "10px 26px", borderRadius: 40, background: accent, color: "#0B0B0B", fontSize: 26, fontWeight: 700 }}>{d.label}</span>
          {siteLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={siteLogo} alt="" width={344} height={48} style={{ width: 344, height: 48 }} />
          ) : (
            <span style={{ fontSize: 30 }}>MAYDON NEWS</span>
          )}
        </div>
        <div style={{ display: "flex", marginTop: table.length ? 26 : 60, maxWidth: table.length ? 1096 : 660, fontFamily: "Oswald", fontSize: table.length ? 46 : 66, lineHeight: 1.2 }}>{d.title.slice(0, table.length ? 55 : 80)}</div>
        {table.length > 0 ? (
          <div style={{ display: "flex", flexDirection: "column", marginTop: "auto" }}>
            <div style={{ display: "flex", padding: "0 22px", fontSize: 24, color: accent }}>
              <span style={{ width: 560 }}>Jamoa</span>
              {COLS.map(([h]) => (
                <span key={h} style={{ display: "flex", width: 68, justifyContent: "center" }}>{h}</span>
              ))}
              <span style={{ display: "flex", width: 90, justifyContent: "flex-end" }}>Ochko</span>
            </div>
            {table.map((r, i) => (
              <div key={r.team} style={{ display: "flex", alignItems: "center", height: 80, marginTop: 8, padding: "0 22px", borderRadius: 18, background: i === 0 ? "rgba(255,255,255,0.22)" : "rgba(0,0,0,0.32)", borderLeft: `8px solid ${i === 0 ? accent : "transparent"}`, fontSize: 30 }}>
                <span style={{ width: 52, color: accent }}>{r.pos}</span>
                <Crest src={r.crest} name={r.team} size={56} images={images} />
                <span style={{ width: 436, marginLeft: 16 }}>{r.team}</span>
                {COLS.map(([h, k]) => (
                  <span key={h} style={{ display: "flex", width: 68, justifyContent: "center" }}>{r[k]}</span>
                ))}
                <span style={{ display: "flex", width: 82, justifyContent: "flex-end", fontWeight: 700, color: accent }}>{r.pts}</span>
              </div>
            ))}
          </div>
        ) : (
          club && (
            <div style={{ display: "flex", alignItems: "center", marginTop: "auto", fontSize: 36 }}>
              <Crest src={club.crest} name={club.team} size={120} images={images} />
              <span style={{ marginLeft: 24 }}>{club.team}</span>
            </div>
          )
        )}
      </div>
    ),
    { width: 1200, height, fonts: OG_FONTS },
  ).arrayBuffer();
}
