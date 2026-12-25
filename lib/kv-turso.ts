// Turso (libSQL / SQLite) ombori: kv.ts dagi Redis amallarining aynan o'zi, lekin jadvallar bilan.
// Faqat kv.ts shuni chaqiradi - qolgan kod o'zgarmaydi.
//   kv (k, v, exp)  - oddiy kalit-qiymat, hisoblagichlar va qulflar (exp = tugash vaqti, ms)
//   h  (k, f, v)    - hash (izohlar, o'yinlar, statistika)
//   s  (k, m)       - set (maqolalar indeksi)
// O'zgaruvchilar: TURSO_DATABASE_URL (libsql://...), TURSO_AUTH_TOKEN.

import { createClient, type Client, type InValue } from "@libsql/client/web";
import { unstable_cache } from "next/cache";

export function tursoConfig() {
  const url = process.env.TURSO_DATABASE_URL;
  const token = process.env.TURSO_AUTH_TOKEN;
  // Serverless uchun HTTP orqali ulanamiz (libsql:// -> https://)
  return url && token ? { url: url.replace(/^libsql:/, "https:"), token } : null;
}

type ReadOpts = { fresh?: boolean };

let client: Client | null = null;
let ready: Promise<unknown> | null = null;

async function db(): Promise<Client> {
  if (!client) {
    const cfg = tursoConfig()!;
    client = createClient({ url: cfg.url, authToken: cfg.token });
  }
  if (!ready) {
    ready = client
      .batch(
        [
          "CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL, exp INTEGER)",
          "CREATE INDEX IF NOT EXISTS kv_exp ON kv(exp)",
          "CREATE TABLE IF NOT EXISTS h (k TEXT NOT NULL, f TEXT NOT NULL, v TEXT NOT NULL, PRIMARY KEY (k, f)) WITHOUT ROWID",
          "CREATE TABLE IF NOT EXISTS s (k TEXT NOT NULL, m TEXT NOT NULL, PRIMARY KEY (k, m)) WITHOUT ROWID",
        ],
        "write"
      )
      .catch((e) => {
        ready = null; // keyingi chaqiruvda qayta urinamiz
        throw e;
      });
  }
  await ready;
  return client;
}

async function run(sql: string, args: InValue[] = []) {
  return (await db()).execute({ sql, args });
}

const now = () => Date.now();

/* ---------- oddiy kalit-qiymat ---------- */

async function rawGet(key: string): Promise<string | null> {
  const r = await run("SELECT v FROM kv WHERE k = ?1 AND (exp IS NULL OR exp > ?2)", [key, now()]);
  return r.rows.length ? String(r.rows[0].v) : null;
}

async function rawMget(keys: string[]): Promise<(string | null)[]> {
  const found = new Map<string, string>();
  for (let i = 0; i < keys.length; i += 200) {
    const chunk = keys.slice(i, i + 200);
    const marks = chunk.map((_, j) => `?${j + 2}`).join(",");
    const r = await run(`SELECT k, v FROM kv WHERE (exp IS NULL OR exp > ?1) AND k IN (${marks})`, [now(), ...chunk]);
    for (const row of r.rows) found.set(String(row.k), String(row.v));
  }
  return keys.map((k) => found.get(k) ?? null);
}

// Redis varianti kabi: o'qishlar Next keshida 120 soniya turadi, revalidateTag("kv") uni tozalaydi.
const cachedGet = unstable_cache(rawGet, ["turso-get"], { tags: ["kv"], revalidate: 120 });
const cachedMget = unstable_cache(rawMget, ["turso-mget"], { tags: ["kv"], revalidate: 120 });

export const tGet = (key: string, opts?: ReadOpts) => (opts?.fresh ? rawGet(key) : cachedGet(key));
export const tMget = (keys: string[], opts?: ReadOpts) => (opts?.fresh ? rawMget(keys) : cachedMget(keys));

export async function tSet(key: string, value: string) {
  await run(
    "INSERT INTO kv (k, v, exp) VALUES (?1, ?2, NULL) ON CONFLICT(k) DO UPDATE SET v = excluded.v, exp = NULL",
    [key, value]
  );
}

export async function tSetEx(key: string, value: string, ttlSec: number) {
  await run(
    "INSERT INTO kv (k, v, exp) VALUES (?1, ?2, ?3) ON CONFLICT(k) DO UPDATE SET v = excluded.v, exp = excluded.exp",
    [key, value, now() + ttlSec * 1000]
  );
}

// Kalit yo'q (yoki muddati o'tgan) bo'lsagina yozadi.
async function insertIfAbsent(key: string, value: string, exp: number | null): Promise<boolean> {
  const r = await run(
    `INSERT INTO kv (k, v, exp) VALUES (?1, ?2, ?3)
     ON CONFLICT(k) DO UPDATE SET v = excluded.v, exp = excluded.exp
     WHERE kv.exp IS NOT NULL AND kv.exp <= ?4`,
    [key, value, exp, now()]
  );
  return r.rowsAffected > 0;
}

export const tSetNx = (key: string, value: string) => insertIfAbsent(key, value, null);
export const tLock = (key: string, ttlSec: number) => insertIfAbsent(key, "1", now() + ttlSec * 1000);

export async function tDel(key: string) {
  await run("DELETE FROM kv WHERE k = ?1", [key]);
}

