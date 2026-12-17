// Avtomatik funksiyalarni yoqish/o'chirish (admin paneldagi tugmalar va Vercel o'zgaruvchilari).
// Standart holat: hammasi yoqilgan. Vercel'da AUTO_...=off qo'yilsa, admin paneldan yoqib bo'lmaydi (majburiy o'chirish).

import { kvGet, kvSet } from "./kv";

export type AutoFlag = "articles" | "results" | "lineups";

const ENV: Record<AutoFlag, string> = {
  articles: "AUTO_ARTICLES",
  results: "AUTO_RESULTS_TELEGRAM",
  lineups: "AUTO_LINEUPS_TELEGRAM",
};
const KEY: Record<AutoFlag, string> = { articles: "cfg:autoarticles", results: "cfg:autoresults", lineups: "cfg:autolineups" };

export async function isOn(flag: AutoFlag): Promise<boolean> {
  if (process.env[ENV[flag]]?.toLowerCase() === "off") return false;
  const v = await kvGet(KEY[flag], { fresh: true }).catch(() => null);
  return v !== "off";
}

export async function setFlag(flag: AutoFlag, on: boolean): Promise<void> {
  await kvSet(KEY[flag], on ? "on" : "off");
}

export const envForced = (flag: AutoFlag): boolean => process.env[ENV[flag]]?.toLowerCase() === "off";
