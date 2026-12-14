"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath, revalidateTag } from "next/cache";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";
import { deleteArticle, getStoredArticle, saveArticle, setDraft, type Kind, type Media } from "@/lib/articles";
import { getCategory } from "@/lib/config";
import { NOT_CONFIGURED } from "@/lib/kv";
import { todayTashkent } from "@/lib/format";
import { postArticleToTelegram, type TelegramResult } from "@/lib/telegram";

export type FormState = { error: string | null };

async function requireAdmin() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!(await verifySession(token))) redirect("/admin/login");
}

function refreshSite() {
  revalidateTag("kv");
  revalidatePath("/", "layout");
}

function friendly(e: unknown): string {
  if (e instanceof Error && e.message === NOT_CONFIGURED) {
    return "Ma'lumotlar bazasi ulanmagan. README'dagi \"Upstash Redis ulash\" qadamini bajaring.";
  }
  return "Saqlashda xatolik yuz berdi. Birozdan keyin qayta urinib ko'ring.";
}

/* ---------- Chiqish ---------- */
// Kirish endi faqat Google orqali: app/api/auth/google/route.ts va .../callback/route.ts

export async function logoutAction() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/admin/login");
}

/* ---------- Maqolalar ---------- */

function text(fd: FormData, name: string, max: number) {
  return String(fd.get(name) ?? "").trim().slice(0, max);
}

export async function saveArticleAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();

  const title = text(formData, "title", 160);
  const excerpt = text(formData, "excerpt", 300);
  const content = String(formData.get("content") ?? "").trim().slice(0, 100_000);
  const category = getCategory(text(formData, "category", 40))?.slug;
  const kind: Kind = text(formData, "kind", 20) === "yangilik" ? "yangilik" : "maqola";
  const image = text(formData, "image", 300);
  const dateRaw = text(formData, "date", 10);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(dateRaw) ? dateRaw : todayTashkent();
  const slug = text(formData, "slug", 90) || undefined;
  const mediaRaw = text(formData, "media", 10);
  const media: Media = mediaRaw === "video" || mediaRaw === "photo" ? mediaRaw : "none";
  const videoUrl = media === "video" ? text(formData, "videoUrl", 300) : "";

  if (!title) return { error: "Sarlavha yozing." };
  if (!category) return { error: "Sport bo'limini tanlang." };
  if (!content) return { error: "Maqola matnini yozing." };
  if (image && !/^(\/api\/img\/[a-z0-9]+|https?:\/\/\S+)$/.test(image)) {
    return { error: "Rasm manzili noto'g'ri." };
  }

  const tags = text(formData, "tags", 300)
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 10);

  let savedSlug = slug ?? "";
  try {
    savedSlug = await saveArticle({
      slug,
      title,
      excerpt,
      content,
      category,
      kind,
      image,
      date,
      author: text(formData, "author", 80) || "Tahririyat",
      featured: formData.get("featured") === "on",
      draft: formData.get("draft") === "on",
      tags,
      media,
      videoUrl,
    });
  } catch (e) {
    return { error: friendly(e) };
  }

  refreshSite();

  // Telegram kanalga yuborish (belgilangan bo'lsa va maqola qoralama bo'lmasa). Xato bo'lsa ham maqola saqlangan.
  let tg = "";
  if (formData.get("telegram") === "on" && formData.get("draft") !== "on") {
    const r = await postArticleToTelegram({ slug: savedSlug, title, excerpt, image, category, tags });
    tg = telegramQuery(r);
  }
  redirect(`/admin?ok=saqlandi${tg ? `&${tg}` : ""}`);
}

function telegramStatus(r: TelegramResult): string {
  if (r.ok) return "yuborildi";
  return r.reason === "already_posted" ? "oldin" : r.reason === "not_configured" ? "sozlanmagan" : "xato";
}

// "tg=xato&tgd=<Telegram xato matni>" - sabab admin sahifasida ko'rinadi
function telegramQuery(r: TelegramResult): string {
  const status = telegramStatus(r);
  const detail = !r.ok && r.detail ? `&tgd=${encodeURIComponent(r.detail.slice(0, 160))}` : "";
  return `tg=${status}${detail}`;
}

// Ro'yxatdagi "Telegramga yuborish" tugmasi (qayta yuborish ham shu yerdan)
export async function sendToTelegramAction(formData: FormData) {
  await requireAdmin();
  const slug = text(formData, "slug", 90);
  const a = slug ? await getStoredArticle(slug) : null;
  if (!a || a.draft) redirect("/admin?ok=xato");
  const r = await postArticleToTelegram(
    { slug: a.slug, title: a.title, excerpt: a.excerpt, image: a.image, category: a.category, tags: a.tags },
    formData.get("force") === "1"
  );
  redirect(`/admin?ok=yangilandi&${telegramQuery(r)}`);
}

export async function deleteArticleAction(formData: FormData) {
  await requireAdmin();
  const slug = text(formData, "slug", 90);
  if (slug) {
    try {
      await deleteArticle(slug);
    } catch {
      redirect("/admin?ok=xato");
    }
    refreshSite();
  }
  redirect("/admin?ok=ochirildi");
}

export async function toggleDraftAction(formData: FormData) {
  await requireAdmin();
  const slug = text(formData, "slug", 90);
  const a = slug ? await getStoredArticle(slug) : null;
  if (a) {
    try {
      await setDraft(slug, !a.draft);
    } catch {
      redirect("/admin?ok=xato");
    }
    refreshSite();
  }
  redirect("/admin?ok=yangilandi");
}
