// Telegram'ga maqola yuborish kunlik chegarasi: kanal to'lib ketmasin va Telegram limitiga yetib qolmaylik.
// Har tur (natija maqolasi, oldindan tahlil, tur maqolasi) uchun kuniga alohida son; eng muhim o'yinlar birinchi bo'lib oladi.

import { dateTashkent } from "./format";
import { kvIncrEx } from "./kv";

export type QuotaKind = "natija" | "tahlil" | "tur";
const DEFAULT_CAP: Record<QuotaKind, number> = { natija: 6, tahlil: 3, tur: 2 };
const ENV: Record<QuotaKind, string> = { natija: "AUTO_TG_RESULT_MAX_DAY", tahlil: "AUTO_TG_PREVIEW_MAX_DAY", tur: "AUTO_TG_ROUND_MAX_DAY" };

// Yuborish uchun joy bormi? Bor bo'lsa, bitta joyni band qiladi.
export async function takeTelegramSlot(kind: QuotaKind): Promise<boolean> {
  const cap = Number(process.env[ENV[kind]]) || DEFAULT_CAP[kind];
  const n = await kvIncrEx(`tg:art:${kind}:${dateTashkent(0)}`, 36 * 3600).catch(() => cap + 1);
  return n <= cap;
}

// Maqola Telegram'ga umuman yuborilsinmi (o'chirish: AUTO_ARTICLES_TELEGRAM=off)
export const articleTelegramEnabled = (): boolean => (process.env.AUTO_ARTICLES_TELEGRAM ?? "on").toLowerCase() !== "off";

// Natija maqolasi uchun eng kam ahamiyat balli (lib/team-rating.ts -> matchImportance): shundan past o'yinlar Telegram'ga maqola bo'lib bormaydi
export const minImportance = (): number => Number(process.env.AUTO_TG_MIN_IMPORTANCE) || 95;
