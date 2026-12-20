"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const icon = (d: ReactNode) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
);

const ITEMS = [
  { href: "/", label: "Bosh", match: (p: string) => p === "/", icon: icon(<><path d="M3 11.5 12 4l9 7.5" /><path d="M5 10v10h14V10" /></>) },
  { href: "/oyinlar", label: "O'yinlar", match: (p: string) => p.startsWith("/oyinlar") || p.startsWith("/jamoa"), icon: icon(<><circle cx="12" cy="12" r="9" /><path d="m12 8 3.5 2.5-1.3 4h-4.4l-1.3-4L12 8Z" /></>) },
  { href: "/hisobni-top", label: "Hisobni top", match: (p: string) => p.startsWith("/hisobni-top"), icon: icon(<><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></>) },
  { href: "/qidiruv", label: "Qidiruv", match: (p: string) => p.startsWith("/qidiruv"), icon: icon(<><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></>) },
  { href: "/profil", label: "Profil", match: (p: string) => p.startsWith("/profil") || p.startsWith("/kirish"), icon: icon(<><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 4-6 8-6s7 2 8 6" /></>) },
];

// Telefonda pastki menyu (ilova ko'rinishi). Katta ekranda ko'rinmaydi.
export default function BottomNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Asosiy menyu"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 backdrop-blur md:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ul className="grid grid-cols-5">
        {ITEMS.map((it) => {
          const active = it.match(pathname);
          return (
            <li key={it.href}>
              <Link
                href={it.href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center gap-0.5 border-t-[3px] pb-1.5 pt-2 text-[0.68rem] font-semibold ${
                  active ? "border-hl text-ink" : "border-transparent text-muted"
                }`}
              >
                {it.icon}
                {it.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
