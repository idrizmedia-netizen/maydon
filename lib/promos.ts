// "Hisobni top" o'yinidagi aksiyalar: admin belgilagan davrda va musobaqada ochkolar ko'paytiriladi (masalan, "Chempionlar Ligasi - x2")
// va aksiya bo'yicha alohida reyting yuritiladi (g'olibga sovg'a yozib qo'yiladi).
// Saqlash: bitta kalit "promo:list" (JSON ro'yxat).

import { kvGet, kvSadd, kvSet, kvSmembers } from "./kv";

export type Promo = {
  id: string;
  title: string;
  desc: string;
  prize: string; // masalan "1-o'rin: 100 000 so'm"
  rules?: string; // aksiya shartlari (matn): qatnashishdan oldin o'qiladi
  minScore?: number; // minimal bal (sovg'a uchun shart), admin reytingida belgilanadi
  maxScore?: number; // maksimal bal (bosh sovg'a chegarasi)
  file?: string; // shartlar fayliga havola (ixtiyoriy, masalan PDF)
  multiplier: number; // 1.5, 2, 3
  league: string; // "all" yoki liga kaliti (premier-league...)
  from: string; // YYYY-MM-DD (shu kun ham kiradi)
  to: string;
  createdAt: number;
};

const KEY = "promo:list";

export async function getPromos(): Promise<Promo[]> {
  const raw = await kvGet(KEY, { fresh: true }).catch(() => null);
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw) as Promo[];
    return Array.isArray(arr) ? arr.filter((p) => p && typeof p.id === "string") : [];
  } catch {
    return [];
  }
}

async function save(list: Promo[]): Promise<void> {
  await kvSet(KEY, JSON.stringify(list.slice(0, 50)));
}

export async function addPromo(p: Omit<Promo, "id" | "createdAt">): Promise<void> {
  const list = await getPromos();
  list.unshift({ ...p, id: Math.random().toString(36).slice(2, 10), createdAt: Date.now() });
  await save(list);
}

export async function updatePromo(id: string, p: Omit<Promo, "id" | "createdAt">): Promise<boolean> {
  const list = await getPromos();
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) return false;
  list[i] = { ...list[i], ...p };
  await save(list);
  return true;
}

export async function deletePromo(id: string): Promise<void> {
  await save((await getPromos()).filter((p) => p.id !== id));
}

export const covers = (p: Promo, date: string, league: string): boolean => date >= p.from && date <= p.to && (p.league === "all" || p.league === league);

// O'yin uchun amal qiladigan eng katta ko'paytirgich (aksiya bo'lmasa 1)
export function multiplierFor(promos: Promo[], date: string, league: string): number {
  return promos.reduce((m, p) => (covers(p, date, league) ? Math.max(m, p.multiplier) : m), 1);
}

export const isActive = (p: Promo, today: string): boolean => today >= p.from && today <= p.to;

// Aksiyaga qo'shilish: faqat qo'shilgan foydalanuvchilar aksiya reytingida ko'rinadi.
const joinKey = (id: string) => `promo:join:${id}`;
export const getJoined = async (id: string): Promise<string[]> => kvSmembers(joinKey(id)).catch(() => []);
export const joinPromo = (id: string, userId: string): Promise<void> => kvSadd(joinKey(id), [userId]);
