"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// Jonli o'yin bor paytda sahifa ma'lumotini har daqiqada yangilaydi (sahifa qayta yuklanmaydi).
export default function LiveRefresh({ active }: { active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 60_000);
    return () => clearInterval(id);
  }, [active, router]);
  return null;
}
