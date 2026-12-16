"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";
import { addGame, deleteGame, updateGame, type GameStatus } from "@/lib/games";
import { todayTashkent, dateTashkent } from "@/lib/format";
import {
  FOOTBALL_LEAGUES,
  type FetchedGame,
  type LeagueKey,
  type SyncFailReason,
  type SyncResult,
} from "@/lib/sports-api";
import {
  fetchLeagueScorers,
  fetchLeagueSeasonMatches,
  fetchLeagueStandings,
  toLeagueMatch,
} from "@/lib/football-data";
import { saveScorers, saveStandings, setLeagueLogo, upsertMatches } from "@/lib/league-store";
import { upsertGames } from "@/lib/game-sync";
import { fetchBoxingGamesAny, fetchLeagueGamesAny, fetchMmaGamesAny, fetchTennisGamesAny } from "@/lib/game-sources";
import { parseBulkGames } from "@/lib/bulk-games";
import { ensureLeagueLogos, warmTeamLogos } from "@/lib/league-logos";
import { kvSet } from "@/lib/kv";
import { postGamesToTelegram, postLeagueTableToTelegram, type TgGamesResult } from "@/lib/telegram-games";

async function requireAdmin() {
  const ok = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!ok) throw new Error("Ruxsat yo'q");
}

