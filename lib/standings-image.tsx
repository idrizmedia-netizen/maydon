// Liga jadvali rasmi (Telegram uchun): chapda turnir jadvali, o'ngda oxirgi tur natijalari,
// eng yaxshi to'purarlar va eng yaxshi assistentlar. Ma'lumotlar bazadan olinadi; eskirgan bo'lsa, manbadan yangilanadi.
// Rasm chizish uslubi lib/games-image.tsx bilan bir xil (shriftlar, logotiplar, pastki sayt/kanal qismi).

import { ImageResponse } from "next/og";
import type { ReactNode } from "react";
import { siteConfig } from "./config";
import { dateTashkent, formatDate } from "./format";
import { fetchLeagueScorers, fetchLeagueStandings, fetchRecentMatchesAllLeagues } from "./football-data";
import { Crest, FOOT_H, GOLD, GREEN, MINT, WIDTH, cut, host, loadSiteLogo, prefetchImages, type ImagesMap } from "./games-image";
import {
  getLeagueLogos,
  getScorers,
  getStandings,
  getStoredMatches,
  getTsdbLeagueMeta,
  saveStandings,
  upsertMatches,
  type LeagueMatch,
  type Scorer,
  type StandingRow,
} from "./league-store";
import { OG_FONTS } from "./og-fonts";
import { FOOTBALL_LEAGUES, type LeagueDef } from "./sports-api";
import { latinSafe, shortTeamName } from "./team-name";
import { fetchTheSportsDbTable } from "./thesportsdb";

const HOUR = 3_600_000;
const PAD_X = 40;
const GAP = 24;
const COL_L = 500;
const COL_R = WIDTH - PAD_X * 2 - COL_L - GAP; // 476
const CARD_HEAD = 50;
const T_ROW = 54;
const R_ROW = 52;
const S_ROW = 58;
const CARD_PAD = 6;
const HEAD_H = 330;
const MAX_RESULTS = 10;

export type LeagueImageData = {
  def: LeagueDef;
  rows: StandingRow[];
  played: number; // eng ko'p o'ynagan jamoaning o'yinlari = tugagan turlar soni
  roundNo: number | null; // natijalar paneli uchun tur raqami
  results: LeagueMatch[];
  scorers: Scorer[];
  assisters: Scorer[];
  leagueLogo: string | null;
  images: ImagesMap;
};

export type LeagueImageResult = { ok: true; data: LeagueImageData } | { ok: false; reason: string };

/* ---------- Ma'lumotlarni yig'ish ---------- */

async function loadStandings(def: LeagueDef): Promise<StandingRow[]> {
  let st = await getStandings(def.key);
  const stale = !st || Date.now() - st.updatedAt > 3 * HOUR;
  if (stale) {
    if (def.footballDataCode) {
      const r = await fetchLeagueStandings(def);
      if (r.ok) {
        await saveStandings(def.key, r.tables, r.emblem).catch(() => {});
        st = await getStandings(def.key);
      }
    } else {
      const meta = await getTsdbLeagueMeta(def.key);
      if (meta) {
        const r = await fetchTheSportsDbTable(meta.id, meta.season);
        if (r.ok) {
          await saveStandings(def.key, [{ title: null, rows: r.rows }]).catch(() => {});
          st = await getStandings(def.key);
        }
      }
    }
  }
  // Guruhli turnirlarda (Chempionlar Ligasi) birinchi jadval olinadi; rasm uchun oddiy liga mos.
  return st?.tables[0]?.rows ?? [];
}

async function loadResults(def: LeagueDef): Promise<{ roundNo: number | null; results: LeagueMatch[] }> {
  if (!def.footballDataCode) return { roundNo: null, results: [] };
  let stored = await getStoredMatches(def.key);
  if (!stored || Date.now() - stored.updatedAt > 3 * HOUR) {
    const recent = await fetchRecentMatchesAllLeagues(dateTashkent(-21), dateTashkent(0));
    if (recent.ok) {
      for (const [key, matches] of Object.entries(recent.byLeague)) await upsertMatches(key, matches).catch(() => {});
      stored = await getStoredMatches(def.key);
    }
  }
  const finished = (stored?.matches ?? []).filter((m) => m.status === "tugadi" && m.score1 !== null && m.score2 !== null);
  if (finished.length === 0) return { roundNo: null, results: [] };
  // Eng so'nggi turni topamiz (turi yo'q bo'lsa - oxirgi o'ynalgan sana).
  const withRound = finished.filter((m) => m.matchday !== null);
  if (withRound.length > 0) {
    const maxRound = Math.max(...withRound.map((m) => m.matchday!));
    const list = withRound.filter((m) => m.matchday === maxRound).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    return { roundNo: maxRound, results: list.slice(0, MAX_RESULTS) };
  }
  const last = finished.map((m) => m.date).sort().pop()!;
  return { roundNo: null, results: finished.filter((m) => m.date === last).slice(0, MAX_RESULTS) };
}

