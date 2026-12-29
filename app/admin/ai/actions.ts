"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { type AiKind, createDraft, deleteDraft, getAiConfig, publishDraft, saveAiConfig, setDraftPhoto, uploadDraftPhoto } from "@/lib/ai-post";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";

async function run(job: () => Promise<unknown>, ok: string) {
  if (!(await verifySession((await cookies()).get(SESSION_COOKIE)?.value))) redirect("/admin/login");
  let msg = ok;
  try {
    await job();
  } catch (e) {
    msg = e instanceof Error ? e.message : "Xato yuz berdi";
  }
  redirect(`/admin/ai?msg=${encodeURIComponent(msg)}`);
}

export async function createAction(kind: AiKind) {
  await run(() => createDraft(kind), "Qoralama tayyor");
}
export async function sendAction(f: FormData) {
  const s = (k: string) => String(f.get(k) ?? "").trim();
  await run(() => publishDraft({ title: s("title"), excerpt: s("excerpt"), content: s("content") }), "Telegram'ga yuborildi");
}
export async function removeAction() {
  await run(deleteDraft, "Qoralama o'chirildi");
}
export async function limitAction(f: FormData) {
  await run(async () => saveAiConfig({ ...(await getAiConfig()), limit: Number(f.get("limit")) }), "Limit saqlandi");
}
export async function autoAction() {
  await run(async () => {
    const c = await getAiConfig();
    await saveAiConfig({ ...c, auto: !c.auto });
  }, "Rejim o'zgartirildi");
}
export async function photoAction(f: FormData) {
  await run(() => setDraftPhoto(String(f.get("url") ?? "").trim(), String(f.get("credit") ?? "").trim()), "Rasm almashtirildi");
}
export async function uploadAction(f: FormData) {
  await run(() => uploadDraftPhoto(f.get("file") as File, String(f.get("credit") ?? "").trim()), "Rasm yuklandi");
}