// Forma qaysi kun (Kecha/Bugun/Ertaga) tabida to'ldirilgan bo'lsa, o'sha sanaga yoziladi.
function getDate(formData: FormData): string {
  const d = String(formData.get("date") ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : todayTashkent();
}

export async function addGameAction(formData: FormData) {
  await requireAdmin();
  const date = getDate(formData);
  const s1 = formData.get("score1");
  const s2 = formData.get("score2");
  await addGame(
    {
      category: String(formData.get("category") ?? "boshqa"),
      team1: String(formData.get("team1") ?? "").trim(),
      team2: String(formData.get("team2") ?? "").trim(),
      time: String(formData.get("time") ?? "").trim(),
      status: (String(formData.get("status") ?? "rejalashtirilgan") as GameStatus),
      score1: s1 ? Number(s1) : null,
      score2: s2 ? Number(s2) : null,
    },
    date
  );
  revalidatePath("/admin/oyinlar");
  revalidatePath("/");
}

export async function updateGameAction(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const date = getDate(formData);
  const s1 = formData.get("score1");
  const s2 = formData.get("score2");
  await updateGame(
    id,
    {
      category: String(formData.get("category") ?? "boshqa"),
      team1: String(formData.get("team1") ?? "").trim(),
      team2: String(formData.get("team2") ?? "").trim(),
      time: String(formData.get("time") ?? "").trim(),
      status: (String(formData.get("status") ?? "rejalashtirilgan") as GameStatus),
      score1: s1 ? Number(s1) : null,
      score2: s2 ? Number(s2) : null,
    },
    date
  );
  revalidatePath("/admin/oyinlar");
  revalidatePath("/");
}

export async function deleteGameAction(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const date = getDate(formData);
  await deleteGame(id, date);
  revalidatePath("/admin/oyinlar");
  revalidatePath("/");
}

// API'dan olingan o'yinlarni shu kungi (tab'da tanlangan sana) ro'yxatga qo'shadi/yangilaydi (lib/game-sync.ts).
const syncCategory = upsertGames;

// Sync natijasidan keyin admin sahifasiga natija/xato haqida xabar bilan qaytaradi
// (?sync=ok&league=...&count=... yoki ?sync=err&league=...&reason=...), qaysi tabda
// (Kecha/Bugun/Ertaga) turgan bo'lsa o'sha tabga qaytaradi (?kun=...).
function syncRedirectUrl(leagueKey: string, result: SyncResult, count: number, offset: number): string {
  const params = new URLSearchParams({ league: leagueKey, kun: String(offset) });
  if (result.ok) {
    params.set("sync", "ok");
    params.set("count", String(count));
  } else {
    params.set("sync", "err");
    params.set("reason", result.reason);
    if (result.detail) params.set("detail", result.detail);
  }
  return `/admin/oyinlar?${params.toString()}`;
}

// `offset`: -1 = Kecha, 0 = Bugun, 1 = Ertaga (page.tsx'dagi TABS bilan bir xil) -
// forma tugmasiga .bind(null, key, offset) orqali beriladi, shuning uchun har bir
// sync tab qaysi kun ustida turilgan bo'lsa o'sha kunni API'dan so'raydi.
export async function syncLeagueAction(leagueKey: LeagueKey, offset: number, _formData: FormData) {
  await requireAdmin();
  const date = dateTashkent(offset);
  const def = FOOTBALL_LEAGUES.find((l) => l.key === leagueKey);
  const result: SyncResult = !def
    ? { ok: false, reason: "not_found" }
    : await fetchLeagueGamesAny(def, date);
  const count = result.ok ? await syncCategory("futbol", result.games, date) : 0;
  // Natijalar arxivi: football-data o'yinlari liga sahifasidagi "Natijalar" ro'yxatiga ham yoziladi.
  if (result.ok && def?.footballDataCode) {
    const toStore = result.games.filter((g) => g.extId && g.utcDate).map(toLeagueMatch);
    await upsertMatches(leagueKey, toStore).catch(() => {});
  }
  revalidateTag("kv");
  revalidatePath("/admin/oyinlar");
  revalidatePath("/oyinlar");
  revalidatePath("/");
  redirect(syncRedirectUrl(leagueKey, result, count, offset));
}

// Liga jadvali + butun mavsum natijalarini bir marta yuklaydi (2 ta so'rov). Shundan keyin ular
// bazada saqlanadi va sahifada ko'rinadi; keyingi yangilanishlarni kunlik avtomatik yangilash qiladi.
export async function syncLeagueTablesAction(leagueKey: LeagueKey, offset: number, _formData: FormData) {
  await requireAdmin();
  const def = FOOTBALL_LEAGUES.find((l) => l.key === leagueKey);
  const fail = (reason: SyncFailReason, detail?: string): never => {
    const params = new URLSearchParams({ league: leagueKey, kun: String(offset), sync: "err", reason });
    if (detail) params.set("detail", detail);
    redirect(`/admin/oyinlar?${params.toString()}`);
  };
  if (!def?.footballDataCode) return fail("not_found", "Bu liga uchun jadval manbasi yo'q");

  const st = await fetchLeagueStandings(def);
  if (!st.ok) return fail(st.reason, st.detail);
  await saveStandings(leagueKey, st.tables, st.emblem);

  const mt = await fetchLeagueSeasonMatches(def);
  if (!mt.ok) return fail(mt.reason, mt.detail);
  await upsertMatches(leagueKey, mt.matches);

  // Bombardirlar (3-so'rov). Muvaffaqiyatsiz bo'lsa ham jadval va natijalar saqlanib bo'lgan, shuning uchun xato qilmaymiz.
  const sc = await fetchLeagueScorers(def);
  if (sc.ok) await saveScorers(leagueKey, sc.rows);

  revalidateTag("kv");
  revalidatePath(`/oyinlar/ligalar/${leagueKey}`);
  revalidatePath("/oyinlar/ligalar");
  const params = new URLSearchParams({ league: leagueKey, kun: String(offset), sync: "tables", count: String(mt.matches.length) });
  redirect(`/admin/oyinlar?${params.toString()}`);
}

export async function syncMmaAction(offset: number, _formData: FormData) {
  await requireAdmin();
  const date = dateTashkent(offset);
  const result = await fetchMmaGamesAny(date);
  const count = result.ok ? await syncCategory("mma", result.games, date) : 0;
  revalidatePath("/admin/oyinlar");
  revalidatePath("/oyinlar");
  revalidatePath("/");
  redirect(syncRedirectUrl("mma", result, count, offset));
}

export async function syncTennisAction(offset: number, _formData: FormData) {
  await requireAdmin();
  const date = dateTashkent(offset);
  const result = await fetchTennisGamesAny(date);
  const count = result.ok ? await syncCategory("tennis", result.games, date) : 0;
  revalidatePath("/admin/oyinlar");
  revalidatePath("/oyinlar");
  revalidatePath("/");
  redirect(syncRedirectUrl("tennis", result, count, offset));
}

export async function syncBoxingAction(offset: number, _formData: FormData) {
  await requireAdmin();
  const date = dateTashkent(offset);
  const result = await fetchBoxingGamesAny(date);
  const count = result.ok ? await syncCategory("boks", result.games, date) : 0;
  revalidatePath("/admin/oyinlar");
  revalidatePath("/oyinlar");
  revalidatePath("/");
  redirect(syncRedirectUrl("boks", result, count, offset));
}

export type { SyncFailReason };

// Liga logotipini qo'lda qo'yish (https rasm manzili). Bo'sh qoldirilsa - o'chiriladi va avtomatik logotipga qaytadi.
export async function setLeagueLogoAction(leagueKey: LeagueKey, formData: FormData) {
  await requireAdmin();
  if (!FOOTBALL_LEAGUES.some((l) => l.key === leagueKey)) return;
  const file = formData.get("file");
  if (file instanceof File && file.size > 0) {
    // Kompyuterdan yuklangan rasm: bazada saqlanadi (maqola rasmlari bilan bir xil usul), liga unga havola qiladi.
    const type = file.type === "image/jpeg" ? "jpeg" : file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : null;
    if (!type) redirect(`/admin/oyinlar?logo=format&league=${leagueKey}`);
    if (file.size > 600_000) redirect(`/admin/oyinlar?logo=katta&league=${leagueKey}`);
    const id = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
    try {
      await kvSet(`img:${id}`, JSON.stringify({ type, data: Buffer.from(await file.arrayBuffer()).toString("base64") }));
    } catch {
      redirect(`/admin/oyinlar?logo=xato&league=${leagueKey}`);
    }
    const saved = await setLeagueLogo(leagueKey, `/api/img/${id}`);
    revalidateTag("kv");
    revalidatePath("/oyinlar", "layout");
    redirect(`/admin/oyinlar?logo=${saved ? "ok" : "xato"}&league=${leagueKey}`);
  }
  const url = String(formData.get("url") ?? "");
  const ok = await setLeagueLogo(leagueKey, url);
  revalidateTag("kv");
  revalidatePath("/oyinlar", "layout");
  redirect(`/admin/oyinlar?logo=${ok ? "ok" : "xato"}&league=${leagueKey}`);
}

// Ko'plab o'yinni bir matn sifatida qo'shish (API bermaydigan musobaqalar uchun). Har qator bitta o'yin.
export async function addBulkGamesAction(formData: FormData) {
  await requireAdmin();
  const date = getDate(formData);
  const category = String(formData.get("category") ?? "futbol").slice(0, 40);
  const league = String(formData.get("league") ?? "").trim().slice(0, 80);
  const { games, skipped } = parseBulkGames(String(formData.get("text") ?? "").slice(0, 8000));

  const fetched = games.map((g) => ({
    team1: g.team1,
    team2: g.team2,
    time: g.time,
    score1: g.score1,
    score2: g.score2,
    status: (g.score1 !== null && g.score2 !== null ? "tugadi" : "rejalashtirilgan") as GameStatus,
    ...(league ? { league } : {}),
  }));
  const count = await syncCategory(category, fetched, date);
  revalidateTag("kv");
  revalidatePath("/admin/oyinlar");
  revalidatePath("/oyinlar");
  revalidatePath("/");
  const dayOffset = [-1, 0, 1].find((o) => dateTashkent(o) === date);
  const q = new URLSearchParams({ bulk: String(count), skipped: String(skipped.length) });
  if (dayOffset !== undefined && dayOffset !== 0) q.set("kun", String(dayOffset));
  redirect(`/admin/oyinlar?${q.toString()}`);
}

// Telegram'ga yuborishdan keyin: keshni yangilab, natijani admin sahifasida ko'rsatish uchun qaytaramiz.
// `tab` - admin sahifasida qaysi kun tabida turilgani (natijadan keyin shu tabga qaytariladi).
function finishTelegram(res: TgGamesResult, tab: number, kind: "oyinlar" | "natijalar" | "jadval", sport = "all"): never {
  revalidateTag("kv");
  revalidatePath("/admin/oyinlar");
  revalidatePath("/oyinlar");

  const q = new URLSearchParams({ tg: res.ok ? "ok" : "err", tgsent: String(res.sent) });
  if (tab !== 0) q.set("kun", String(tab));
  if (kind === "natijalar") q.set("tgkind", "natijalar");
  if (sport !== "all") q.set("tgsport", sport);
  if (res.days.length) q.set("tgdays", res.days.map((d) => `${d.date}:${d.games}`).join(","));
  if (res.note) q.set("tgnote", res.note.slice(0, 120));
  if (!res.ok) {
    if (res.reason) q.set("tgreason", res.reason);
    if (res.detail) q.set("tgdetail", res.detail.slice(0, 200));
  }
  redirect(`/admin/oyinlar?${q.toString()}`);
}

// Tanlangan kunlar o'yinlarini (0 = bugun, 1 = ertaga, 2 = 3-kun, 3 = 4-kun) rasm qilib Telegram kanalga yuboradi.
// Yuborishdan oldin o'yinlar manbalardan yangilanadi (lib/telegram-games.ts).
export async function postGamesToTelegramAction(offsets: number[], tab: number, sport: string, _formData: FormData) {
  await requireAdmin();
  finishTelegram(await postGamesToTelegram(offsets, "oyinlar", { sport }), tab, "oyinlar", sport);
}

// Tugagan o'yinlar natijalari rasmi (-1 = kecha, 0 = bugun).
export async function postResultsToTelegramAction(offsets: number[], tab: number, sport: string, _formData: FormData) {
  await requireAdmin();
  finishTelegram(await postGamesToTelegram(offsets, "natijalar", { sport }), tab, "natijalar", sport);
}

// Liga jadvali rasmi: jadval + oxirgi tur natijalari + eng yaxshi to'purarlar va assistentlar.
export async function postLeagueTableToTelegramAction(league: LeagueKey, tab: number, _formData: FormData) {
  await requireAdmin();
  finishTelegram(await postLeagueTableToTelegram(league), tab, "jadval");
}

// Logotipi yo'q ligalar va jamoalar uchun logotiplarni avtomatik qidirib, saqlaydi.
export async function syncLogosAction(tab: number, _formData: FormData) {
  await requireAdmin();
  const [leagues, teams] = await Promise.all([ensureLeagueLogos(), warmTeamLogos()]);
  revalidateTag("kv");
  revalidatePath("/admin/oyinlar");
  revalidatePath("/oyinlar");

  const q = new URLSearchParams({ lg: "ok", lgt: String(teams.teamsFound) });
  if (tab !== 0) q.set("kun", String(tab));
  if (leagues.savedLeagues.length) q.set("lgn", leagues.savedLeagues.join(", ").slice(0, 160));
  if (leagues.missingLeagues.length) q.set("lgm", leagues.missingLeagues.join(", ").slice(0, 160));
  if (teams.teamsMissing.length) q.set("lgx", teams.teamsMissing.slice(0, 8).join(", ").slice(0, 160));
  redirect(`/admin/oyinlar?${q.toString()}`);
}