async function loadScorers(def: LeagueDef): Promise<Scorer[]> {
  if (!def.footballDataCode) return [];
  // Assistentlar ham to'purarlar ro'yxatidan olinadi, shuning uchun uzunroq ro'yxat so'raymiz.
  const fresh = await fetchLeagueScorers(def, 60);
  if (fresh.ok) return fresh.rows;
  return (await getScorers(def.key))?.rows ?? [];
}

export async function prepareLeagueImage(def: LeagueDef): Promise<LeagueImageResult> {
  const [rows, res, scorerRows, logos] = await Promise.all([
    loadStandings(def),
    loadResults(def),
    loadScorers(def),
    getLeagueLogos().catch(() => ({} as Record<string, string>)),
  ]);
  if (rows.length === 0) return { ok: false, reason: "Jadval ma'lumoti topilmadi (manba hozircha javob bermayapti)" };

  const scorers = [...scorerRows].filter((s) => s.goals > 0).sort((a, b) => b.goals - a.goals).slice(0, 3);
  const assisters = [...scorerRows]
    .filter((s) => (s.assists ?? 0) > 0)
    .sort((a, b) => (b.assists ?? 0) - (a.assists ?? 0) || b.goals - a.goals)
    .slice(0, 3);

  const leagueLogo = logos[def.key] ?? null;
  const urls = [
    leagueLogo ?? "",
    ...rows.map((r) => r.crest ?? ""),
    ...res.results.flatMap((m) => [m.crest1 ?? "", m.crest2 ?? ""]),
    ...scorers.map((s) => s.crest ?? ""),
    ...assisters.map((s) => s.crest ?? ""),
  ];
  return {
    ok: true,
    data: {
      def,
      rows,
      played: Math.max(0, ...rows.map((r) => r.played)),
      roundNo: res.roundNo,
      results: res.results,
      scorers,
      assisters,
      leagueLogo,
      images: await prefetchImages(urls),
    },
  };
}

export const tableLeagues = () => FOOTBALL_LEAGUES.filter((l) => l.key !== "champions-league");

/* ---------- Chizish ---------- */

const fit = (text: string, sizes: [number, number][], min: number) => {
  const n = text.length;
  for (const [maxLen, size] of sizes) if (n <= maxLen) return size;
  return min;
};

function Card({ title, width, children }: { title: string; width: number | string; children: ReactNode }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        flexShrink: 0,
        width,
        borderRadius: 26,
        background: "rgba(255,255,255,0.07)",
        border: "1px solid rgba(255,255,255,0.1)",
        padding: `0 0 ${CARD_PAD}px 0`,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          height: CARD_HEAD,
          padding: "0 22px",
          fontFamily: "Oswald",
          fontWeight: 700,
          fontSize: 22,
          letterSpacing: 2,
          color: MINT,
          textTransform: "uppercase",
          borderBottom: "1px solid rgba(255,255,255,0.1)",
        }}
      >
        {title}
      </div>
      {children}
    </div>
  );
}

