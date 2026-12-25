// Ma'lumotlar ombori.
//  - Vercel'da: Turso (TURSO_DATABASE_URL va TURSO_AUTH_TOKEN) yoki Upstash Redis (KV_REST_API_URL va
//    KV_REST_API_TOKEN). Ikkalasi ham o'rnatilgan bo'lsa, Turso ishlatiladi.
//  - Kompyuterda (npm run dev): oddiy fayl .data/store.json (hech narsa sozlash shart emas)
//  - Vercel'da baza ulanmagan bo'lsa: faqat o'qish (yozish xato beradi)
//
// Oddiy kalit-qiymat (get/set) dan tashqari bu yerda ATOMIK amallar ham bor:
//  - hash (kvHset/kvHdel/kvHgetall): izohlar, o'yinlar kabi ro'yxatlar uchun - ikki kishi bir vaqtda
//    yozsa ham birining o'zgarishi yo'qolmaydi (avval butun ro'yxat JSON sifatida qayta yozilar edi);
//  - set (kvSadd/kvSrem/kvSmembers): maqolalar indeksi uchun;
//  - kvSetNx: "faqat yo'q bo'lsa yoz" (email band qilish uchun);
//  - kvIncrEx: muddatli hisoblagich (rate limit va ko'rishlarni takrorlanmasligi uchun).

import { promises as fs } from "node:fs";
import path from "node:path";
import * as T from "./kv-turso";

export type KvMode = "redis" | "file" | "none";
export const NOT_CONFIGURED = "STORAGE_NOT_CONFIGURED";

