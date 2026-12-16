// Logotiplarni avtomatik topib saqlaydi.
//
// Liga logotiplari: football-data ligalari uchun tayyor manzil bor. Superliga va Yevropa Ligasi (TheSportsDB ligalari) uchun
// logotip avval ESPN'dan (scoreboard javobidagi liga ma'lumoti), keyin TheSportsDB'dan (lookupleague) olinadi va bazaga
// saqlanadi (admin qo'lda qo'ygan logotip har doim ustun turadi).
//
// Jamoa logotiplari: kecha/bugun/ertangi o'yinlardagi logotipsiz jamoalar nomi bo'yicha TheSportsDB'dan qidiriladi va keshlanadi.

import { espnLeagueLogoSafe } from "./espn";
import { dateTashkent } from "./format";
import { getGames } from "./games";
import { getLeagueLogos, getTsdbLeagueMeta, saveLeagueEmblem } from "./league-store";
import { FOOTBALL_LEAGUES, type LeagueDef } from "./sports-api";
import { getTeamLogos } from "./team-logo";

const TSDB = `https://www.thesportsdb.com/api/v1/json/${process.env.THESPORTSDB_KEY || "123"}`;

async function tsdbJson<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${TSDB}${path}`, { signal: AbortSignal.timeout(8000), cache: "no-store" });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

const https = (u?: string | null) => (u && /^https:\/\/\S+$/.test(u) && u.length <= 500 ? u : null);

async function tsdbLeagueBadge(def: LeagueDef): Promise<string | null> {
  let id: string | undefined = def.theSportsDbId ?? (await getTsdbLeagueMeta(def.key))?.id;
  if (!id && def.theSportsDbMatch) {
    const all = await tsdbJson<{ leagues?: { idLeague: string; strLeague: string; strSport?: string }[] | null }>("/all_leagues.php");
    const found = (all?.leagues ?? []).filter((l) => l.strSport === "Soccer" && def.theSportsDbMatch!.test(l.strLeague));
    // Bir nechta mos kelsa (Super Liga, Pro Liga, Kubok), asosiy chempionat bo'lgan "Super League" afzal.
    id = (found.find((l) => /super league|premier/i.test(l.strLeague)) ?? found[0])?.idLeague;
  }
  if (!id) return null;
  const j = await tsdbJson<{ leagues?: { strBadge?: string | null; strLogo?: string | null }[] | null }>(`/lookupleague.php?id=${id}`);
  const l = j?.leagues?.[0];
  return https(l?.strBadge) ?? https(l?.strLogo);
}

export type LogoReport = {
  savedLeagues: string[]; // endi topilgan ligalar
  missingLeagues: string[]; // hali ham topilmagan ligalar
  teamsFound: number;
  teamsMissing: string[];
};

// Logotipi yo'q ligalar uchun logotip qidirib, saqlaydi.
export async function ensureLeagueLogos(): Promise<Pick<LogoReport, "savedLeagues" | "missingLeagues">> {
  const have = await getLeagueLogos();
  const savedLeagues: string[] = [];
  const missingLeagues: string[] = [];
  for (const def of FOOTBALL_LEAGUES) {
    if (have[def.key]) continue;
    let url: string | null = null;
    if (def.espnSlug) url = await espnLeagueLogoSafe(def.espnSlug);
    if (!url) url = await tsdbLeagueBadge(def);
    if (url) {
      await saveLeagueEmblem(def.key, url).catch(() => {});
      savedLeagues.push(def.label);
    } else {
      missingLeagues.push(def.label);
    }
  }
  return { savedLeagues, missingLeagues };
}

// Kecha, bugun va ertangi o'yinlardagi logotipsiz futbol jamoalarining logotiplarini qidirib, keshlaydi.
export async function warmTeamLogos(): Promise<Pick<LogoReport, "teamsFound" | "teamsMissing">> {
  const lists = await Promise.all([-1, 0, 1].map((o) => getGames(dateTashkent(o))));
  const names = new Set<string>();
  for (const g of lists.flat()) {
    if (g.category !== "futbol") continue;
    if (!g.logo1) names.add(g.team1);
    if (!g.logo2) names.add(g.team2);
  }
  const logos = await getTeamLogos([...names]);
  const teamsMissing = [...names].filter((n) => !logos[n]);
  return { teamsFound: names.size - teamsMissing.length, teamsMissing };
}
