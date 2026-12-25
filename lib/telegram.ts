// Yangi maqolani Telegram kanalga avtomatik joylash.
// Sozlash (Vercel -> Environment Variables):
//   TELEGRAM_BOT_TOKEN   - @BotFather bergan token
//   TELEGRAM_CHANNEL_ID  - kanal nomi (@kanal_nomi) yoki raqami (-100...). Bot kanalga ADMIN qilib qo'shilgan bo'lishi kerak.

import { kvGet, kvMget, kvSet } from "./kv";
import { getCategory, siteConfig } from "./config";

// Qiymatlarni tozalaymiz: bo'sh joy, qo'shtirnoq, "https://t.me/nom" yoki "nom" ko'rinishidagi kanal nomi.
export function cleanToken(v: string | undefined): string {
  return (v ?? "").trim().replace(/^["']|["']$/g, "").trim();
}

export function cleanChannelId(v: string | undefined): string {
  let id = cleanToken(v);
  const link = /^(?:https?:\/\/)?(?:t|telegram)\.me\/(?:s\/)?([A-Za-z0-9_]{4,})\/?$/.exec(id);
  if (link) id = link[1];
  if (/^-?\d+$/.test(id)) return id; // raqamli kanal ID (masalan -1001234567890)
  return id && !id.startsWith("@") ? `@${id}` : id;
}

export function telegramConfigured(): boolean {
  return Boolean(cleanToken(process.env.TELEGRAM_BOT_TOKEN) && cleanChannelId(process.env.TELEGRAM_CHANNEL_ID));
}

const postedKey = (slug: string) => `tg:posted:${slug}`;

export async function isPostedToTelegram(slug: string): Promise<boolean> {
  return Boolean(await kvGet(postedKey(slug), { fresh: true }).catch(() => null));
}

// Bir nechta maqolaning Telegramga yuborilganligini bitta so'rovda tekshiradi (admin ro'yxati uchun).
export async function getPostedSet(slugs: string[]): Promise<Set<string>> {
  const vals = await kvMget(slugs.map(postedKey), { fresh: true }).catch(() => slugs.map(() => null));
  return new Set(slugs.filter((_, i) => vals[i]));
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function hashtag(s: string): string {
  const clean = s.replace(/[^\p{L}\p{N}]+/gu, "");
  return clean ? `#${clean}` : "";
}

export type TelegramArticle = { slug: string; title: string; excerpt: string; image?: string; category: string; tags: string[] };
export type TelegramResult = { ok: true; messageId: number } | { ok: false; reason: "not_configured" | "already_posted" | "telegram_error"; detail?: string };

export function buildCaption(a: TelegramArticle, max: number): string {
  const url = `${siteConfig.url}/yangilik/${a.slug}`;
  const tags = Array.from(new Set([getCategory(a.category)?.name ?? "", ...a.tags.slice(0, 3)].map(hashtag).filter(Boolean))).join(" ");
  const tail = `\n\n${tags ? tags + "\n" : ""}${esc(url)}`;
  let body = `<b>${esc(a.title)}</b>`;
  const room = max - body.length - tail.length - 4;
  if (a.excerpt && room > 20) {
    const ex = a.excerpt.length > room ? a.excerpt.slice(0, room - 1).trimEnd() + "…" : a.excerpt;
    body += `\n\n${esc(ex)}`;
  }
  return body + tail;
}

async function call(method: string, payload: Record<string, unknown>): Promise<{ ok: boolean; result?: { message_id?: number }; description?: string }> {
  const res = await fetch(`https://api.telegram.org/bot${cleanToken(process.env.TELEGRAM_BOT_TOKEN)}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store",
  });
  return (await res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }))) as { ok: boolean; result?: { message_id?: number }; description?: string };
}

// `force` - allaqachon yuborilgan maqolani qayta yuborish.
export async function postArticleToTelegram(a: TelegramArticle, force = false): Promise<TelegramResult> {
  if (!telegramConfigured()) return { ok: false, reason: "not_configured" };
  if (!force && (await isPostedToTelegram(a.slug))) return { ok: false, reason: "already_posted" };

  const url = `${siteConfig.url}/yangilik/${a.slug}`;
  // Telegram lokal manzillarni (localhost) qabul qilmaydi: havola tugmasi va rasm ishlamaydi.
  if (/^https?:\/\/(localhost|127\.|0\.0\.0\.0)/i.test(siteConfig.url)) {
    return {
      ok: false,
      reason: "telegram_error",
      detail: `Sayt manzili lokal (${siteConfig.url}). Vercel'da NEXT_PUBLIC_SITE_URL ni sayt manziliga o'rnating.`,
    };
  }
  const chat_id = cleanChannelId(process.env.TELEGRAM_CHANNEL_ID);
  const reply_markup = { inline_keyboard: [[{ text: "To'liq o'qish →", url }]] };

  try {
    let res: Awaited<ReturnType<typeof call>> | null = null;
    // Rasm bo'lsa va sayt manzili ommaviy (https) bo'lsa - rasm bilan; Telegram rasmni o'zi yuklab oladi.
    const imageUrl = a.image ? (a.image.startsWith("/") ? `${siteConfig.url}${a.image}` : a.image) : "";
    if (imageUrl.startsWith("https://")) {
      res = await call("sendPhoto", { chat_id, photo: imageUrl, caption: buildCaption(a, 1024), parse_mode: "HTML", reply_markup });
    }
    // Rasm yo'q yoki Telegram uni olmadi: matn sifatida (havola oldindan ko'rinishi o'zi chiqadi)
    if (!res || !res.ok) {
      res = await call("sendMessage", { chat_id, text: buildCaption(a, 4000), parse_mode: "HTML", reply_markup });
    }
    if (!res.ok) {
      console.error("[telegram]", a.slug, res.description);
      return { ok: false, reason: "telegram_error", detail: res.description };
    }
    const messageId = res.result?.message_id ?? 0;
    await kvSet(postedKey(a.slug), String(messageId)).catch(() => {});
    return { ok: true, messageId };
  } catch {
    return { ok: false, reason: "telegram_error", detail: "tarmoq xatosi" };
  }
}

// Telegram qaytargan xato matnini tushunarli maslahatga aylantiradi (admin sahifasida ko'rsatiladi).
export function telegramHint(detail: string | undefined): string {
  const d = (detail ?? "").toLowerCase();
  if (!d) return "Sababi noma'lum. Token va kanal nomini tekshiring.";
  if (d.includes("next_public_site_url") || d.includes("wrong http url"))
    return "Saytning manzili noto'g'ri. Vercel -> Settings -> Environment Variables'da NEXT_PUBLIC_SITE_URL ni https://maydonnews.uz ko'rinishida kiriting va qayta deploy qiling.";
  if (d.includes("chat not found"))
    return "Kanal topilmadi. Ommaviy kanal bo'lsa @kanal_nomi, yopiq kanal bo'lsa -100 bilan boshlanadigan raqam kerak. Bot ham kanalga qo'shilgan bo'lishi shart.";
  if (d.includes("unauthorized") || d.trim() === "not found")
    return "Bot tokeni noto'g'ri yoki eskirgan. @BotFather'dan tokenni qayta nusxalab, TELEGRAM_BOT_TOKEN ga qo'ying.";
  if (d.includes("not a member") || d.includes("kicked"))
    return "Bot bu kanalda yo'q. Botni kanalga ADMINISTRATOR qilib qo'shing.";
  if (d.includes("not enough rights") || d.includes("have no rights") || d.includes("administrator rights"))
    return "Botda xabar yuborish huquqi yo'q. Kanal sozlamalarida botga «Post messages» (xabar joylash) huquqini bering.";
  if (d.includes("too many requests")) return "Telegram vaqtincha cheklov qo'ydi. Bir daqiqadan keyin qayta urinib ko'ring.";
  if (d.includes("tarmoq")) return "Telegram'ga ulanib bo'lmadi. Birozdan keyin qayta urinib ko'ring.";
  return "Telegram javobini tekshiring (yuqoridagi matn).";
}
