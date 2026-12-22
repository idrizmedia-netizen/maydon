"use client";

import { useEffect, useRef, useState } from "react";

// Aksiya shartlari: ishtirokchi shartlarni oxirigacha o'qib chiqqach (va fayl bo'lsa, uni ochgach) "Aksiyaga qo'shilish" tugmasi yonadi.
export default function PromoJoin({ rules, file, action }: { rules: string; file?: string; action: (fd: FormData) => void | Promise<void> }) {
  const box = useRef<HTMLDivElement>(null);
  const [read, setRead] = useState(!rules);
  const [opened, setOpened] = useState(!file);
  const ready = read && opened;

  useEffect(() => {
    const el = box.current;
    if (el && el.scrollHeight - el.clientHeight < 8) setRead(true); // qisqa matn: scroll shart emas
  }, []);

  return (
    <form action={action} className="mt-3 space-y-2">
      <input type="hidden" name="agree" value={ready ? "1" : "0"} />
      {rules && (
        <div>
          <p className="mb-1 text-sm font-bold">Aksiya shartlari</p>
          <div
            ref={box}
            tabIndex={0}
            onScroll={(e) => {
              const el = e.currentTarget;
              if (el.scrollTop + el.clientHeight >= el.scrollHeight - 8) setRead(true);
            }}
            className="max-h-48 overflow-y-auto whitespace-pre-line rounded-lg border border-line bg-surface p-3 text-sm leading-relaxed"
          >
            {rules}
          </div>
        </div>
      )}
      {file && (
        <a
          href={file}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => setOpened(true)}
          className="inline-block text-sm font-semibold text-accent underline underline-offset-4"
        >
          📄 Shartlar faylini ochish
        </a>
      )}
      {!ready && (
        <p className="text-xs text-muted">
          {!read ? "Tugma yonishi uchun shartlarni oxirigacha o'qib chiqing" : "Tugma yonishi uchun shartlar faylini oching"}
          {!read && !opened ? " va faylni oching." : "."}
        </p>
      )}
      <button
        type="submit"
        disabled={!ready}
        className="rounded bg-hl px-4 py-2 font-bold text-ink hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
      >
        Aksiyaga qo'shilish
      </button>
    </form>
  );
}