function StandingRowView({ r, total, first, images }: { r: StandingRow; total: number; first: boolean; images: ImagesMap }) {
  const top = r.pos <= 4;
  const bottom = total >= 16 && r.pos > total - 3;
  const name = latinSafe(shortTeamName(r.team));
  const size = fit(name, [[12, 24], [15, 21]], 18);
  return (
    <div style={{ display: "flex", alignItems: "center", height: T_ROW, flexShrink: 0, padding: "0 16px", borderTop: first ? "0" : "1px solid rgba(255,255,255,0.08)" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: 38,
          height: 36,
          borderRadius: 10,
          background: top ? GREEN : bottom ? "#C93B3B" : "transparent",
          fontFamily: "Oswald",
          fontWeight: 700,
          fontSize: 23,
          color: top || bottom ? "#ffffff" : "rgba(255,255,255,0.6)",
        }}
      >
        {r.pos}
      </div>
      <div style={{ display: "flex", margin: "0 12px 0 14px" }}>
        <Crest src={r.crest} name={r.team} size={38} images={images} />
      </div>
      <div style={{ display: "flex", flex: 1, fontFamily: "Inter", fontWeight: 700, fontSize: size, color: "#ffffff", whiteSpace: "nowrap" }}>{cut(name, 20)}</div>
      <div style={{ display: "flex", width: 46, justifyContent: "center", fontFamily: "Inter", fontWeight: 500, fontSize: 21, color: "rgba(255,255,255,0.7)" }}>{r.played}</div>
      <div style={{ display: "flex", width: 58, justifyContent: "center", fontFamily: "Inter", fontWeight: 500, fontSize: 21, color: "rgba(255,255,255,0.7)" }}>
        {r.gd > 0 ? `+${r.gd}` : `${r.gd}`}
      </div>
      <div style={{ display: "flex", width: 60, justifyContent: "center", fontFamily: "Oswald", fontWeight: 700, fontSize: 30, color: GOLD }}>{r.points}</div>
    </div>
  );
}

function ResultRow({ m, first, images }: { m: LeagueMatch; first: boolean; images: ImagesMap }) {
  const a = latinSafe(shortTeamName(m.team1));
  const b = latinSafe(shortTeamName(m.team2));
  const sa = fit(a, [[10, 20], [13, 18]], 16);
  const sb = fit(b, [[10, 20], [13, 18]], 16);
  const w1 = m.score1! > m.score2!;
  const w2 = m.score2! > m.score1!;
  return (
    <div style={{ display: "flex", alignItems: "center", height: R_ROW, flexShrink: 0, padding: "0 14px", borderTop: first ? "0" : "1px solid rgba(255,255,255,0.08)" }}>
      <div style={{ display: "flex", flex: 1, justifyContent: "flex-end", fontFamily: "Inter", fontWeight: 700, fontSize: sa, whiteSpace: "nowrap", color: w2 ? "rgba(255,255,255,0.6)" : "#ffffff" }}>{cut(a, 18)}</div>
      <div style={{ display: "flex", margin: "0 8px 0 10px" }}>
        <Crest src={m.crest1} name={m.team1} size={32} images={images} />
      </div>
      <div style={{ display: "flex", justifyContent: "center", width: 76, padding: "3px 0", borderRadius: 10, background: "rgba(0,0,0,0.38)", fontFamily: "Oswald", fontWeight: 700, fontSize: 27, color: GOLD }}>
        {`${m.score1} : ${m.score2}`}
      </div>
      <div style={{ display: "flex", margin: "0 10px 0 8px" }}>
        <Crest src={m.crest2} name={m.team2} size={32} images={images} />
      </div>
      <div style={{ display: "flex", flex: 1, justifyContent: "flex-start", fontFamily: "Inter", fontWeight: 700, fontSize: sb, whiteSpace: "nowrap", color: w1 ? "rgba(255,255,255,0.6)" : "#ffffff" }}>{cut(b, 18)}</div>
    </div>
  );
}

function PlayerRow({ s, rank, value, first, images }: { s: Scorer; rank: number; value: number; first: boolean; images: ImagesMap }) {
  const name = latinSafe(s.player);
  const size = fit(name, [[18, 22]], 19);
  return (
    <div style={{ display: "flex", alignItems: "center", height: S_ROW, flexShrink: 0, padding: "0 18px", borderTop: first ? "0" : "1px solid rgba(255,255,255,0.08)" }}>
      <div style={{ display: "flex", width: 30, fontFamily: "Oswald", fontWeight: 700, fontSize: 24, color: "rgba(255,255,255,0.55)" }}>{rank}</div>
      <div style={{ display: "flex", marginRight: 12 }}>
        <Crest src={s.crest} name={s.team} size={38} images={images} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
        <div style={{ display: "flex", fontFamily: "Inter", fontWeight: 700, fontSize: size, color: "#ffffff", whiteSpace: "nowrap" }}>{cut(name, 22)}</div>
        <div style={{ display: "flex", fontFamily: "Inter", fontWeight: 500, fontSize: 16, color: "rgba(255,255,255,0.55)", whiteSpace: "nowrap" }}>{cut(latinSafe(shortTeamName(s.team)), 24)}</div>
      </div>
      <div style={{ display: "flex", width: 56, justifyContent: "flex-end", fontFamily: "Oswald", fontWeight: 700, fontSize: 36, color: GOLD }}>{value}</div>
    </div>
  );
}

