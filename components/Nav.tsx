"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function Nav() {
  const pathname = usePathname();

  const items = [
    { href: "/", label: "Bosh sahifa", color: "var(--ink)", active: pathname === "/" },
    { href: "/hisobni-top", label: "Hisobni top", color: "var(--hl)", active: pathname.startsWith("/hisobni-top") },
    { href: "/oyinlar", label: "O'yinlar", color: "var(--ink)", active: pathname === "/oyinlar" || pathname.startsWith("/jamoa/") },
    { href: "/oyinlar/ligalar", label: "Musobaqalar", color: "var(--ink)", active: pathname.startsWith("/oyinlar/ligalar") },
    { href: "/yangiliklar", label: "Yangiliklar", color: "var(--ink)", active: pathname === "/yangiliklar" || pathname.startsWith("/kategoriya/") || pathname.startsWith("/yangilik/") },
    { href: "/video", label: "Video", color: "var(--ink)", active: pathname === "/video" },
    { href: "/photo", label: "Foto", color: "var(--ink)", active: pathname === "/photo" },
  ];

  return (
    <nav aria-label="Kategoriyalar" className="border-t border-line">
      <ul className="no-scrollbar mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 sm:px-6">
        {items.map((item) => (
          <li key={item.href} className="shrink-0">
            <Link
              href={item.href}
              aria-current={item.active ? "page" : undefined}
              className={`block border-b-[3px] px-3 py-3 font-display text-base font-semibold uppercase tracking-wide ${
                item.active ? "text-ink" : "border-transparent text-muted hover:text-ink"
              }`}
              style={item.active ? { borderBottomColor: item.color } : undefined}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
