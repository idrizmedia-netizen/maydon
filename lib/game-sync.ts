// API'dan olingan o'yinlarni shu kungi ro'yxatga qo'shadi/yangilaydi. Admin tugmalari ham, avtomatik
// yangilash ham shuni ishlatadi.
// Nomlari mos keladigan o'yin allaqachon bo'lsa - faqat o'zgargan bo'lsa yangilaydi (hisob, holat,
// vaqt, logotip), bo'lmasa yangisini qo'shadi. O'zgarish bo'lmasa bazaga hech narsa yozilmaydi.

import { addGame, getGames, updateGame, type Game } from "./games";
import type { FetchedGame } from "./sports-api";

function same(a: Game, b: Partial<Game>): boolean {
  return (
    a.score1 === (b.score1 ?? null) &&
    a.score2 === (b.score2 ?? null) &&
    a.status === b.status &&
    a.time === (b.time ?? "") &&
    (a.league ?? "") === (b.league ?? "") &&
    (b.round ? a.round === b.round : true) &&
    (b.logo1 ? a.logo1 === b.logo1 : true) &&
    (b.logo2 ? a.logo2 === b.logo2 : true)
  );
}

export async function upsertGames(category: string, fetched: FetchedGame[], date: string): Promise<number> {
  if (fetched.length === 0) return 0;
  const existing = await getGames(date);
  for (const g of fetched) {
    // API'ga xos qo'shimcha maydonlar (extId, utcDate...) o'yin yozuviga kirmaydi.
    const { extId, utcDate, matchday, stage, logo1, logo2, ...game } = g;
    void extId; void utcDate; void stage;
    const data = { ...game, ...(logo1 ? { logo1 } : {}), ...(logo2 ? { logo2 } : {}), ...(matchday ? { round: matchday } : {}), category };

    const match = existing.find(
      (e) =>
        e.category === category &&
        e.team1.toLowerCase() === g.team1.toLowerCase() &&
        e.team2.toLowerCase() === g.team2.toLowerCase()
    );
    if (!match) {
      await addGame(data, date);
    } else if (!same(match, data)) {
      await updateGame(match.id, data, date);
    }
  }
  return fetched.length;
}
