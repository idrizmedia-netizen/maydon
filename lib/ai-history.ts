// Yuborilgan materiallar tarixi (takror bo'lmasligi uchun) va kunlik limit taqsimoti
import { dateTashkent } from "./format";
import { kvGet, kvIncrEx, kvSet } from "./kv";

export type Kind = "jadval" | "yangilik" | "tarix" | "kun";
export type Key = { id: string; title: string };

// Sarlavhadagi asosiy so'zlar
const words = (s: string) => new Set(s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().match(/[a-z0-9]{4,}/g) ?? []);

// Bir voqea turli saytda boshqacha yozilsa ham ushlanadi
export function similar(a: string, b: string): boolean {
  const x = words(a);
  const y = words(b);
  const common = [...x].filter((w) => y.has(w)).length;
  return common >= 3 && common / Math.min(x.size, y.size) >= 0.5;
}

export async function getHistory(): Promise<Key[]> {
  const list: Key[] = JSON.parse((await kvGet("ai:history", { fresh: true })) || "[]");
  const old: string[] = JSON.parse((await kvGet("ai:used", { fresh: true })) || "[]");
  return [...list, ...old.map((id) => ({ id, title: "" }))];
}

export const seen = (history: Key[], key: Key) => history.some((h) => h.id === key.id || (!!h.title && !!key.title && similar(h.title, key.title)));

export async function remember(keys: Key[]): Promise<void> {
  const list: Key[] = JSON.parse((await kvGet("ai:history", { fresh: true })) || "[]");
  await kvSet("ai:history", JSON.stringify([...keys, ...list].slice(0, 600)));
}

// Limit: 3/5 qismi yangiliklarga (jahon va kun teng), 2/5 qismi fakt va jadvalga (teng)
const SHARE: [Kind, number][] = [["yangilik", 0.3], ["kun", 0.3], ["tarix", 0.2], ["jadval", 0.2]];

export function quotas(limit: number): Record<Kind, number> {
  const list = SHARE.map(([kind, share]) => ({ kind, n: Math.floor(limit * share), rest: (limit * share) % 1 }));
  let left = limit - list.reduce((s, x) => s + x.n, 0);
  for (const x of [...list].sort((a, b) => b.rest - a.rest)) if (left-- > 0) x.n++;
  return Object.fromEntries(list.map((x) => [x.kind, x.n])) as Record<Kind, number>;
}

const kindKey = (k: Kind) => `ai:count:${k}:${dateTashkent(0)}`;
export const countKind = (k: Kind) => kvIncrEx(kindKey(k), 36 * 3600);
export async function sentByKind(): Promise<Record<Kind, number>> {
  const values = await Promise.all(SHARE.map(async ([k]) => [k, Number(await kvGet(kindKey(k), { fresh: true })) || 0]));
  return Object.fromEntries(values) as Record<Kind, number>;
}
