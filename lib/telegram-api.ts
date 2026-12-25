// Telegram Bot API'ga yagona so'rov funksiyasi: vaqt cheklovi, "Too Many Requests" bo'lsa kutib qayta urinish
// va oxirgi muvaffaqiyat/xatoni bazaga yozish (admin -> Diagnostika sahifasida ko'rinadi).

import { kvGet, kvSet } from "./kv";

export type TgResponse = {
  ok: boolean;
  result?: any;
  description?: string;
  parameters?: { retry_after?: number };
};

export type TgLogEntry = { at: number; method: string; detail?: string };
const LOG_OK = "tg:log:ok";
const LOG_ERR = "tg:log:err";

const token = () => (process.env.TELEGRAM_BOT_TOKEN ?? "").trim().replace(/^["']|["']$/g, "").trim();

export async function tgRequest(method: string, body: Record<string, unknown> | FormData, log = true): Promise<TgResponse> {
  const isForm = body instanceof FormData;
  let res: TgResponse = { ok: false, description: "tarmoq xatosi" };
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetch(`https://api.telegram.org/bot${token()}/${method}`, {
        method: "POST",
        ...(isForm ? { body } : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      });
      res = (await r.json().catch(() => ({ ok: false, description: `HTTP ${r.status}` }))) as TgResponse;
    } catch (e) {
      res = { ok: false, description: `tarmoq xatosi: ${e instanceof Error ? e.name : "?"}` };
      break; // xabar yetib borgan bo'lishi mumkin: bu yerda qayta yubormaymiz
    }
    const wait = res.parameters?.retry_after;
    if (res.ok || !wait || wait > 10) break;
    await new Promise((r) => setTimeout(r, wait * 1000));
  }
  if (log) {
    const entry: TgLogEntry = { at: Date.now(), method, ...(res.ok ? {} : { detail: (res.description ?? "xato").slice(0, 200) }) };
    await kvSet(res.ok ? LOG_OK : LOG_ERR, JSON.stringify(entry)).catch(() => {});
  }
  return res;
}

export async function getTelegramLog(): Promise<{ ok: TgLogEntry | null; err: TgLogEntry | null }> {
  const read = async (k: string) => {
    try {
      return JSON.parse((await kvGet(k, { fresh: true })) ?? "null") as TgLogEntry | null;
    } catch {
      return null;
    }
  };
  const [ok, err] = await Promise.all([read(LOG_OK), read(LOG_ERR)]);
  return { ok, err };
}
