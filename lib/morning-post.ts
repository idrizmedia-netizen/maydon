// Ertalabki Telegram posti (bugungi o'yinlar, ixtiyoriy - kechagi natijalar). Ikki joydan chaqiriladi:
//   1) /api/cron/telegram-oyinlar (Vercel cron, Toshkent 08:00);
//   2) avto-yangilash (lib/auto-sync.ts) - cron ishlamay qolsa, 08:00-13:00 orasida zaxira sifatida.
// Qulf bitta, shuning uchun kuniga faqat bir marta yuboriladi.

import { claimSend, markSent } from "./claim";
import { shiftDate, todayTashkent } from "./format";
import { kvDel } from "./kv";
import { postGamesToTelegram, syncGamesForDates, type TgGamesResult } from "./telegram-games";

const SYNC_LIMIT_MS = 30_000; // manbalar sekin bo'lsa kutmaymiz: bazadagi o'yinlar bilan yuboramiz
const BUDGET_MS = 45_000;

const list = (v: string | undefined, fallback: string) =>
  (v?.trim() ? v : fallback)
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);

export type MorningResult = {
  ok: boolean;
  date: string;
  sent: number;
  skipped?: string;
  done: { kind: string; sent: number; games: number; error?: string }[];
};

export async function sendMorningPost(force = false): Promise<MorningResult> {
  const started = Date.now();
  const date = todayTashkent(); // 08:00 dan keyin ishlaydi: taqvim kuni = o'yin kuni
  const out: MorningResult = { ok: true, date, sent: 0, done: [] };
  const auto = list(process.env.TELEGRAM_AUTO, "oyinlar");
  if (auto.includes("off")) return { ...out, skipped: "TELEGRAM_AUTO=off" };

  const key = `tg:auto:${date}`;
  if (!force && !(await claimSend(key))) return { ...out, skipped: "bugun allaqachon yuborilgan yoki yuborilmoqda" };

  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    syncGamesForDates([date, shiftDate(date, 1), shiftDate(date, -1)]).catch(() => {}),
    new Promise<void>((r) => (timer = setTimeout(r, SYNC_LIMIT_MS))),
  ]);
  clearTimeout(timer);

  const plan: { kind: "oyinlar" | "natijalar"; offset: number }[] = [];
  if (auto.includes("oyinlar")) plan.push({ kind: "oyinlar", offset: 0 });
  if (auto.includes("natijalar")) plan.push({ kind: "natijalar", offset: -1 });

  for (const step of plan) {
    if (Date.now() - started > BUDGET_MS) break;
    const res: TgGamesResult = await postGamesToTelegram([step.offset], step.kind, { sport: "futbol", sync: false });
    out.done.push({
      kind: step.kind,
      sent: res.sent,
      games: res.days.reduce((n, d) => n + d.games, 0),
      ...(res.ok ? {} : { error: res.detail ?? res.reason }),
    });
    out.sent += res.sent;
    if (!res.ok) {
      out.ok = false;
      break;
    }
  }

  // Biror rasm ketgan bo'lsa - kun yopiladi (takrorlanmasin). Hech narsa ketmagan bo'lsa - keyinroq qayta uriniladi.
  if (out.sent > 0) await markSent(key, 20 * 3600);
  else if (out.ok) await markSent(key, 30 * 60); // o'yin yo'q: 30 daqiqadan keyin yana tekshiramiz
  else await kvDel(key).catch(() => {});
  return out;
}
