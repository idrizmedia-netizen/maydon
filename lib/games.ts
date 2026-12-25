// "Bugungi o'yinlar" - admin qo'lda kiritadigan yoki API'dan yuklanadigan o'yinlar. Har kun uchun alohida.
// Saqlash: kun uchun hash (`games:h:<sana>`: o'yin id -> JSON). Eski format (`games:<sana>`,
// butun ro'yxat bitta JSON) birinchi o'qishda avtomatik ko'chiriladi.

import { unstable_cache } from "next/cache";
import { kvDel, kvGet, kvHdel, kvHget, kvHgetall, kvHset, kvHsetMany } from "./kv";
import { dateTashkent, todayTashkent } from "./format";

export type GameStatus = "rejalashtirilgan" | "jonli" | "tugadi";

export type Game = {
  id: string;
  category: string; // lib/config.ts'dagi categories.slug
  team1: string;
  team2: string;
  score1: number | null;
  score2: number | null;
  time: string; // masalan "18:00", bo'sh bo'lishi mumkin
  status: GameStatus;
  league?: string; // masalan "Premier Liga", "Chempionlar Ligasi" - avtomatik yuklashda to'ldiriladi
  logo1?: string | null; // jamoa logotipi (football-data.org'dan, aniq)
  logo2?: string | null;
  round?: number | null; // chempionat turi (football-data'dan), masalan 16
};

const gamesKey = (date: string) => `games:h:${date}`;
const legacyGamesKey = (date: string) => `games:${date}`;

// Bir serverda bir sana uchun eski formatni faqat bir marta tekshiramiz.
const checkedDates = new Set<string>();

export async function migrateGamesFor(date: string): Promise<boolean> {
  if (checkedDates.has(date)) return false;
  const raw = await kvGet(legacyGamesKey(date), { fresh: true }).catch(() => null);
  if (!raw) {
    checkedDates.add(date);
    return false;
  }
  try {
    const arr = JSON.parse(raw) as Game[];
    if (Array.isArray(arr)) {
      const entries: Record<string, string> = {};
      for (const g of arr) entries[g.id] = JSON.stringify(g);
      await kvHsetMany(gamesKey(date), entries);
    }
  } catch {
    /* buzilgan eski yozuv */
  }
  await kvDel(legacyGamesKey(date));
  checkedDates.add(date);
  return true;
}

function sortGames(a: Game, b: Game) {
  const ta = a.time || "99:99";
  const tb = b.time || "99:99";
  if (ta !== tb) return ta < tb ? -1 : 1;
  return a.team1.localeCompare(b.team1);
}

function parseAll(h: Record<string, string>): Game[] {
  const out: Game[] = [];
  for (const v of Object.values(h)) {
    try {
      out.push(JSON.parse(v) as Game);
    } catch {
      /* buzilgan yozuv */
    }
  }
  return out;
}

export async function getGames(date: string = todayTashkent()): Promise<Game[]> {
  let h = await kvHgetall(gamesKey(date)).catch(() => ({} as Record<string, string>));
  if (Object.keys(h).length === 0 && (await migrateGamesFor(date).catch(() => false))) {
    h = await kvHgetall(gamesKey(date)).catch(() => ({} as Record<string, string>));
  }
  // Sayt faqat futbolga ixtisoslashgan: bazada qolib ketgan eski tennis/MMA/boks o'yinlari hech qayerda ko'rsatilmaydi.
  return parseAll(h).filter((g) => g.category === "futbol").sort(sortGames);
}

// Faqat sahifada KO'RSATISH uchun (30 soniya kesh). Yozish/yangilash kodi getGames'ni ishlatadi.
const cachedGames = unstable_cache(async (date: string) => getGames(date), ["games-view"], { tags: ["kv"], revalidate: 30 });
export const getGamesForView = (date: string = todayTashkent()) => cachedGames(date);

// Bazada qolgan eski (futbol bo'lmagan) o'yinlarni o'chiradi: -14 dan +14 kungacha. Avto-yangilash kuniga bir marta chaqiradi.
export async function purgeNonFootballGames(): Promise<number> {
  let removed = 0;
  for (let o = -14; o <= 14; o++) {
    const key = gamesKey(dateTashkent(o));
    const h = await kvHgetall(key).catch(() => ({} as Record<string, string>));
    for (const [id, raw] of Object.entries(h)) {
      try {
        if ((JSON.parse(raw) as Game).category !== "futbol") {
          await kvHdel(key, id);
          removed++;
        }
      } catch {
        /* buzilgan yozuv */
      }
    }
  }
  return removed;
}

export async function addGame(input: Omit<Game, "id">, date: string = todayTashkent()): Promise<Game> {
  await migrateGamesFor(date).catch(() => {});
  const game: Game = { ...input, id: crypto.randomUUID().replace(/-/g, "").slice(0, 8) };
  await kvHset(gamesKey(date), game.id, JSON.stringify(game));
  return game;
}

export async function updateGame(
  id: string,
  patch: Partial<Omit<Game, "id">>,
  date: string = todayTashkent()
): Promise<void> {
  await migrateGamesFor(date).catch(() => {});
  const raw = await kvHget(gamesKey(date), id);
  if (!raw) return;
  const current = JSON.parse(raw) as Game;
  await kvHset(gamesKey(date), id, JSON.stringify({ ...current, ...patch, id }));
}

export async function deleteGame(id: string, date: string = todayTashkent()): Promise<void> {
  await migrateGamesFor(date).catch(() => {});
  await kvHdel(gamesKey(date), id);
}
