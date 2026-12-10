"use client";

import { useEffect, useState } from "react";

const btn =
  "inline-flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-sm font-semibold hover:bg-bg";

// Ulashish: Telegram, Facebook, X, havolani nusxalash va (telefonda) tizimning "Ulashish" oynasi.
export default function ShareButtons({ url, title }: { url: string; title: string }) {
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);
  const enc = encodeURIComponent;

  useEffect(() => {
    setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Havolani nusxalang:", url);
    }
  }

  return (
    <div className="mt-8 flex max-w-[68ch] flex-wrap items-center gap-2 border-y border-line py-4">
      <span className="mr-1 text-sm font-semibold text-muted">Ulashish:</span>
      <a className={btn} target="_blank" rel="noopener noreferrer" href={`https://t.me/share/url?url=${enc(url)}&text=${enc(title)}`}>
        Telegram
      </a>
      <a className={btn} target="_blank" rel="noopener noreferrer" href={`https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`}>
        Facebook
      </a>
      <a className={btn} target="_blank" rel="noopener noreferrer" href={`https://twitter.com/intent/tweet?url=${enc(url)}&text=${enc(title)}`}>
        X
      </a>
      <button type="button" onClick={copy} className={btn} aria-live="polite">
        {copied ? "✓ Nusxalandi" : "🔗 Havola"}
      </button>
      {canShare && (
        <button
          type="button"
          onClick={() => navigator.share({ title, url }).catch(() => {})}
          className={btn}
        >
          ⤴ Boshqa
        </button>
      )}
    </div>
  );
}
