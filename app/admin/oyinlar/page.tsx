import type { Metadata } from "next";
import Link from "next/link";
import { categories } from "@/lib/config";

// Saytda faqat futbol o'yinlari bor
const gameCategories = categories.filter((c) => c.slug === "futbol");
import { getGames, type Game } from "@/lib/games";
import { dateTashkent, formatDate } from "@/lib/format";
import { addBulkGamesAction, addGameAction, deleteGameAction, postGamesToTelegramAction, postLeagueTableToTelegramAction, postResultsToTelegramAction, syncLeagueAction, syncLogosAction, runArticlesNowAction, toggleAutoAction, setLeagueLogoAction, syncLeagueTablesAction, updateGameAction } from "./actions";
import { getTeamLogos } from "@/lib/team-logo";
import { FOOTBALL_LEAGUES } from "@/lib/sports-api";
import { kvMode } from "@/lib/kv";
import { getAutoSyncStatus } from "@/lib/auto-sync";
import { getLeagueLogos } from "@/lib/league-store";
import LeagueBadge from "@/components/LeagueBadge";
import { getLastArticleRun } from "@/lib/auto-article";
import { envForced, isOn } from "@/lib/auto-config";
import { telegramConfigured, telegramHint } from "@/lib/telegram";
import { channelLink } from "@/lib/telegram-games";
import { gamesTitle, offsetOf } from "@/lib/games-image";
import { tableLeagues } from "@/lib/standings-image";

const SYNC_REASON_LABEL: Record<string, string> = {
  no_key: "API kaliti sozlanmagan. Vercel → Settings → Environment Variables'ga qo'shing va qayta deploy qiling.",
  http_error:
    "API xato qaytardi: kalit noto'g'ri bo'lishi yoki shu sport/liga uchun obuna faollashtirilmagan bo'lishi mumkin.",
  rate_limited: "Juda ko'p so'rov yuborildi (daqiqalik limit). Bir daqiqa kutib, qayta urinib ko'ring.",
  network_error: "Tarmoq xatosi yuz berdi. Birozdan keyin qayta urinib ko'ring.",
  not_found: "Bu turnir uchun ma'lumot topilmadi.",
};

function TeamLogo({ src }: { src: string | null }) {
  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" width={28} height={28} className="shrink-0 rounded-full border border-line object-contain" />;
}

const inputCls = "w-full rounded border border-line bg-surface px-2.5 py-2 text-sm";
const selectCls = inputCls;
const labelCls = "mb-1 block text-xs font-semibold text-muted";

export const metadata: Metadata = { title: "O'yinlarni boshqarish" };
export const dynamic = "force-dynamic";
export const maxDuration = 60; // Telegram'ga yuborish: o'yinlarni yangilash + rasm chizish + yuklash

const STATUS_LABEL: Record<string, string> = {
  rejalashtirilgan: "hali boshlanmadi",
  jonli: "jonli",
  tugadi: "tugadi",
};

const TABS = [
  { offset: -1, label: "Kecha" },
  { offset: 0, label: "Bugun" },
  { offset: 1, label: "Ertaga" },
];

const LEAGUE_LABELS: Record<string, string> = {
  ...Object.fromEntries(FOOTBALL_LEAGUES.map((l) => [l.key, l.label])),
  mma: "MMA",
  tennis: "Tennis",
  boks: "Boks",
};

type Props = {
  searchParams: Promise<{ kun?: string; sync?: string; league?: string; logo?: string; count?: string; reason?: string; detail?: string; bulk?: string; skipped?: string; tg?: string; tgsent?: string; tgdays?: string; tgreason?: string; tgdetail?: string; tgkind?: string; tgnote?: string; tgsport?: string; aa?: string; aan?: string; aap?: string; aac?: string; aat?: string; aas?: string; aae?: string; lg?: string; lgn?: string; lgm?: string; lgt?: string; lgx?: string }>;
};

