import { leagueCoverage, getAiConfig, getDraft, MAX_LIMIT, sentToday } from "@/lib/ai-post";
import { quotas, sentByKind as loadByKind } from "@/lib/ai-history";
import SubmitButton from "./SubmitButton";
import { uploadAction, photoAction, autoAction, createAction, limitAction, removeAction, sendAction } from "./actions";

export const metadata = { title: "AI postlar" };
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const btn = "rounded bg-hl px-4 py-2 font-bold text-ink hover:opacity-90";
const input = "w-full rounded border border-line bg-surface px-3 py-2";

export default async function AiPage({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const [{ msg }, cfg, draft, sent, sentByKind, coverage] = await Promise.all([searchParams, getAiConfig(), getDraft(), sentToday(), loadByKind(), leagueCoverage()]);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-extrabold">AI postlar</h1>
      {msg && <p role="status" className="rounded border border-line bg-surface p-3">{msg}</p>}

      <div className="flex flex-wrap items-end gap-4">
        <form action={autoAction}>
          <SubmitButton className={btn}>{cfg.auto ? "Avtomatik: YOQILGAN (o'chirish)" : "Avtomatik: o'chiq (yoqish)"}</SubmitButton>
        </form>
        <form action={limitAction} className="flex items-end gap-2">
          <label className="text-sm font-semibold">
            Kunlik limit
            <input key={cfg.limit} name="limit" type="number" min={0} max={MAX_LIMIT} defaultValue={cfg.limit} className={`${input} mt-1 !w-28 block`} />
          </label>
          <SubmitButton className={btn}>Saqlash</SubmitButton>
        </form>
        <p className="text-muted">Bugun yuborildi: {sent} / {cfg.limit}</p>
      </div>

      <div className="flex flex-wrap gap-3">
        {(
          [
            ["kun", "Kun yangiliklari"],
            ["jadval", "Jadval tahlili"],
            ["yangilik", "Jahon yangiligi"],
            ["tarix", "Qiziqarli fakt"],
          ] as const
        ).map(([kind, label]) => (
          <form key={kind} action={createAction.bind(null, kind)}>
            <SubmitButton className={btn}>{label}</SubmitButton>
          </form>
        ))}
      </div>
      <p className="text-sm text-muted">
        Avtomatik taqsimot: jahon yangiligi {quotas(cfg.limit).yangilik}, kun yangiliklari {quotas(cfg.limit).kun}, fakt {quotas(cfg.limit).tarix}, jadval {quotas(cfg.limit).jadval}. Bugun: {sentByKind.yangilik} / {sentByKind.kun} / {sentByKind.tarix} / {sentByKind.jadval}.
      </p>

      <details className="text-sm text-muted">
        <summary>Jadval tahlili uchun tayyor chempionatlar: {coverage.ready.length}</summary>
        <p className="mt-2">{coverage.ready.join(", ") || "Yo'q"}</p>
        {coverage.stale.length > 0 && <p className="mt-2">Tugagan, to'xtab turgan yoki jadvali eski: {coverage.stale.join(", ")}</p>}
      </details>

      {draft && (
        <form action={uploadAction} className="space-y-2 rounded border border-line p-3">
          <p className="text-sm font-semibold">Kompyuterdan rasm yuklash (3,5 MB gacha)</p>
          <input name="file" type="file" accept="image/jpeg,image/png,image/webp" required aria-label="Rasm fayli" className={input} />
          <input name="credit" placeholder="Muallif yoki manba (o'zingizniki bo'lsa, bo'sh qoldiring)" aria-label="Rasm muallifi" className={input} />
          <SubmitButton className={btn}>Rasmni yuklash</SubmitButton>
        </form>
      )}

      {draft && (
        <form action={photoAction} className="space-y-2 rounded border border-line p-3">
          <p className="text-sm font-semibold">Rasmni havoladan almashtirish</p>
          <input name="url" type="url" required placeholder="https://… (rasmning o'z havolasi)" aria-label="Rasm havolasi" className={input} />
          <input name="credit" required placeholder="Muallif yoki manba" aria-label="Rasm muallifi" className={input} />
          <p className="text-sm text-muted">Faqat foydalanishga ruxsat berilgan rasmni qo'ying: o'zingizniki, erkin litsenziyali yoki klubning matbuot uchun bergani.</p>
          <SubmitButton className={btn}>Rasmni qo'yish</SubmitButton>
        </form>
      )}

      {draft && (
        <form action={sendAction} className="space-y-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={draft.image} alt="" className="w-full max-w-xl rounded" />
          {draft.source && (
            <p className="break-all text-sm text-muted">
              Tekshirish uchun manba (postga yozilmaydi): {draft.source.name}, «{draft.source.title}»: <a href={draft.source.url} target="_blank" rel="noreferrer" className="underline">{draft.source.url}</a>
            </p>
          )}
          <input name="title" aria-label="Sarlavha" defaultValue={draft.title} key={draft.title} required className={input} />
          <textarea name="excerpt" aria-label="Qisqa matn" defaultValue={draft.excerpt} key={draft.excerpt} required rows={3} className={input} />
          <textarea name="content" aria-label="Maqola matni" defaultValue={draft.content} key={draft.content} required rows={12} className={input} />
          <div className="flex gap-3">
            <SubmitButton className={btn}>Telegram'ga yuborish</SubmitButton>
            <SubmitButton formAction={removeAction} formNoValidate className="font-semibold text-[#C93B3B]">O'chirish</SubmitButton>
          </div>
        </form>
      )}
    </div>
  );
}
