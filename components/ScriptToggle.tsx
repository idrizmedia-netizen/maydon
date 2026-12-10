"use client";

import { useEffect, useState } from "react";
import { disableCyrillic, enableCyrillic } from "@/lib/script-dom";

// "Lotin / Кирилл" tugmasi: sayt matnini kirill yozuviga o'giradi. Tanlov brauzerda eslab qolinadi.
export default function ScriptToggle() {
  const [cyr, setCyr] = useState(false);

  useEffect(() => {
    let on = false;
    try {
      on = localStorage.getItem("script") === "kirill";
    } catch {}
    if (on) {
      setCyr(true);
      enableCyrillic();
    }
    // Kirill tanlangan bo'lsa, matn o'girilguncha yashirib turilgan sahifani ko'rsatamiz
    document.documentElement.setAttribute("data-script-ready", "");
  }, []);

  function toggle() {
    const next = !cyr;
    setCyr(next);
    const root = document.documentElement;
    try {
      localStorage.setItem("script", next ? "kirill" : "lotin");
    } catch {}
    if (next) {
      root.setAttribute("data-script", "kirill");
      root.lang = "uz-Cyrl";
      enableCyrillic();
    } else {
      root.removeAttribute("data-script");
      root.lang = "uz";
      disableCyrillic();
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      data-no-translit
      aria-pressed={cyr}
      aria-label="Lotin / Kirill alifbosi"
      title={cyr ? "Lotin alifbosiga o'tish" : "Кирилл алифбосига ўтиш"}
      className="flex h-10 min-w-10 items-center justify-center rounded px-2 text-sm font-extrabold text-ink hover:bg-line/60"
    >
      {cyr ? "Lot" : "Кир"}
    </button>
  );
}
