// Kunning eng kuchli va qiziqarli o'yinlarini tanlaydi (jamoalar reytingi bo'yicha, lib/team-rating.ts).
// Telegram'dagi "Bugungi o'yinlar" va kun natijalari shundan foydalanadi: hamma o'yin emas, faqat muhimlari.

import { getMatchDayGames, type Game } from "./games";
import { FOOTBALL_LEAGUES, type LeagueDef } from "./sports-api";
import { decidePost, matchImportance, rateTeam } from "./team-rating";

export type Picked = { game: Game; def: LeagueDef; importance: number };

const defOf = (label?: string): LeagueDef | undefined => FOOTBALL_LEAGUES.find((l) => l.label === label);

// Kunning muhim o'yinlari (har qanday holatda), ahamiyati kamayish tartibida.
export async function pickImportantGames(date: string): Promise<Picked[]> {
  const games = await getMatchDayGames(date).catch(() => []);
  const picked: Picked[] = [];
  for (const g of games) {
    const def = defOf(g.league);
    if (!def) continue;
    const [rh, ra] = await Promise.all([rateTeam(g.team1, def), rateTeam(g.team2, def)]);
    if (!decidePost(def, rh, ra, true).post) continue;
    picked.push({ game: g, def, importance: matchImportance(def, rh, ra) });
  }
  return picked.sort((a, b) => b.importance - a.importance);
}