export async function tIncr(key: string): Promise<number> {
  const r = await run(
    `INSERT INTO kv (k, v, exp) VALUES (?1, '1', NULL)
     ON CONFLICT(k) DO UPDATE SET v = CAST(CAST(kv.v AS INTEGER) + 1 AS TEXT)
     RETURNING v`,
    [key]
  );
  return Number(r.rows[0]?.v) || 0;
}

export async function tIncrEx(key: string, ttlSec: number): Promise<number> {
  const t = now();
  const newExp = t + ttlSec * 1000;
  const r = await run(
    `INSERT INTO kv (k, v, exp) VALUES (?1, '1', ?2)
     ON CONFLICT(k) DO UPDATE SET
       v   = CASE WHEN kv.exp IS NOT NULL AND kv.exp <= ?3 THEN '1' ELSE CAST(CAST(kv.v AS INTEGER) + 1 AS TEXT) END,
       exp = CASE WHEN kv.exp IS NOT NULL AND kv.exp <= ?3 THEN ?2 ELSE kv.exp END
     RETURNING v`,
    [key, newExp, t]
  );
  // Muddati o'tgan yozuvlarni vaqti-vaqti bilan tozalaymiz (qulf, rate-limit, ko'rish kalitlari to'planib qolmasin).
  if (Math.random() < 0.01) await run("DELETE FROM kv WHERE exp IS NOT NULL AND exp <= ?1", [t]).catch(() => {});
  return Number(r.rows[0]?.v) || 0;
}

/* ---------- hash ---------- */

export async function tHgetall(key: string): Promise<Record<string, string>> {
  const r = await run("SELECT f, v FROM h WHERE k = ?1", [key]);
  const out: Record<string, string> = {};
  for (const row of r.rows) out[String(row.f)] = String(row.v);
  return out;
}

export async function tHget(key: string, field: string): Promise<string | null> {
  const r = await run("SELECT v FROM h WHERE k = ?1 AND f = ?2", [key, field]);
  return r.rows.length ? String(r.rows[0].v) : null;
}

const HSET_SQL = "INSERT INTO h (k, f, v) VALUES (?1, ?2, ?3) ON CONFLICT(k, f) DO UPDATE SET v = excluded.v";

export async function tHset(key: string, field: string, value: string) {
  await run(HSET_SQL, [key, field, value]);
}

export async function tHsetMany(key: string, entries: Record<string, string>) {
  const c = await db();
  const stmts = Object.entries(entries).map(([f, v]) => ({ sql: HSET_SQL, args: [key, f, v] as InValue[] }));
  for (let i = 0; i < stmts.length; i += 200) await c.batch(stmts.slice(i, i + 200), "write");
}

export async function tHincr(key: string, field: string, by: number): Promise<number> {
  const r = await run(
    `INSERT INTO h (k, f, v) VALUES (?1, ?2, CAST(?3 AS TEXT))
     ON CONFLICT(k, f) DO UPDATE SET v = CAST(CAST(h.v AS INTEGER) + ?3 AS TEXT)
     RETURNING v`,
    [key, field, by]
  );
  return Number(r.rows[0]?.v) || 0;
}

export async function tHdel(key: string, field: string) {
  await run("DELETE FROM h WHERE k = ?1 AND f = ?2", [key, field]);
}

export async function tHlenMany(keys: string[]): Promise<number[]> {
  const counts = new Map<string, number>();
  for (let i = 0; i < keys.length; i += 200) {
    const chunk = keys.slice(i, i + 200);
    const marks = chunk.map((_, j) => `?${j + 1}`).join(",");
    const r = await run(`SELECT k, COUNT(*) AS n FROM h WHERE k IN (${marks}) GROUP BY k`, chunk);
    for (const row of r.rows) counts.set(String(row.k), Number(row.n) || 0);
  }
  return keys.map((k) => counts.get(k) ?? 0);
}

/* ---------- set ---------- */

export async function tSmembers(key: string): Promise<string[]> {
  const r = await run("SELECT m FROM s WHERE k = ?1", [key]);
  return r.rows.map((row) => String(row.m));
}

export async function tSadd(key: string, members: string[]) {
  const c = await db();
  const stmts = members.map((m) => ({ sql: "INSERT OR IGNORE INTO s (k, m) VALUES (?1, ?2)", args: [key, m] as InValue[] }));
  for (let i = 0; i < stmts.length; i += 200) await c.batch(stmts.slice(i, i + 200), "write");
}

export async function tSrem(key: string, member: string) {
  await run("DELETE FROM s WHERE k = ?1 AND m = ?2", [key, member]);
}

/* ---------- naqsh bo'yicha qidirish ---------- */

export async function tScan(pattern: string): Promise<string[]> {
  const like = pattern.replace(/[\\%_]/g, "\\$&").replace(/\*/g, "%");
  const r = await run(
    `SELECT k FROM kv WHERE k LIKE ?1 ESCAPE '\\' AND (exp IS NULL OR exp > ?2)
     UNION SELECT k FROM h WHERE k LIKE ?1 ESCAPE '\\'
     UNION SELECT k FROM s WHERE k LIKE ?1 ESCAPE '\\'`,
    [like, now()]
  );
  return r.rows.map((row) => String(row.k));
}
