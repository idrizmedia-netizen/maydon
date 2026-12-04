import type { Metadata } from "next";
import { migrateAllAction } from "./actions";

export const metadata: Metadata = { title: "Ma'lumotlarni yangilash" };
export const dynamic = "force-dynamic";

export default async function MigratePage({ searchParams }: { searchParams: Promise<{ natija?: string; soni?: string }> }) {
  const sp = await searchParams;
  return (
    <div className="max-w-2xl">
      <h1 className="mb-3 text-2xl font-extrabold tracking-tight">Ma'lumotlarni yangi formatga o'tkazish</h1>
      <p className="mb-4 text-muted">
        Izohlar, o'yinlar va maqolalar indeksi endi xavfsizroq usulda saqlanadi (ikki kishi bir vaqtda yozsa ham
        ma'lumot yo'qolmaydi). Eski yozuvlar sahifalar ochilganda o'zi ko'chadi, lekin hammasini birdaniga ko'chirish
        uchun tugmani bir marta bosing. Takroran bossangiz ham zarari yo'q.
      </p>

      {sp.natija === "ok" && (
        <p role="status" className="mb-4 rounded border border-[#1B8A4B] px-4 py-3 text-sm font-semibold text-[#1B8A4B]">
          Tayyor. {sp.soni ?? "0"} ta eski yozuv ko'chirildi.
        </p>
      )}
      {sp.natija === "xato" && (
        <p role="alert" className="mb-4 rounded border border-[#C93B3B] px-4 py-3 text-sm font-semibold text-[#C93B3B]">
          Ko'chirib bo'lmadi. Baza ulanganini tekshiring va qayta urinib ko'ring.
        </p>
      )}

      <form action={migrateAllAction}>
        <button type="submit" className="rounded bg-ink px-4 py-2.5 font-bold text-bg">
          Eski ma'lumotlarni ko'chirish
        </button>
      </form>
    </div>
  );
}
