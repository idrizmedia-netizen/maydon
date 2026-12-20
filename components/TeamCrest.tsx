"use client";

import { useState } from "react";

// Jamoa logotipi. Logotip bo'lmasa yoki yuklanmasa, jamoa nomining bosh harflari bilan yumaloq belgi chiqadi
// (singan rasm ikonkasi ko'rinmaydi). Tashqi logotiplar o'zimizning keshlovchi proksi (/api/crest) orqali beriladi:
// bir marta olinib, keyin tez yuklanadi. `eager` - ekranning yuqori qismidagi (ticker kabi) logotiplar uchun darhol yuklash.

const PROXY_HOSTS = ["football-data.org", "espncdn.com", "thesportsdb.com", "wikimedia.org"];

function viaProxy(src: string): string {
  try {
    const u = new URL(src);
    if (u.protocol === "https:" && PROXY_HOSTS.some((d) => u.hostname === d || u.hostname.endsWith(`.${d}`))) return `/api/crest?u=${encodeURIComponent(src)}`;
  } catch {
    /* nisbiy yoki noto'g'ri manzil: o'zgarishsiz */
  }
  return src;
}

function initials(name: string): string {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

const SIZES = {
  sm: { box: "h-6 w-6", text: "text-[0.6rem]", px: 24 },
  md: { box: "h-8 w-8", text: "text-xs", px: 32 },
  lg: { box: "h-10 w-10", text: "text-sm", px: 40 },
  xl: { box: "h-14 w-14", text: "text-base", px: 56 },
} as const;

export default function TeamCrest({
  src,
  name,
  size = "md",
  eager = false,
}: {
  src: string | null | undefined;
  name: string;
  size?: keyof typeof SIZES;
  eager?: boolean;
}) {
  const s = SIZES[size];
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center rounded-full bg-line font-extrabold text-muted ${s.box} ${s.text}`}>
        {initials(name)}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={viaProxy(src)}
      alt=""
      width={s.px}
      height={s.px}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`inline-block shrink-0 object-contain ${s.box}`}
    />
  );
}
