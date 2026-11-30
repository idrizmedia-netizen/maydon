// Maqolalarga yoziladigan fikrlar.
// Saqlash: har bir maqola uchun hash (`comments:h:<slug>`: izoh id -> JSON), shuning uchun
// bir vaqtda yozilgan fikrlar bir-birini o'chirib yubormaydi. Eski format (`comments:<slug>`,
// butun ro'yxat bitta JSON) birinchi o'qishda avtomatik ko'chiriladi.

import { kvDel, kvGet, kvHdel, kvHget, kvHgetall, kvHlenMany, kvHset, kvHsetMany } from "./kv";

export type Comment = {
  id: string;
  userId: string;
  nickname: string;
  avatar: string;
  text: string;
  createdAt: number;
};

export type UserCommentEntry = {
  slug: string;
  commentId: string;
  text: string;
  createdAt: number;
};

const commentsKey = (slug: string) => `comments:h:${slug}`;
const userCommentsKey = (userId: string) => `user-comments:h:${userId}`;
const legacyCommentsKey = (slug: string) => `comments:${slug}`;
const legacyUserCommentsKey = (userId: string) => `user-comments:${userId}`;

function parseAll<T>(h: Record<string, string>): T[] {
  const out: T[] = [];
  for (const v of Object.values(h)) {
    try {
      out.push(JSON.parse(v) as T);
    } catch {
      /* buzilgan yozuv */
    }
  }
  return out;
}

// Bir serverda har bir eski kalitni faqat bir marta tekshiramiz.
const checked = new Set<string>();

// Eski JSON-massiv yozuvini hash'ga ko'chiradi (bo'lsa) va eski kalitni o'chiradi.
async function migrateArray<T>(legacyKey: string, hashKey: string, idOf: (x: T) => string): Promise<boolean> {
  if (checked.has(legacyKey)) return false;
  const raw = await kvGet(legacyKey, { fresh: true }).catch(() => null);
  if (!raw) {
    checked.add(legacyKey);
    return false;
  }
  try {
    const arr = JSON.parse(raw) as T[];
    if (Array.isArray(arr)) {
      const entries: Record<string, string> = {};
      for (const x of arr) entries[idOf(x)] = JSON.stringify(x);
      await kvHsetMany(hashKey, entries);
    }
  } catch {
    /* buzilgan eski yozuv - o'tkazib yuboramiz */
  }
  await kvDel(legacyKey);
  checked.add(legacyKey);
  return true;
}

export async function migrateCommentsFor(slug: string): Promise<boolean> {
  return migrateArray<Comment>(legacyCommentsKey(slug), commentsKey(slug), (c) => c.id);
}

export async function migrateUserCommentsFor(userId: string): Promise<boolean> {
  return migrateArray<UserCommentEntry>(legacyUserCommentsKey(userId), userCommentsKey(userId), (c) => c.commentId);
}

export async function getComments(slug: string): Promise<Comment[]> {
  let h = await kvHgetall(commentsKey(slug)).catch(() => ({} as Record<string, string>));
  if (Object.keys(h).length === 0 && (await migrateCommentsFor(slug).catch(() => false))) {
    h = await kvHgetall(commentsKey(slug)).catch(() => ({} as Record<string, string>));
  }
  return parseAll<Comment>(h).sort((a, b) => b.createdAt - a.createdAt);
}

// Foydalanuvchi qaysi maqolalarga fikr yozgani - profil sahifasida ko'rsatish uchun.
export async function getUserComments(userId: string): Promise<UserCommentEntry[]> {
  let h = await kvHgetall(userCommentsKey(userId)).catch(() => ({} as Record<string, string>));
  if (Object.keys(h).length === 0 && (await migrateUserCommentsFor(userId).catch(() => false))) {
    h = await kvHgetall(userCommentsKey(userId)).catch(() => ({} as Record<string, string>));
  }
  return parseAll<UserCommentEntry>(h)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 200);
}

export async function addComment(
  slug: string,
  input: { userId: string; nickname: string; avatar: string; text: string }
): Promise<Comment> {
  const comment: Comment = {
    id: crypto.randomUUID().replace(/-/g, "").slice(0, 12),
    ...input,
    text: input.text.trim().slice(0, 2000),
    createdAt: Date.now(),
  };
  // Eski formatdagi fikrlar bo'lsa, avval ko'chirib olamiz (aks holda ular yo'qolmasin).
  await migrateCommentsFor(slug).catch(() => {});
  await kvHset(commentsKey(slug), comment.id, JSON.stringify(comment));
  const entry: UserCommentEntry = { slug, commentId: comment.id, text: comment.text, createdAt: comment.createdAt };
  await migrateUserCommentsFor(input.userId).catch(() => {});
  await kvHset(userCommentsKey(input.userId), comment.id, JSON.stringify(entry));
  return comment;
}

export async function deleteComment(slug: string, id: string): Promise<void> {
  await migrateCommentsFor(slug).catch(() => {});
  const raw = await kvHget(commentsKey(slug), id);
  await kvHdel(commentsKey(slug), id);
  if (raw) {
    try {
      const removed = JSON.parse(raw) as Comment;
      await migrateUserCommentsFor(removed.userId).catch(() => {});
      await kvHdel(userCommentsKey(removed.userId), id);
    } catch {
      /* buzilgan yozuv */
    }
  }
}

// Bir nechta maqolaning izohlar sonini bitta so'rovda oladi (ro'yxatlar uchun).
export async function getCommentCounts(slugs: string[]): Promise<Record<string, number>> {
  if (slugs.length === 0) return {};
  const lens = await kvHlenMany(slugs.map(commentsKey)).catch(() => slugs.map(() => 0));
  const out: Record<string, number> = {};
  slugs.forEach((slug, i) => {
    out[slug] = lens[i] ?? 0;
  });
  return out;
}
