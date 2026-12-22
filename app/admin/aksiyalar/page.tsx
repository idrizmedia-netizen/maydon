import type { Metadata } from "next";
import Link from "next/link";
import { formatShortDate, todayTashkent } from "@/lib/format";
import { getPromos, isActive } from "@/lib/promos";
import { FOOTBALL_LEAGUES } from "@/lib/sports-api";
import {
  addPromoAction,
  deletePromoAction,
  updatePromoAction,
} from "./actions";

export const metadata: Metadata = { title: "Hisobni top aksiyalari" };
export const dynamic = "force-dynamic";

const MSG: Record<string, { ok: boolean; text: string }> = {
  ok: {
    ok: true,
    text: "Aksiya qo'shildi. U /hisobni-top sahifasida ko'rinadi.",
  },
  yangilandi: { ok: true, text: "Aksiya yangilandi." },
  ochirildi: { ok: true, text: "Aksiya o'chirildi." },
  xato: {
    ok: false,
    text: "Ma'lumotlar noto'g'ri: nom, ko'paytirgich va sanalarni tekshiring (tugash sanasi boshlanishdan oldin bo'lmasin).",
  },
};

export default async function PromosPage({
  searchParams,
}: {
  searchParams: Promise<{ natija?: string; tahrir?: string }>;
}) {
  const sp = await searchParams;
  const msg = sp.natija ? MSG[sp.natija] : undefined;
  const promos = await getPromos();
  const editing = sp.tahrir
    ? promos.find((p) => p.id === sp.tahrir)
    : undefined;
  const today = todayTashkent();
  const field = "mt-1 w-full rounded border border-line bg-surface px-3 py-2";
  return (
    <div className="max-w-3xl">
      <h1 className="mb-2 text-2xl font-extrabold tracking-tight">
        Hisobni top aksiyalari
      </h1>
      <p className="mb-5 text-muted">
        Aksiya davrida tanlangan musobaqa o'yinlari uchun ochko ko'paytiriladi
        (masalan x2), va aksiya bo'yicha alohida reyting chiqadi. G'olibga
        sovrinni shu yerda yozib qo'ying: u saytda ko'rinadi.
      </p>
      {msg && (
        <p
          role={msg.ok ? "status" : "alert"}
          className={`mb-4 rounded border px-4 py-3 text-sm font-semibold ${msg.ok ? "border-[#1B8A4B] text-[#1B8A4B]" : "border-[#C93B3B] text-[#C93B3B]"}`}
        >
          {msg.text}
        </p>
      )}

      {editing && (
        <p className="mb-2 text-sm font-bold text-accent">
          Tahrirlanmoqda: {editing.title}
        </p>
      )}
      <form
        key={editing?.id ?? "new"}
        action={
          editing ? updatePromoAction.bind(null, editing.id) : addPromoAction
        }
        className="mb-8 grid gap-4 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2"
      >
        <label className="block text-sm font-bold sm:col-span-2">
          Aksiya nomi
          <input
            name="title"
            defaultValue={editing?.title}
            required
            maxLength={80}
            placeholder="Masalan: Chempionlar Ligasi haftaligi"
            className={field}
          />
        </label>
        <label className="block text-sm font-bold sm:col-span-2">
          Qisqa tavsif (ixtiyoriy)
          <input
            name="desc"
            defaultValue={editing?.desc}
            maxLength={240}
            placeholder="Yangi yil munosabati bilan barcha o'yinlarda ochko ikki baravar hisoblanadi"
            className={field}
          />
        </label>
        <label className="block text-sm font-bold">
          Ochko ko'paytirgichi
          <select
            name="multiplier"
            defaultValue={String(editing?.multiplier ?? 2)}
            className={field}
          >
            <option value="1.5">x1,5</option>
            <option value="2">x2</option>
            <option value="3">x3</option>
          </select>
        </label>
        <label className="block text-sm font-bold">
          Musobaqa
          <select
            name="league"
            defaultValue={editing?.league ?? "all"}
            className={field}
          >
            <option value="all">Barcha musobaqalar</option>
            {FOOTBALL_LEAGUES.map((l) => (
              <option key={l.key} value={l.key}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-bold">
          Boshlanishi
          <input
            name="from"
            type="date"
            required
            defaultValue={editing?.from ?? today}
            className={field}
          />
        </label>
        <label className="block text-sm font-bold">
          Tugashi (shu kun ham kiradi)
          <input
            name="to"
            type="date"
            required
            defaultValue={editing?.to ?? today}
            className={field}
          />
        </label>
        <label className="block text-sm font-bold sm:col-span-2">
          Sovrin (ixtiyoriy)
          <input
            name="prize"
            defaultValue={editing?.prize}
            maxLength={160}
            placeholder="1-o'rin: 100 000 so'm, 2-o'rin: 50 000 so'm"
            className={field}
          />
        </label>
        <label className="block text-sm font-bold">
          Minimal bal (ixtiyoriy)
          <input name="minScore" type="number" min={1} defaultValue={editing?.minScore} placeholder="150" className={field} />
        </label>
        <label className="block text-sm font-bold">
          Maksimal bal (ixtiyoriy)
          <input name="maxScore" type="number" min={1} defaultValue={editing?.maxScore} placeholder="300" className={field} />
        </label>
        <label className="block text-sm font-bold sm:col-span-2">
          Aksiya shartlari (qatnashuvchi qo'shilishdan oldin o'qiydi)
          <textarea
            name="rules"
            defaultValue={editing?.rules}
            rows={7}
            maxLength={4000}
            placeholder={"1. Aksiyada faqat ro'yxatdan o'tgan foydalanuvchilar qatnashadi.\n2. Ochko faqat aksiya davridagi o'yinlar uchun hisoblanadi.\n3. Qoidalarni buzgan ishtirokchi reytingdan chiqariladi."}
            className={field}
          />
        </label>
        <label className="block text-sm font-bold sm:col-span-2">
          Shartlar fayliga havola (ixtiyoriy, https://...)
          <input name="file" type="url" defaultValue={editing?.file} placeholder="https://..." className={field} />
        </label>
        <div className="sm:col-span-2">
          <button
            type="submit"
            className="rounded bg-ink px-5 py-2.5 font-bold text-bg"
          >
            {editing ? "Saqlash" : "Aksiya qo'shish"}
          </button>
          {editing && (
            <Link
              href="/admin/aksiyalar"
              className="ml-4 text-sm font-semibold text-muted hover:underline"
            >
              Bekor qilish
            </Link>
          )}
        </div>
      </form>

      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-extrabold">Aksiyalar ro'yxati</h2>
        <Link href="/admin/aksiyalar/reyting" className="text-sm font-bold text-accent hover:underline">
          Barcha aksiya reytinglari →
        </Link>
      </div>
      {promos.length === 0 ? (
        <p className="rounded border border-line bg-surface p-4 text-muted">
          Hali aksiya yo'q.
        </p>
      ) : (
        <ul className="space-y-2">
          {promos.map((p) => (
            <li
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-3"
            >
              <div className="min-w-0">
                <p className="font-bold">
                  {p.title} <span className="text-accent">x{p.multiplier}</span>{" "}
                  <span
                    className={`ml-1 rounded-full px-2 py-0.5 text-xs ${isActive(p, today) ? "bg-[#1B8A4B] text-white" : p.to < today ? "bg-line text-muted" : "bg-hl text-ink"}`}
                  >
                    {isActive(p, today)
                      ? "davom etmoqda"
                      : p.to < today
                        ? "tugagan"
                        : "boshlanmagan"}
                  </span>
                </p>
                <p className="text-sm text-muted">
                  {formatShortDate(p.from)} – {formatShortDate(p.to)} ·{" "}
                  {p.league === "all"
                    ? "barcha musobaqalar"
                    : (FOOTBALL_LEAGUES.find((l) => l.key === p.league)
                        ?.label ?? p.league)}
                  {p.prize ? ` · 🎁 ${p.prize}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-4">
                <Link
                  href={`/admin/aksiyalar?tahrir=${p.id}`}
                  className="text-sm font-semibold text-accent hover:underline"
                >
                  Tahrirlash
                </Link>
                <form action={deletePromoAction.bind(null, p.id)}>
                  <button
                    type="submit"
                    className="text-sm font-semibold text-[#C93B3B] hover:underline"
                  >
                    O'chirish
                  </button>
                </form>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