export default async function GameCenterPage({ searchParams }: Props) {
  const sp = await searchParams;
  const offset = TABS.some((t) => String(t.offset) === sp.kun) ? Number(sp.kun) : 0;
  const date = dateTashkent(offset);
  const games = await getGames(date);
  const logos = await getTeamLogos(games.flatMap((g) => [g.team1, g.team2])).catch(() => ({} as Record<string, string | null>));

  const dbMode = kvMode();
  const leagueLogos = await getLeagueLogos().catch(() => ({} as Record<string, string>));
  const auto = await getAutoSyncStatus();
  const at = (ms?: number) =>
    ms
      ? new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tashkent", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(ms))
      : "hali ishlamagan";
  const autoRows = [
    { name: "Futbol o'yinlari va hisob (football-data.org)", when: at(auto.fd), rule: "o'yin vaqtida har 3 daqiqada, aks holda 15 daqiqada" },
    { name: "Liga jadvallari", when: at(auto.st), rule: "har liga uchun 6 soatda" },
    { name: "Bombardirlar", when: at(auto.sc), rule: "har liga uchun 12 soatda" },
    { name: "Superliga, kuboklar, terma, yoshlar jadvali (ESPN, TheSportsDB)", when: at(auto.tt), rule: "har 6 soatda" },
    { name: "Superliga, kuboklar, terma, yoshlar o'yinlari (ESPN, TheSportsDB)", when: at(auto.tsdb), rule: "har 30 daqiqada" },
  ];
  const sources = [
    {
      name: "football-data.org",
      covers: "Premier Liga, La Liga, Seriya A, Bundesliga, Ligue 1, Chempionlar Ligasi, Chempionship, Eredivisie, Primeira Liga, Brasileirao, Jahon va Yevropa chempionati",
      ok: Boolean(process.env.FOOTBALL_DATA_TOKEN),
      status: process.env.FOOTBALL_DATA_TOKEN ? "ulangan" : "FOOTBALL_DATA_TOKEN yo'q",
    },
    {
      name: "ESPN (kalitsiz)",
      covers: "Superliga, Yevropa va Konferensiya ligasi, AFC kuboklari, Millatlar ligasi, saralash, olimpiada, U-20, Turkiya, Saudiya, MLS; gollar (avto-maqola uchun). Avval site.web.api.espn.com sinaladi (Vercel'da ishlaydi), keyin eski manzil",
      ok: true,
      status: "kalit shart emas (3 ta variant ketma-ket sinaladi)",
    },
    {
      name: "TheSportsDB",
      covers: "Zaxira manba: O'zbekiston Superligasi, Yevropa Ligasi; jamoa va liga logotiplari",
      ok: true,
      status: process.env.THESPORTSDB_KEY ? "shaxsiy kalit bilan" : "ochiq test kaliti (123) bilan",
    },
    {
      name: "Upstash Redis",
      covers: "Maqolalar, izohlar, foydalanuvchilar va saqlangan o'yinlar ombori",
      ok: dbMode === "redis",
      status: dbMode === "redis" ? "ulangan" : dbMode === "file" ? "lokal fayl rejimi" : "ulanmagan",
    },
  ];

  const syncLeagueLabel = sp.league ? LEAGUE_LABELS[sp.league] ?? sp.league : null;
  const tgDays = (sp.tgdays ?? "")
    .split(",")
    .map((x) => x.split(":"))
    .filter(([d]) => /^\d{4}-\d{2}-\d{2}$/.test(d ?? ""))
    .map(([date, games]) => ({ date, games: Number(games) || 0, title: gamesTitle(offsetOf(date), date, sp.tgkind === "natijalar" ? "natijalar" : "oyinlar", sp.tgsport ?? "all") }));
  const tgOk = telegramConfigured();
  const flags = {
    articles: await isOn("articles").catch(() => true),
    results: await isOn("results").catch(() => true),
    lineups: await isOn("lineups").catch(() => true),
  };
  const aaLast = await getLastArticleRun();
  const tgLink = channelLink();

  return (
    <div>
      <header className="mb-8 border-b border-line pb-6">
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">O'yinlar markazi</h1>
        <p className="mt-2 text-muted">{formatDate(date)}</p>
      </header>

      <section aria-labelledby="manbalar" className="mb-8 rounded border border-line bg-surface p-4">
        <h2 id="manbalar" className="mb-3 text-sm font-extrabold uppercase tracking-wide text-muted">
          O'yin ma'lumotlari manbalari{" "}
          <Link href="/admin/diagnostika" className="ml-2 text-xs font-bold normal-case tracking-normal text-accent underline underline-offset-4">
            Manbalarni tekshirish →
          </Link>
        </h2>
        <ul className="space-y-2 text-sm">
          {sources.map((src) => (
            <li key={src.name} className="flex flex-wrap items-start gap-x-3 gap-y-1">
              <span
                className={`mt-0.5 inline-block h-2.5 w-2.5 shrink-0 rounded-full ${src.ok ? "bg-[#1B8A4B]" : "bg-[#C93B3B]"}`}
                aria-hidden="true"
              />
              <span className="min-w-[11rem] font-bold">{src.name}</span>
              <span className="flex-1 text-muted">
                {src.covers}
                <span className={`ml-2 font-semibold ${src.ok ? "text-[#1B8A4B]" : "text-[#C93B3B]"}`}>{src.status}</span>
              </span>
            </li>
          ))}
        </ul>

        <h3 className="mb-2 mt-5 text-sm font-extrabold uppercase tracking-wide text-muted">Avtomatik yangilanish</h3>
        <p className="mb-2 text-xs text-muted">
          Tugmalarni bosish shart emas: tashrifchi o'yinlar sahifasini ochganda eskirgan ma'lumotlar o'zi yangilanadi.
          Oxirgi yangilanish (Toshkent vaqti):
        </p>
        <ul className="space-y-1 text-sm">
          {autoRows.map((r) => (
            <li key={r.name} className="flex flex-wrap gap-x-3">
              <span className="min-w-[17rem] font-semibold">{r.name}</span>
              <span className="text-muted">{r.when} · {r.rule}</span>
            </li>
          ))}
        </ul>
      </section>

      {sp.logo === "ok" && (
        <div className="mb-6 rounded border border-[#1B8A4B] bg-[#1B8A4B]/10 px-4 py-3 text-sm font-semibold text-[#1B8A4B]">Liga logotipi saqlandi.</div>
      )}
      {sp.logo === "format" && (
        <div className="mb-6 rounded border border-[#C93B3B] bg-[#C93B3B]/10 px-4 py-3 text-sm font-semibold text-[#C93B3B]">Faqat PNG, JPG yoki WebP rasm yuklash mumkin.</div>
      )}
      {sp.logo === "katta" && (
        <div className="mb-6 rounded border border-[#C93B3B] bg-[#C93B3B]/10 px-4 py-3 text-sm font-semibold text-[#C93B3B]">Rasm juda katta (600 KB dan oshmasin). Kichikroq PNG yuklang.</div>
      )}
      {sp.logo === "xato" && (
        <div className="mb-6 rounded border border-[#C93B3B] bg-[#C93B3B]/10 px-4 py-3 text-sm font-semibold text-[#C93B3B]">
          Logotip saqlanmadi. Havola https:// bilan boshlanishi kerak (yoki rasm faylini yuklang).
        </div>
      )}

      {sp.lg === "ok" && (
        <div className="mb-6 rounded border border-[#1B8A4B] bg-[#1B8A4B]/10 px-4 py-3 text-sm font-semibold text-[#1B8A4B]">
          <p>Logotiplar tekshirildi.</p>
          <ul className="mt-1 font-normal">
            {sp.lgn && <li>Liga logotipi topildi: {sp.lgn}</li>}
            {sp.lgt && <li>Jamoa logotiplari topildi: {sp.lgt} ta</li>}
            {sp.lgm && <li className="text-[#A16207]">Liga logotipi topilmadi: {sp.lgm}. Quyidagi «Liga logotiplari» bo'limida havola kiritishingiz mumkin.</li>}
            {sp.lgx && <li className="text-[#A16207]">Logotipi topilmagan jamoalar: {sp.lgx}</li>}
            {!sp.lgn && !sp.lgm && !sp.lgx && <li>Yangi qo'shiladigan logotip yo'q: hammasi joyida.</li>}
          </ul>
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form action={syncLogosAction.bind(null, offset)}>
          <button type="submit" className="rounded border border-line bg-bg px-3.5 py-2 text-sm font-semibold hover:bg-line">
            🖼 Logotiplarni avtomatik yuklash
          </button>
        </form>
        <p className="text-xs text-muted">Logotipi yo'q ligalar va kecha/bugun/ertangi o'yinlardagi jamoalar uchun logotip qidiriladi.</p>
      </div>

      <details className="mb-8 rounded border border-line bg-surface">
        <summary className="cursor-pointer px-4 py-3 text-sm font-bold">Liga logotiplari (ixtiyoriy)</summary>
        <div className="space-y-3 border-t border-line p-4">
          <p className="text-xs text-muted">
            Logotiplar football-data.org, ESPN va TheSportsDB'dan avtomatik olinadi (yuqoridagi tugma bilan darrov
            yuklash mumkin). O'zingizning rasmingizni qo'ymoqchi bo'lsangiz (yoki avtomatik topilmagan liga uchun),
            shaffof fonli rasmning https:// havolasini kiriting yoki kompyuterdan PNG/JPG/WebP fayl tanlang (600 KB gacha). Ikkalasini bo'sh qoldirib saqlasangiz, avtomatik logotipga qaytadi.
          </p>
          {FOOTBALL_LEAGUES.map((l) => (
            <form key={l.key} action={setLeagueLogoAction.bind(null, l.key)} className="flex flex-wrap items-center gap-3">
              <LeagueBadge short={l.short} color={l.color} logo={leagueLogos[l.key]} size="md" />
              <span className="w-44 text-sm font-semibold">{l.label}</span>
              <input
                name="url"
                type="url"
                placeholder="https://.../logo.png"
                className="min-w-[14rem] flex-1 rounded border border-line bg-bg px-3 py-2 text-sm"
              />
              <input name="file" type="file" accept="image/png,image/jpeg,image/webp" className="max-w-[13rem] text-xs text-muted" />
              <button type="submit" className="rounded border border-line bg-bg px-3.5 py-2 text-sm font-semibold hover:bg-line">
                Saqlash
              </button>
            </form>
          ))}
        </div>
      </details>

      <div className="mb-8 flex gap-2 border-b border-line">
        {TABS.map((t) => {
          const active = t.offset === offset;
          const href = t.offset === 0 ? "/admin/oyinlar" : `/admin/oyinlar?kun=${t.offset}`;
          return (
            <Link
              key={t.offset}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`border-b-[3px] px-4 py-2.5 text-sm font-semibold ${
                active ? "border-hl text-ink" : "border-transparent text-muted hover:text-ink"
              }`}
            >
              {t.label}
            </Link>
          );
        })}
      </div>

      {sp.tg === "ok" && (
        <div className="mb-6 rounded border border-[#1B8A4B] bg-[#1B8A4B]/10 px-4 py-3 text-sm font-semibold text-[#1B8A4B]">
          <p>Telegram kanalga {sp.tgsent} ta rasm yuborildi.{sp.tgnote ? ` ${sp.tgnote}.` : ""}</p>
          {tgDays.length > 0 && (
            <ul className="mt-1 font-normal">
              {tgDays.map((d) => (
                <li key={d.date}>
                  {d.title}: {d.games > 0 ? `${d.games} ta o'yin` : "o'yin yo'q, yuborilmadi"}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {sp.tg === "err" && (
        <div className="mb-6 rounded border border-[#C93B3B] bg-[#C93B3B]/10 px-4 py-3 text-sm font-semibold text-[#C93B3B]">
          <p>
            Telegram'ga yuborilmadi{sp.tgnote ? ` (${sp.tgnote})` : ""}{Number(sp.tgsent) > 0 ? ` (${sp.tgsent} ta rasm yuborilgan edi)` : ""}.{" "}
            {sp.tgreason === "not_configured"
              ? "TELEGRAM_BOT_TOKEN va TELEGRAM_CHANNEL_ID Vercel'da sozlanmagan."
              : sp.tgdetail?.startsWith("Jadval")
              ? "Jadval ma'lumoti hali yo'q yoki manba javob bermadi. Birozdan keyin qayta urinib ko'ring."
              : telegramHint(sp.tgdetail)}
          </p>
          {sp.tgdetail && <p className="mt-1 font-normal opacity-90">Telegram xabari: "{sp.tgdetail}"</p>}
        </div>
      )}
      {sp.sync === "ok" && (
        <div className="mb-6 rounded border border-[#1B8A4B] bg-[#1B8A4B]/10 px-4 py-3 text-sm font-semibold text-[#1B8A4B]">
          {syncLeagueLabel}: {sp.count === "0" ? `${formatDate(date)} uchun o'yin topilmadi.` : `${sp.count} ta o'yin yuklandi/yangilandi.`}
        </div>
      )}
      {sp.bulk !== undefined && (
        <div className="mb-6 rounded border border-[#1B8A4B] bg-[#1B8A4B]/10 px-4 py-3 text-sm font-semibold text-[#1B8A4B]">
          {sp.bulk} ta o'yin qo'shildi/yangilandi.
          {Number(sp.skipped) > 0 && (
            <span className="ml-2 font-normal text-[#C93B3B]">
              {sp.skipped} ta qator tushunilmadi (ko'rinishi «Jamoa 1 - Jamoa 2» bo'lishi kerak).
            </span>
          )}
        </div>
      )}
      {sp.sync === "tables" && (
        <div className="mb-6 rounded border border-[#1B8A4B] bg-[#1B8A4B]/10 px-4 py-3 text-sm font-semibold text-[#1B8A4B]">
          {syncLeagueLabel}: jadval va mavsum natijalari saqlandi ({sp.count} ta o'yin).
        </div>
      )}
      {sp.sync === "err" && (
        <div className="mb-6 rounded border border-[#C93B3B] bg-[#C93B3B]/10 px-4 py-3 text-sm font-semibold text-[#C93B3B]">
          <p>
            {syncLeagueLabel} yuklanmadi: {SYNC_REASON_LABEL[sp.reason ?? ""] ?? "Noma'lum xatolik."}
          </p>
          {sp.detail && <p className="mt-1 font-normal opacity-90">API xabari: "{sp.detail}"</p>}
        </div>
      )}

      <div className="mb-6">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
          Jadval va mavsum natijalari (bir marta bosing, bazada saqlanadi)
        </p>
        <div className="flex flex-wrap gap-2">
          {FOOTBALL_LEAGUES.filter((l) => l.footballDataCode).map((l) => (
            <form key={l.key} action={syncLeagueTablesAction.bind(null, l.key, offset)}>
              <button
                type="submit"
                className="rounded border border-line bg-bg px-3.5 py-2 text-sm font-semibold hover:bg-line"
              >
                📊 {l.label}
              </button>
            </form>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted">
          Daqiqasiga 10 ta so'rov limiti bor: har tugma 3 ta so'rov ishlatadi (jadval, natijalar, bombardirlar), shuning uchun 3 tadan keyin 1 daqiqa kuting.
        </p>
      </div>

      <div className="mb-6">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
          Qo'lda yuklash ({formatDate(date)})
        </p>
        <div className="flex flex-wrap gap-2">
          {FOOTBALL_LEAGUES.map((l) => (
            <form key={l.key} action={syncLeagueAction.bind(null, l.key, offset)}>
              <button
                type="submit"
                className="rounded border border-line bg-bg px-3.5 py-2 text-sm font-semibold hover:bg-line"
              >
                ⚽ {l.label}
              </button>
            </form>
          ))}
        </div>
      </div>

      {sp.aa === "ok" && (
        <div className="mb-6 rounded border border-[#1B8A4B] bg-[#1B8A4B]/10 px-4 py-3 text-sm font-semibold text-[#1B8A4B]">
          <p>{sp.aan} ta maqola saytga chiqarildi, {sp.aap ?? 0} ta natija xabari Telegram'ga yuborildi.</p>
          {sp.aat && <p className="mt-1 font-normal">{sp.aat}</p>}
          {sp.aae && <p className="mt-1 font-normal text-[#A16207]">Xatolar: {sp.aae}</p>}
        </div>
      )}
      {sp.aa === "none" && (
        <div className="mb-6 rounded border border-line bg-surface px-4 py-3 text-sm">
          Yangi maqola yaratilmadi{sp.aas ? ` (${sp.aas})` : ""}. Tekshirilgan tugagan o'yinlar: {sp.aac ?? 0} ta. Hamma o'yin uchun maqola allaqachon bor yoki
          gol urganlar ma'lumoti hali yangilanmagan bo'lishi mumkin.
        </div>
      )}
      {sp.aa === "err" && (
        <div className="mb-6 rounded border border-[#C93B3B] bg-[#C93B3B]/10 px-4 py-3 text-sm font-semibold text-[#C93B3B]">
          Maqola yaratishda xatolik: {sp.aae ?? "noma'lum"}
        </div>
      )}
      {(sp.aa === "on" || sp.aa === "off") && (
        <div className="mb-6 rounded border border-line bg-surface px-4 py-3 text-sm font-semibold">
          Avto-maqolalar {sp.aa === "on" ? "yoqildi" : "o'chirildi"}.
        </div>
      )}

      <section className="mb-8 rounded border border-line bg-surface p-4">
        <h2 className="mb-1 text-lg font-extrabold tracking-tight">Avtomatik xabarlar</h2>
        <p className="mb-3 text-xs text-muted">
          Sayt o'zi ishlaydi: o'yin tugagach saytga maqola yozadi, Telegram kanalga natija xabarini (o'yin rasmi, sarlavha, gol urganlar)
          yuboradi; o'yin boshlanishidan oldin asosiy tarkiblarni yuboradi. Ma'lumot ESPN'dan olinadi, matnga faqat aniq ma'lumot yoziladi.
          Telegram xabarlari uchun TELEGRAM_BOT_TOKEN va TELEGRAM_CHANNEL_ID kerak{tgOk ? " (sozlangan)" : " (hozircha sozlanmagan)"}.
        </p>
        <ul className="mb-3 space-y-2">
          {(
            [
              { flag: "articles", title: "O'yin maqolalari (saytga)", note: "kuniga 12 tagacha" },
              { flag: "results", title: "Natija xabarlari (Telegram)", note: "o'yin tugagach, kuniga 25 tagacha" },
              { flag: "lineups", title: "Asosiy tarkiblar (Telegram)", note: "o'yindan ~1 soat oldin, kuniga 12 tagacha" },
            ] as const
          ).map((f) => (
            <li key={f.flag} className="flex flex-wrap items-center gap-3">
              <span className={`w-24 rounded-full px-3 py-1 text-center text-xs font-bold ${flags[f.flag] ? "bg-[#1B8A4B]/15 text-[#1B8A4B]" : "bg-[#C93B3B]/15 text-[#C93B3B]"}`}>
                {flags[f.flag] ? "Yoqilgan" : "O'chirilgan"}
              </span>
              <span className="text-sm font-semibold">{f.title}</span>
              <span className="text-xs text-muted">{f.note}</span>
              {envForced(f.flag) ? (
                <span className="text-xs text-[#A16207]">Vercel o'zgaruvchisi bilan o'chirilgan</span>
              ) : (
                <form action={toggleAutoAction.bind(null, f.flag, !flags[f.flag], offset)}>
                  <button type="submit" className="rounded border border-line bg-bg px-3 py-1 text-xs font-semibold hover:bg-line">
                    {flags[f.flag] ? "O'chirish" : "Yoqish"}
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-3">
          <form action={runArticlesNowAction.bind(null, offset)}>
            <button type="submit" className="rounded bg-ink px-3.5 py-2 text-sm font-bold text-bg">
              📰 Hozir tekshirish
            </button>
          </form>
          {aaLast && (
            <span className="text-xs text-muted">
              Oxirgi tekshiruv: {at(aaLast.at)} · {aaLast.created} ta maqola · {aaLast.posted ?? 0} ta Telegram xabari{aaLast.skipped ? ` · ${aaLast.skipped}` : ""}
            </span>
          )}
        </div>
        <p className="mt-3 text-xs text-muted">
          Hech kim saytga kirmasa ham yangilanib turishi uchun tashqi chaqiruv kerak: cron-job.org (yoki UptimeRobot) ga har 5 daqiqada
          <code className="mx-1 rounded bg-bg px-1">/api/cron/tezkor</code>
          manzilini qo'shing (README'da yozilgan).
        </p>
      </section>

      <section className="mb-8 rounded border border-line bg-surface p-4">
        <h2 className="mb-1 text-lg font-extrabold tracking-tight">Telegram kanalga rasm yuborish</h2>
        <p className="mb-3 text-xs text-muted">
          Uch xil rasm: o'yinlar jadvali, natijalar va liga jadvali (to'purarlar, assistentlar bilan). Rasmda sayt logotipi va kanal
          havolasi, izohda sarlavha hamda sayt va kanal linklari bo'ladi. Yuborishdan oldin ma'lumotlar manbalardan avtomatik
          yangilanadi (bir necha soniya davom etadi). O'yini yo'q kun yuborilmaydi.
        </p>
        {!tgOk && (
          <p className="mb-3 rounded border border-[#C93B3B] bg-[#C93B3B]/10 px-3 py-2 text-sm font-semibold text-[#C93B3B]">
            Telegram sozlanmagan: Vercel'da TELEGRAM_BOT_TOKEN va TELEGRAM_CHANNEL_ID qo'shing.
          </p>
        )}
        {tgOk && !tgLink && (
          <p className="mb-3 text-xs font-semibold text-[#A16207]">
            Kanal havolasi aniqlanmadi, rasmda ko'rinmaydi. Kanal ID raqamli bo'lsa, Vercel'ga TELEGRAM_CHANNEL_LINK=https://t.me/kanal_nomi qo'shing.
          </p>
        )}
        <h3 className="mb-2 mt-1 text-sm font-extrabold">1. Futbol o'yinlari jadvali</h3>
        <div className="flex flex-wrap gap-2">
          {[
            { offsets: [0], label: "Bugun" },
            { offsets: [1], label: "Ertaga" },
            { offsets: [2], label: `3-kun (${formatDate(dateTashkent(2)).replace(/\s\d{4}$/, "")})` },
            { offsets: [3], label: `4-kun (${formatDate(dateTashkent(3)).replace(/\s\d{4}$/, "")})` },
          ].map((b) => (
            <form key={b.label} action={postGamesToTelegramAction.bind(null, b.offsets, offset, "futbol")}>
              <button
                type="submit"
                disabled={!tgOk}
                className="rounded border border-line bg-bg px-3.5 py-2 text-sm font-semibold hover:bg-line disabled:cursor-not-allowed disabled:opacity-50"
              >
                ✈️ {b.label}
              </button>
            </form>
          ))}
          <form action={postGamesToTelegramAction.bind(null, [0, 1, 2, 3], offset, "futbol")}>
            <button
              type="submit"
              disabled={!tgOk}
              className="rounded bg-ink px-3.5 py-2 text-sm font-bold text-bg disabled:cursor-not-allowed disabled:opacity-50"
            >
              ✈️ Hammasini yuborish (4 kun)
            </button>
          </form>
        </div>

        <h3 className="mb-2 mt-5 text-sm font-extrabold">2. Futbol natijalari (faqat tugagan o'yinlar)</h3>
        <div className="flex flex-wrap gap-2">
          {[
            { offsets: [-1], label: "Kechagi natijalar" },
            { offsets: [0], label: "Bugungi natijalar" },
          ].map((b) => (
            <form key={b.label} action={postResultsToTelegramAction.bind(null, b.offsets, offset, "futbol")}>
              <button
                type="submit"
                disabled={!tgOk}
                className="rounded border border-line bg-bg px-3.5 py-2 text-sm font-semibold hover:bg-line disabled:cursor-not-allowed disabled:opacity-50"
              >
                ✈️ {b.label}
              </button>
            </form>
          ))}
        </div>

        <h3 className="mb-2 mt-5 text-sm font-extrabold">3. Liga jadvali (jadval, oxirgi tur natijalari, to'purarlar, assistentlar)</h3>
        <div className="flex flex-wrap gap-2">
          {tableLeagues().map((l) => (
            <form key={l.key} action={postLeagueTableToTelegramAction.bind(null, l.key, offset)}>
              <button
                type="submit"
                disabled={!tgOk}
                className="rounded border border-line bg-bg px-3.5 py-2 text-sm font-semibold hover:bg-line disabled:cursor-not-allowed disabled:opacity-50"
              >
                ✈️ {l.label}
              </button>
            </form>
          ))}
        </div>

        <p className="mt-4 text-xs text-muted">
          Oldindan ko'rish (Telegram'ga yubormasdan):{" "}
          {[
            { href: "/api/admin/oyinlar-rasm?kun=0&sport=futbol", label: "bugungi o'yinlar" },
            { href: "/api/admin/oyinlar-rasm?kun=1&sport=futbol", label: "ertangi o'yinlar" },
            { href: "/api/admin/oyinlar-rasm?tur=natijalar&kun=-1&sport=futbol", label: "kechagi natijalar" },
            { href: "/api/admin/oyinlar-rasm?tur=natijalar&kun=0&sport=futbol", label: "bugungi natijalar" },
            ...tableLeagues().map((l) => ({ href: `/api/admin/oyinlar-rasm?tur=jadval&liga=${l.key}`, label: `${l.short} jadvali` })),
          ].map((l) => (
            <a
              key={l.href}
              href={l.href}
              target="_blank"
              rel="noreferrer"
              className="mr-3 inline-block font-semibold text-accent underline underline-offset-4"
            >
              {l.label}
            </a>
          ))}
        </p>
      </section>

      <section className="mb-10 rounded border border-line bg-surface p-4">
        <h2 className="mb-3 text-lg font-extrabold tracking-tight">
          Yangi o'yin qo'shish <span className="font-normal text-muted">({formatDate(date)})</span>
        </h2>
        <form action={addGameAction} className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-7 lg:items-end">
          <input type="hidden" name="date" value={date} />
          <div className="lg:col-span-1">
            <label className={labelCls}>Sport turi</label>
            <select name="category" className={selectCls} defaultValue={gameCategories[0]?.slug}>
              {gameCategories.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-1">
            <label className={labelCls}>1-jamoa</label>
            <input name="team1" required className={inputCls} placeholder="Masalan: Pakhtakor" />
          </div>
          <div className="lg:col-span-1">
            <label className={labelCls}>2-jamoa</label>
            <input name="team2" required className={inputCls} placeholder="Masalan: Nasaf" />
          </div>
          <div>
            <label className={labelCls}>Vaqti</label>
            <input name="time" className={inputCls} placeholder="18:00" />
          </div>
          <div>
            <label className={labelCls}>Holati</label>
            <select name="status" className={selectCls} defaultValue="rejalashtirilgan">
              <option value="rejalashtirilgan">Hali boshlanmadi</option>
              <option value="jonli">Jonli</option>
              <option value="tugadi">Tugadi</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Hisob 1</label>
            <input name="score1" type="number" className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Hisob 2</label>
            <input name="score2" type="number" className={inputCls} />
          </div>
          <button
            type="submit"
            className="col-span-2 rounded bg-hl px-4 py-2.5 text-sm font-bold text-white hover:opacity-90 sm:col-span-3 lg:col-span-7 lg:w-fit"
          >
            Qo'shish
          </button>
        </form>

        <details className="mt-5 border-t border-line pt-4">
          <summary className="cursor-pointer text-sm font-bold">
            Ko'plab qo'shish (ro'yxatni nusxalab joylash): API bermaydigan musobaqalar uchun
          </summary>
          <form action={addBulkGamesAction} className="mt-3 space-y-3">
            <input type="hidden" name="date" value={date} />
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={labelCls}>Sport turi</label>
                <select name="category" className={selectCls} defaultValue={gameCategories[0]?.slug}>
                  {gameCategories.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Liga / turnir nomi (ixtiyoriy)</label>
                <input name="league" className={inputCls} placeholder="O'zbekiston Superligasi" list="liga-nomlari" />
                <datalist id="liga-nomlari">
                  {FOOTBALL_LEAGUES.map((l) => (
                    <option key={l.key} value={l.label} />
                  ))}
                </datalist>
              </div>
            </div>
            <div>
              <label className={labelCls}>O'yinlar (har qatorda bittadan)</label>
              <textarea
                name="text"
                rows={6}
                required
                className={inputCls}
                placeholder={"18:00 Paxtakor - Nasaf\n20:00 Bunyodkor - Neftchi\nAGMK 2:1 Navbahor"}
              />
              <p className="mt-1 text-xs text-muted">
                Vaqt (18:00) ixtiyoriy. Hisob (2:1) yozilgan o'yin «tugadi» deb belgilanadi. {formatDate(date)} sanasiga qo'shiladi;
                shu jamoalar bilan o'yin allaqachon bo'lsa, yangilanadi.
              </p>
            </div>
            <button type="submit" className="rounded bg-ink px-4 py-2 text-sm font-bold text-bg">
              Hammasini qo'shish
            </button>
          </form>
        </details>
      </section>

      {games.length === 0 ? (
        <p className="rounded border border-line bg-surface p-6 text-muted">
          Bu kun uchun o'yinlar hali qo'shilmagan.
        </p>
      ) : (
        <div className="space-y-8">
          {gameCategories.map((cat) => {
            const catGames = games.filter((g) => g.category === cat.slug);
            if (catGames.length === 0) return null;

            // Futbolda bir nechta turnir bo'lishi mumkin - ular ostida kichik sarlavha bilan guruhlaymiz.
            // Boshqa sport turlarida yoki liga belgilanmagan o'yinlarda oddiy ro'yxat ko'rinishida qoladi.
            const groups: { league: string | null; items: typeof catGames }[] = catGames.some((g) => g.league)
              ? Array.from(new Set(catGames.map((g) => g.league ?? "Boshqa"))).map((league) => ({
                  league,
                  items: catGames.filter((g) => (g.league ?? "Boshqa") === league),
                }))
              : [{ league: null, items: catGames }];

            return (
              <section key={cat.slug} aria-labelledby={`oyin-${cat.slug}`}>
                <h2 id={`oyin-${cat.slug}`} className="mb-3 flex items-center gap-3 text-xl font-extrabold tracking-tight">
                  <span className="inline-block h-5 w-1.5 rounded-sm" style={{ backgroundColor: cat.color }} aria-hidden="true" />
                  {cat.name}
                </h2>
                {groups.map((group) => (
                <div key={group.league ?? "all"} className="mb-4 overflow-hidden rounded border border-line bg-surface last:mb-0">
                  {group.league && (
                    <div className="border-b border-line bg-bg px-4 py-2 text-xs font-bold uppercase tracking-wide text-muted">
                      {group.league}
                    </div>
                  )}
                  {group.items.map((g, i) => (
                    <form
                      key={g.id}
                      action={updateGameAction}
                      className={`flex flex-wrap items-end gap-2 px-4 py-3.5 ${i > 0 ? "border-t border-line" : ""}`}
                    >
                      <input type="hidden" name="id" value={g.id} />
                      <input type="hidden" name="date" value={date} />
                      <input type="hidden" name="category" value={g.category} />

                      <div className="min-w-[9rem] flex-1">
                        <label className={labelCls}>1-jamoa</label>
                        <div className="flex items-center gap-2">
                          <TeamLogo src={logos[g.team1] ?? null} />
                          <input name="team1" defaultValue={g.team1} className={inputCls} required />
                        </div>
                      </div>
                      <div className="min-w-[9rem] flex-1">
                        <label className={labelCls}>2-jamoa</label>
                        <div className="flex items-center gap-2">
                          <TeamLogo src={logos[g.team2] ?? null} />
                          <input name="team2" defaultValue={g.team2} className={inputCls} required />
                        </div>
                      </div>
                      <div className="w-20">
                        <label className={labelCls}>Vaqti</label>
                        <input name="time" defaultValue={g.time} className={inputCls} />
                      </div>
                      <div className="w-40">
                        <label className={labelCls}>Holati</label>
                        <select name="status" defaultValue={g.status} className={selectCls}>
                          <option value="rejalashtirilgan">Hali boshlanmadi</option>
                          <option value="jonli">Jonli</option>
                          <option value="tugadi">Tugadi</option>
                        </select>
                      </div>
                      <div className="w-16">
                        <label className={labelCls}>Hisob 1</label>
                        <input name="score1" type="number" defaultValue={g.score1 ?? ""} className={inputCls} />
                      </div>
                      <div className="w-16">
                        <label className={labelCls}>Hisob 2</label>
                        <input name="score2" type="number" defaultValue={g.score2 ?? ""} className={inputCls} />
                      </div>

                      <button
                        type="submit"
                        className="rounded border border-line bg-bg px-3 py-2 text-sm font-semibold hover:bg-line"
                      >
                        Saqlash
                      </button>
                      <button
                        type="submit"
                        formAction={deleteGameAction}
                        className="rounded border border-line px-3 py-2 text-sm font-semibold text-[#C93B3B] hover:bg-line"
                        formNoValidate
                      >
                        O'chirish
                      </button>
                    </form>
                  ))}
                </div>
                ))}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
