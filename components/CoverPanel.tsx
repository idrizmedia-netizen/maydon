import Image from "next/image";
import type { ReactNode } from "react";

// Katta muqova bloki: rasm bo'lsa rasm ustida qorong'i gradient, bo'lmasa kategoriya rangidagi futbol maydoni naqshi.
// Bosh sahifadagi asosiy yangilik va maqola sahifasi sarlavhasi ishlatadi.
export default function CoverPanel({
  image,
  color,
  children,
  className = "",
  sizes = "100vw",
}: {
  image?: string;
  color: string;
  children: ReactNode;
  className?: string;
  sizes?: string;
}) {
  return (
    <div
      className={`group relative isolate overflow-hidden rounded-2xl shadow-card-lg ${className}`}
      style={{
        backgroundColor: color,
        backgroundImage: image
          ? undefined
          : "repeating-linear-gradient(90deg, rgba(255,255,255,.07) 0 56px, transparent 56px 112px)",
      }}
    >
      <div className="absolute inset-0" aria-hidden="true">
        {image ? (
          <Image
            src={image}
            alt=""
            fill
            priority
            sizes={sizes}
            className="object-cover transition-transform duration-700 group-hover:scale-105"
          />
        ) : (
          <svg className="h-full w-full" viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" fill="none" stroke="rgba(255,255,255,.22)" strokeWidth="2">
            <line x1="200" y1="0" x2="200" y2="240" />
            <circle cx="200" cy="120" r="46" />
            <circle cx="200" cy="120" r="3" fill="rgba(255,255,255,.3)" />
          </svg>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/5" />
      </div>
      <div className="relative">{children}</div>
    </div>
  );
}
