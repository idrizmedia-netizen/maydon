"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

type Me = { showAdmin: boolean; user: { nickname: string; avatar?: string | null } | null };

// Ikkala qism uchun bitta so'rov; sahifa almashganda yangilanadi (kirish/chiqishdan keyin)
let pending: { path: string; data: Promise<Me> } | null = null;
function load(path: string): Promise<Me> {
  if (pending?.path !== path) {
    const data = fetch("/api/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .catch(() => ({ showAdmin: false, user: null }));
    pending = { path, data };
  }
  return pending.data;
}

export default function UserMenu({ part }: { part: "admin" | "user" }) {
  const path = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    load(path).then(setMe);
  }, [path]);
  const showAdmin = me?.showAdmin;
  const user = me?.user;

  if (part === "admin") {
    return (
      <>
        {showAdmin && (
            <Link
              href="/admin"
              aria-label="Admin panel"
              title="Admin panel"
              className="flex h-10 w-10 items-center justify-center rounded hover:bg-line"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
              </svg>
            </Link>
          )}
      </>
    );
  }
  return (
    <>
      {user ? (
            <Link href="/profil" aria-label="Profil" title={user.nickname} className="ml-1 flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border border-line bg-bg">
              {user.avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={user.avatar} alt="" className="h-full w-full object-cover" />
              ) : (
                <span className="text-sm font-bold">{user.nickname[0]?.toUpperCase() ?? "?"}</span>
              )}
            </Link>
          ) : (
            <Link
              href="/kirish"
              className="ml-1 rounded border border-line px-3 py-1.5 text-sm font-semibold hover:bg-line"
            >
              Kirish
            </Link>
          )}
    </>
  );
}
