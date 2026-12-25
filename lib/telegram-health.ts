// Admin -> Diagnostika: Telegram nega ishlamayotganini ko'rsatadi (hech narsa yubormaydi).

import { getLastArticleRun } from "./auto-article";
import { isOn } from "./auto-config";
import { dateTashkent } from "./format";
import { kvGet, kvMode } from "./kv";
import { cleanChannelId, telegramConfigured } from "./telegram";
import { getTelegramLog, tgRequest } from "./telegram-api";

export type Check = { name: string; ok: boolean; note: string };

const when = (ms: number) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tashkent", dateStyle: "short", timeStyle: "short" }).format(ms);

export async function telegramHealth(): Promise<Check[]> {
  const out: Check[] = [];
  const add = (name: string, ok: boolean, note: string) => out.push({ name, ok, note });

  add("Ma'lumotlar bazasi", kvMode() !== "none", kvMode() === "none" ? "Ulanmagan" : "Ulangan");
  add("TELEGRAM_BOT_TOKEN", Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()), process.env.TELEGRAM_BOT_TOKEN?.trim() ? "Kiritilgan" : "Vercel'da kiritilmagan");
  const chat = cleanChannelId(process.env.TELEGRAM_CHANNEL_ID);
  add("TELEGRAM_CHANNEL_ID", Boolean(chat), chat || "Vercel'da kiritilmagan");
  add("CRON_SECRET", Boolean(process.env.CRON_SECRET), process.env.CRON_SECRET ? "Kiritilgan" : "Kiritilmagan: Vercel cron va tashqi pinger 401 oladi");

  if (telegramConfigured()) {
    const me = await tgRequest("getMe", {}, false);
    add("Bot tokeni", me.ok, me.ok ? `@${me.result?.username}` : me.description ?? "xato");
    if (me.ok) {
      const ch = await tgRequest("getChat", { chat_id: chat }, false);
      add("Kanal", ch.ok, ch.ok ? String(ch.result?.title ?? chat) : ch.description ?? "xato");
      const m = await tgRequest("getChatMember", { chat_id: chat, user_id: me.result?.id }, false);
      const status = m.result?.status as string | undefined;
      const canPost = m.ok && (status === "creator" || (status === "administrator" && (ch.result?.type !== "channel" || m.result?.can_post_messages)));
      add("Botning xabar yuborish huquqi", canPost, canPost ? "Bor" : `Yo'q (holati: ${status ?? m.description ?? "noma'lum"}). Botni admin qilib, «Post messages» huquqini bering`);
    }
  }

  const [articles, results, lineups] = await Promise.all([isOn("articles"), isOn("results"), isOn("lineups")]);
  add("Avto-maqolalar", articles, articles ? "Yoqilgan" : "O'chirilgan");
  add("Kun natijalari", results, results ? "Yoqilgan" : "O'chirilgan");
  add("Tarkib xabarlari", lineups, lineups ? "Yoqilgan" : "O'chirilgan");
  add("Har o'yin natijasi alohida", true, process.env.AUTO_RESULTS_EACH?.toLowerCase() === "on" ? "Yoqilgan" : "O'chiq (standart). Yoqish: AUTO_RESULTS_EACH=on");
  add("Ertalabki post (TELEGRAM_AUTO)", process.env.TELEGRAM_AUTO?.trim().toLowerCase() !== "off", process.env.TELEGRAM_AUTO?.trim() || "oyinlar (standart)");

  const today = await kvGet(`tg:auto:${dateTashkent(0)}`, { fresh: true }).catch(() => null);
  add("Bugungi ertalabki post belgisi", true, today === null ? "Hali yuborilmagan" : "Band yoki yuborilgan");
  const run = await getLastArticleRun();
  add("Oxirgi avto-ishga tushish", Boolean(run && Date.now() - run.at < 30 * 60_000), run ? `${when(run.at)}${run.skipped ? ` (${run.skipped})` : ""}. 30 daqiqadan eski bo'lsa, pinger ishlamayapti` : "Hech qachon");

  const log = await getTelegramLog();
  add("Oxirgi muvaffaqiyatli xabar", Boolean(log.ok), log.ok ? when(log.ok.at) : "Yozuv yo'q (shu yangilanishdan keyin to'ladi)");
  add("Oxirgi Telegram xatosi", !log.err || Boolean(log.ok && log.ok.at > log.err.at), log.err ? `${when(log.err.at)}: ${log.err.detail}` : "Yo'q");
  return out;
}