const cardH = (rows: number, rowH: number) => CARD_HEAD + rows * rowH + CARD_PAD + 2;

function heightOf(d: LeagueImageData): number {
  const leftCol = CARD_HEAD + 38 + d.rows.length * T_ROW + CARD_PAD + 2; // 38 - ustun sarlavhalari qatori
  const right: number[] = [];
  if (d.results.length) right.push(cardH(d.results.length, R_ROW));
  if (d.scorers.length) right.push(cardH(d.scorers.length, S_ROW));
  if (d.assisters.length) right.push(cardH(d.assisters.length, S_ROW));
  const rightCol = right.reduce((a, b) => a + b, 0) + Math.max(0, right.length - 1) * GAP;
  return HEAD_H + Math.max(leftCol, rightCol) + 36 + FOOT_H;
}

async function draw(d: LeagueImageData, channelLink: string, withImages: boolean): Promise<ImageResponse> {
  const images = withImages ? d.images : {};
  const siteLogo = await loadSiteLogo();
  const hasRight = d.results.length > 0 || d.scorers.length > 0 || d.assisters.length > 0;
  const leftWidth = hasRight ? COL_L : WIDTH - PAD_X * 2;
  const emblem = d.leagueLogo ? images[d.leagueLogo] : undefined;
  const subtitle = d.played > 0 ? `${d.played}-turdan so'ng jadvaldagi holat` : "Turnir jadvali";

  return new ImageResponse(
    (
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          padding: `48px ${PAD_X}px 0 ${PAD_X}px`,
          overflow: "hidden",
          fontFamily: "Inter",
          background: "linear-gradient(165deg, #0a1424 0%, #0d2a2c 55%, #0e3a2b 100%)",
        }}
      >
        <div style={{ position: "absolute", top: -300, right: -260, width: 760, height: 760, borderRadius: 380, border: "3px solid rgba(255,255,255,0.05)", display: "flex" }} />
        <div style={{ position: "absolute", top: -90, right: -50, width: 330, height: 330, borderRadius: 165, border: "3px solid rgba(255,255,255,0.05)", display: "flex" }} />
        <div style={{ position: "absolute", bottom: -330, left: -260, width: 700, height: 700, borderRadius: 350, border: "3px solid rgba(255,255,255,0.04)", display: "flex" }} />

        {/* Sarlavha */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: 64, flexShrink: 0 }}>
          {siteLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={siteLogo} alt="" width={256} height={56} style={{ width: 256, height: 56 }} />
          ) : (
            <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 46, color: "#ffffff", letterSpacing: 2 }}>{siteConfig.name.toUpperCase()}</div>
          )}
          <div style={{ display: "flex", padding: "10px 24px", borderRadius: 999, background: "rgba(255,255,255,0.1)", border: "1px solid rgba(255,255,255,0.14)", fontFamily: "Inter", fontWeight: 700, fontSize: 26, color: "rgba(255,255,255,0.92)" }}>
            {formatDate(dateTashkent(0))}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", flexShrink: 0, marginTop: 34, height: 92 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              width: 92,
              height: 92,
              borderRadius: 24,
              background: emblem ? "#ffffff" : d.def.color,
            }}
          >
            {emblem ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={emblem} alt="" width={68} height={68} style={{ width: 68, height: 68, objectFit: "contain" }} />
            ) : (
              <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 34, color: "#ffffff" }}>{d.def.short}</div>
            )}
          </div>
          <div style={{ display: "flex", marginLeft: 24, fontFamily: "Oswald", fontWeight: 700, fontSize: d.def.label.length > 22 ? 58 : 70, lineHeight: 1, letterSpacing: 1.5, color: "#ffffff", textTransform: "uppercase" }}>
            {latinSafe(d.def.label)}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", flexShrink: 0, marginTop: 18, height: 36 }}>
          <div style={{ display: "flex", width: 90, height: 6, borderRadius: 3, background: `linear-gradient(90deg, ${GREEN}, #f5c518)` }} />
          <div style={{ display: "flex", marginLeft: 18, fontFamily: "Inter", fontWeight: 500, fontSize: 27, color: "rgba(255,255,255,0.68)" }}>{subtitle}</div>
        </div>
        <div style={{ display: "flex", height: 36, flexShrink: 0 }} />

        {/* Tana: chapda jadval, o'ngda natijalar va yulduzlar */}
        <div style={{ display: "flex", flex: 1, alignItems: "flex-start" }}>
          <Card title="Turnir jadvali" width={leftWidth}>
            <div style={{ display: "flex", alignItems: "center", height: 38, padding: "0 16px", fontFamily: "Inter", fontWeight: 500, fontSize: 16, letterSpacing: 1.5, color: "rgba(255,255,255,0.5)" }}>
              <div style={{ display: "flex", width: 38, justifyContent: "center" }}>#</div>
              <div style={{ display: "flex", flex: 1, marginLeft: 64 }}>JAMOA</div>
              <div style={{ display: "flex", width: 46, justifyContent: "center" }}>O&apos;</div>
              <div style={{ display: "flex", width: 58, justifyContent: "center" }}>+/-</div>
              <div style={{ display: "flex", width: 60, justifyContent: "center" }}>OCHKO</div>
            </div>
            {d.rows.map((r, i) => (
              <StandingRowView key={r.pos} r={r} total={d.rows.length} first={i === 0} images={images} />
            ))}
          </Card>

          {hasRight ? (
            <div style={{ display: "flex", flexDirection: "column", width: COL_R, marginLeft: GAP }}>
              {d.results.length > 0 ? (
                <Card title={d.roundNo ? `${d.roundNo}-tur natijalari` : "Oxirgi natijalar"} width={COL_R}>
                  {d.results.map((m, i) => (
                    <ResultRow key={m.id} m={m} first={i === 0} images={images} />
                  ))}
                </Card>
              ) : null}
              {d.scorers.length > 0 ? (
                <div style={{ display: "flex", marginTop: d.results.length ? GAP : 0 }}>
                  <Card title="Eng yaxshi to'purarlar" width={COL_R}>
                    {d.scorers.map((s, i) => (
                      <PlayerRow key={s.player} s={s} rank={i + 1} value={s.goals} first={i === 0} images={images} />
                    ))}
                  </Card>
                </div>
              ) : null}
              {d.assisters.length > 0 ? (
                <div style={{ display: "flex", marginTop: GAP }}>
                  <Card title="Eng yaxshi assistentlar" width={COL_R}>
                    {d.assisters.map((s, i) => (
                      <PlayerRow key={s.player} s={s} rank={i + 1} value={s.assists ?? 0} first={i === 0} images={images} />
                    ))}
                  </Card>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Pastki qism */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexShrink: 0,
            height: 112,
            marginTop: 36,
            marginBottom: 44,
            padding: "0 32px",
            borderRadius: 24,
            background: "rgba(255,255,255,0.08)",
            border: "1px solid rgba(255,255,255,0.12)",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontFamily: "Inter", fontWeight: 500, fontSize: 19, letterSpacing: 2.5, color: "rgba(255,255,255,0.55)" }}>SAYT</div>
            <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 40, color: "#ffffff" }}>{host(siteConfig.url)}</div>
          </div>
          {channelLink ? (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
              <div style={{ display: "flex", fontFamily: "Inter", fontWeight: 500, fontSize: 19, letterSpacing: 2.5, color: "rgba(255,255,255,0.55)" }}>TELEGRAM KANAL</div>
              <div style={{ display: "flex", fontFamily: "Oswald", fontWeight: 700, fontSize: 40, color: GOLD }}>{host(channelLink)}</div>
            </div>
          ) : null}
        </div>
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 10, display: "flex", background: `linear-gradient(90deg, ${GREEN}, #f5c518)` }} />
      </div>
    ),
    { width: WIDTH, height: heightOf(d), fonts: OG_FONTS }
  );
}

// PNG baytlarini qaytaradi. Logotiplar bilan chizish xato bersa, logotipsiz qayta uriniladi.
export async function renderTablePng(d: LeagueImageData, channelLink: string): Promise<ArrayBuffer> {
  try {
    return await (await draw(d, channelLink, true)).arrayBuffer();
  } catch {
    return await (await draw(d, channelLink, false)).arrayBuffer();
  }
}