function redisConfig() {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

// Ichki: aynan qaysi ombor ishlatiladi.
function backend(): "turso" | "redis" | "file" | "none" {
  if (T.tursoConfig()) return "turso";
  if (redisConfig()) return "redis";
  if (!process.env.VERCEL) return "file";
  return "none";
}

// Tashqi: "redis" = masofaviy baza ulangan (Turso ham shunga kiradi) - admin sahifalari shunga qarab ishlaydi.
export function kvMode(): KvMode {
  if (T.tursoConfig()) return "redis";
  if (redisConfig()) return "redis";
  if (!process.env.VERCEL) return "file";
  return "none";
}

type ReadOpts = { fresh?: boolean };

/* ---------- Redis (REST) ---------- */

function readInit(token: string, fresh?: boolean) {
  const headers = { Authorization: `Bearer ${token}` };
  return fresh
    ? { headers, cache: "no-store" as const }
    : { headers, next: { tags: ["kv"], revalidate: 120 } };
}

async function redisGet(key: string, opts?: ReadOpts): Promise<string | null> {
  const cfg = redisConfig()!;
  const res = await fetch(`${cfg.url}/get/${encodeURIComponent(key)}`, readInit(cfg.token, opts?.fresh));
  if (!res.ok) throw new Error(`KV GET xatosi: ${res.status}`);
  const json = (await res.json()) as { result: string | null };
  return json.result ?? null;
}

async function redisMget(keys: string[], opts?: ReadOpts): Promise<(string | null)[]> {
  const cfg = redisConfig()!;
  const out: (string | null)[] = [];
  for (let i = 0; i < keys.length; i += 100) {
    const chunk = keys.slice(i, i + 100);
    const res = await fetch(
      `${cfg.url}/mget/${chunk.map(encodeURIComponent).join("/")}`,
      readInit(cfg.token, opts?.fresh)
    );
    if (!res.ok) throw new Error(`KV MGET xatosi: ${res.status}`);
    const json = (await res.json()) as { result: (string | null)[] };
    out.push(...(json.result ?? []));
  }
  return out;
}

// Bitta buyruq: natijasini qaytaradi.
async function redisExec(args: (string | number)[]): Promise<unknown> {
  const cfg = redisConfig()!;
  const res = await fetch(cfg.url, {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
    cache: "no-store",
  });
  if (!res.ok) {
    // Upstash xato sababini javob matnida yozadi (WRONGTYPE, limit tugagan va h.k.) - uni yo'qotmaymiz
    const detail = await res.text().catch(() => "");
    throw new Error(`KV buyruq xatosi: ${res.status} [${String(args[0])}] ${detail.slice(0, 200)}`);
  }
  const json = (await res.json()) as { result?: unknown; error?: string };
  if (json.error) throw new Error(`KV buyruq xatosi: ${json.error}`);
  return json.result;
}

// Bir nechta buyruq bitta so'rovda (pipeline). Har birining natijasi tartib bilan qaytadi.
async function redisPipeline(cmds: (string | number)[][]): Promise<unknown[]> {
  if (cmds.length === 0) return [];
  const cfg = redisConfig()!;
  const out: unknown[] = [];
  for (let i = 0; i < cmds.length; i += 100) {
    const res = await fetch(`${cfg.url}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(cmds.slice(i, i + 100)),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`KV pipeline xatosi: ${res.status}`);
    const json = (await res.json()) as { result?: unknown; error?: string }[];
    for (const item of json) {
      if (item.error) throw new Error(`KV pipeline xatosi: ${item.error}`);
      out.push(item.result);
    }
  }
  return out;
}

/* ---------- Fayl (faqat lokal) ---------- */

const FILE = path.join(process.cwd(), ".data", "store.json");

async function readFileStore(): Promise<Record<string, string>> {
  try {
    return JSON.parse(await fs.readFile(FILE, "utf8"));
  } catch {
    return {};
  }
}

async function writeFileStore(data: Record<string, string>) {
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  await fs.writeFile(FILE, JSON.stringify(data));
}

// Lokal rejimda bir vaqtda yozuvlar bir-birini buzmasligi uchun oddiy navbat.
let fileQueue: Promise<unknown> = Promise.resolve();
function fileTx<T>(fn: (data: Record<string, string>) => T | Promise<T>, write = true): Promise<T> {
  const run = fileQueue.then(async () => {
    const data = await readFileStore();
    const result = await fn(data);
    if (write) await writeFileStore(data);
    return result;
  });
  fileQueue = run.catch(() => {});
  return run;
}

/* ---------- Umumiy interfeys: oddiy kalit-qiymat ---------- */

export async function kvGet(key: string, opts?: ReadOpts): Promise<string | null> {
  const mode = backend();
  if (backend() === "turso") return T.tGet(key, opts);
  if (mode === "redis") return redisGet(key, opts);
  if (mode === "file") return (await readFileStore())[key] ?? null;
  return null;
}

export async function kvMget(keys: string[], opts?: ReadOpts): Promise<(string | null)[]> {
  if (keys.length === 0) return [];
  const mode = backend();
  if (backend() === "turso") return T.tMget(keys, opts);
  if (mode === "redis") return redisMget(keys, opts);
  if (mode === "file") {
    const data = await readFileStore();
    return keys.map((k) => data[k] ?? null);
  }
  return keys.map(() => null);
}

export async function kvSet(key: string, value: string): Promise<void> {
  const mode = backend();
  if (backend() === "turso") return T.tSet(key, value);
  if (mode === "redis") {
    await redisExec(["SET", key, value]);
    return;
  }
  if (mode === "file") return fileTx((data) => void (data[key] = value));
  throw new Error(NOT_CONFIGURED);
}

// Qiymatni muddat bilan yozadi (mavjud bo'lsa ustidan yozadi).
export async function kvSetEx(key: string, value: string, ttlSec: number): Promise<void> {
  const mode = backend();
  if (mode === "turso") return T.tSetEx(key, value, ttlSec);
  if (mode === "redis") {
    await redisExec(["SET", key, value, "EX", ttlSec]);
    return;
  }
  if (mode === "file") return fileTx((data) => void (data[key] = JSON.stringify({ n: 1, exp: Date.now() + ttlSec * 1000 })));
  throw new Error(NOT_CONFIGURED);
}

// Faqat kalit hali yo'q bo'lsa yozadi. Yozilgan bo'lsa true, band bo'lsa false.
export async function kvSetNx(key: string, value: string): Promise<boolean> {
  const mode = backend();
  if (backend() === "turso") return T.tSetNx(key, value);
  if (mode === "redis") return (await redisExec(["SET", key, value, "NX"])) === "OK";
  if (mode === "file") {
    return fileTx((data) => {
      if (key in data) return false;
      data[key] = value;
      return true;
    });
  }
  throw new Error(NOT_CONFIGURED);
}

export async function kvDel(key: string): Promise<void> {
  const mode = backend();
  if (backend() === "turso") return T.tDel(key);
  if (mode === "redis") {
    await redisExec(["DEL", key]);
    return;
  }
  if (mode === "file") return fileTx((data) => void delete data[key]);
  throw new Error(NOT_CONFIGURED);
}

// Sonni birga oshiradi va yangi qiymatni qaytaradi (ko'rishlar soni kabi hisoblagichlar uchun).
// Ulanmagan bo'lsa, jim tarzda 0 qaytaradi - sahifa yuklanishini bloklamaslik uchun.
export async function kvIncr(key: string): Promise<number> {
  const mode = backend();
  if (backend() === "turso") return T.tIncr(key).catch(() => 0);
  if (mode === "redis") {
    const cfg = redisConfig()!;
    const res = await fetch(`${cfg.url}/incr/${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.token}` },
      cache: "no-store",
    });
    if (!res.ok) return 0;
    const json = (await res.json()) as { result: number };
    return json.result ?? 0;
  }
  if (mode === "file") {
    return fileTx((data) => {
      const next = (Number(data[key]) || 0) + 1;
      data[key] = String(next);
      return next;
    });
  }
  return 0;
}

// Muddatli hisoblagich: birinchi chaqiruvda kalit `ttlSec` soniyaga yaratiladi, keyingilarida
// faqat son oshadi (muddat yangilanmaydi). Yangi sonni qaytaradi. Baza ulanmagan bo'lsa 0
// qaytaradi (cheklov qo'llanmaydi) - sayt baza bo'lmasa ham ishlashi uchun.
export async function kvIncrEx(key: string, ttlSec: number): Promise<number> {
  const mode = backend();
  if (backend() === "turso") return T.tIncrEx(key, ttlSec);
  if (mode === "redis") {
    // Bitta atomik buyruq (avval 2 ta edi: SET NX EX + INCR): INCR qiladi, kalit yangi bo'lsa muddat qo'yadi.
    const r = await redisExec([
      "EVAL",
      "local n=redis.call('INCR',KEYS[1]) if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end return n",
      1,
      key,
      ttlSec,
    ]);
    return Number(r) || 0;
  }
  if (mode === "file") {
    return fileTx((data) => {
      let rec: { n: number; exp: number } = { n: 0, exp: 0 };
      try {
        rec = JSON.parse(data[key] ?? "") as { n: number; exp: number };
      } catch {
        /* yangi yozuv */
      }
      if (!rec.exp || rec.exp < Date.now()) rec = { n: 0, exp: Date.now() + ttlSec * 1000 };
      rec.n += 1;
      data[key] = JSON.stringify(rec);
      return rec.n;
    });
  }
  return 0;
}

// Muddatli qulf: bitta buyruq (SET NX EX). Qulf olingan bo'lsa true, band bo'lsa false. Baza ulanmagan bo'lsa false.
export async function kvLock(key: string, ttlSec: number): Promise<boolean> {
  const mode = backend();
  if (backend() === "turso") return T.tLock(key, ttlSec);
  if (mode === "redis") return (await redisExec(["SET", key, "1", "EX", ttlSec, "NX"])) === "OK";
  if (mode === "file") {
    return fileTx((data) => {
      const exp = Number(data[key]) || 0;
      if (exp > Date.now()) return false;
      data[key] = String(Date.now() + ttlSec * 1000);
      return true;
    });
  }
  return false;
}

/* ---------- Hash: ro'yxatlar uchun atomik yozuvlar ---------- */
// Fayl rejimida hash JSON obyekt sifatida shu store.json ichida turadi.

function parseObj(raw: string | undefined): Record<string, string> {
  if (!raw) return {};
  try {
    const o = JSON.parse(raw) as unknown;
    return o && typeof o === "object" && !Array.isArray(o) ? (o as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export async function kvHgetall(key: string): Promise<Record<string, string>> {
  const mode = backend();
  if (backend() === "turso") return T.tHgetall(key);
  if (mode === "redis") {
    const r = (await redisExec(["HGETALL", key])) as string[] | Record<string, string> | null;
    if (!r) return {};
    if (Array.isArray(r)) {
      const out: Record<string, string> = {};
      for (let i = 0; i + 1 < r.length; i += 2) out[r[i]] = r[i + 1];
      return out;
    }
    return r;
  }
  if (mode === "file") return parseObj((await readFileStore())[key]);
  return {};
}

export async function kvHget(key: string, field: string): Promise<string | null> {
  const mode = backend();
  if (backend() === "turso") return T.tHget(key, field);
  if (mode === "redis") return ((await redisExec(["HGET", key, field])) as string | null) ?? null;
  if (mode === "file") return parseObj((await readFileStore())[key])[field] ?? null;
  return null;
}

export async function kvHset(key: string, field: string, value: string): Promise<void> {
  const mode = backend();
  if (backend() === "turso") return T.tHset(key, field, value);
  if (mode === "redis") {
    await redisExec(["HSET", key, field, value]);
    return;
  }
  if (mode === "file") {
    return fileTx((data) => {
      const o = parseObj(data[key]);
      o[field] = value;
      data[key] = JSON.stringify(o);
    });
  }
  throw new Error(NOT_CONFIGURED);
}

export async function kvHsetMany(key: string, entries: Record<string, string>): Promise<void> {
  const fields = Object.keys(entries);
  if (fields.length === 0) return;
  const mode = backend();
  if (backend() === "turso") return T.tHsetMany(key, entries);
  if (mode === "redis") {
    await redisExec(["HSET", key, ...fields.flatMap((f) => [f, entries[f]])]);
    return;
  }
  if (mode === "file") {
    return fileTx((data) => {
      data[key] = JSON.stringify({ ...parseObj(data[key]), ...entries });
    });
  }
  throw new Error(NOT_CONFIGURED);
}

// Hash maydonidagi sonni atomik oshiradi (statistika hisoblagichlari uchun). Ulanmagan bo'lsa jim o'tadi.
export async function kvHincr(key: string, field: string, by = 1): Promise<number> {
  const mode = backend();
  if (backend() === "turso") return T.tHincr(key, field, by);
  if (mode === "redis") return Number(await redisExec(["HINCRBY", key, field, by])) || 0;
  if (mode === "file") {
    return fileTx((data) => {
      const o = parseObj(data[key]);
      const next = (Number(o[field]) || 0) + by;
      o[field] = String(next);
      data[key] = JSON.stringify(o);
      return next;
    });
  }
  return 0;
}

export async function kvHdel(key: string, field: string): Promise<void> {
  const mode = backend();
  if (backend() === "turso") return T.tHdel(key, field);
  if (mode === "redis") {
    await redisExec(["HDEL", key, field]);
    return;
  }
  if (mode === "file") {
    return fileTx((data) => {
      const o = parseObj(data[key]);
      delete o[field];
      data[key] = JSON.stringify(o);
    });
  }
  throw new Error(NOT_CONFIGURED);
}

// Bir nechta hash'ning o'lchamini bitta so'rovda oladi (izohlar soni uchun).
export async function kvHlenMany(keys: string[]): Promise<number[]> {
  if (keys.length === 0) return [];
  const mode = backend();
  if (backend() === "turso") return T.tHlenMany(keys);
  if (mode === "redis") {
    const r = await redisPipeline(keys.map((k) => ["HLEN", k]));
    return r.map((n) => Number(n) || 0);
  }
  if (mode === "file") {
    const data = await readFileStore();
    return keys.map((k) => Object.keys(parseObj(data[k])).length);
  }
  return keys.map(() => 0);
}

/* ---------- Set: maqolalar indeksi uchun ---------- */

export async function kvSmembers(key: string): Promise<string[]> {
  const mode = backend();
  if (backend() === "turso") return T.tSmembers(key);
  if (mode === "redis") return ((await redisExec(["SMEMBERS", key])) as string[] | null) ?? [];
  if (mode === "file") {
    try {
      const arr = JSON.parse((await readFileStore())[key] ?? "[]") as unknown;
      return Array.isArray(arr) ? (arr as string[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export async function kvSadd(key: string, members: string[]): Promise<void> {
  if (members.length === 0) return;
  const mode = backend();
  if (backend() === "turso") return T.tSadd(key, members);
  if (mode === "redis") {
    await redisExec(["SADD", key, ...members]);
    return;
  }
  if (mode === "file") {
    return fileTx((data) => {
      let arr: string[] = [];
      try {
        arr = JSON.parse(data[key] ?? "[]") as string[];
      } catch {}
      data[key] = JSON.stringify(Array.from(new Set([...arr, ...members])));
    });
  }
  throw new Error(NOT_CONFIGURED);
}

export async function kvSrem(key: string, member: string): Promise<void> {
  const mode = backend();
  if (backend() === "turso") return T.tSrem(key, member);
  if (mode === "redis") {
    await redisExec(["SREM", key, member]);
    return;
  }
  if (mode === "file") {
    return fileTx((data) => {
      let arr: string[] = [];
      try {
        arr = JSON.parse(data[key] ?? "[]") as string[];
      } catch {}
      data[key] = JSON.stringify(arr.filter((m) => m !== member));
    });
  }
  throw new Error(NOT_CONFIGURED);
}

/* ---------- Eski formatdan ko'chirish ---------- */

// Kalitlarni naqsh bo'yicha topadi (faqat bir martalik ko'chirish uchun).
export async function kvScan(pattern: string): Promise<string[]> {
  const mode = backend();
  if (backend() === "turso") return T.tScan(pattern);
  if (mode === "redis") {
    const out: string[] = [];
    let cursor = "0";
    do {
      const r = (await redisExec(["SCAN", cursor, "MATCH", pattern, "COUNT", 200])) as [string, string[]];
      cursor = String(r[0]);
      out.push(...(r[1] ?? []));
    } while (cursor !== "0");
    return Array.from(new Set(out));
  }
  if (mode === "file") {
    const re = new RegExp("^" + pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$");
    return Object.keys(await readFileStore()).filter((k) => re.test(k));
  }
  return [];
}
