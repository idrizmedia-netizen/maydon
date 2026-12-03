// Jamoa logotipi. Logotip bo'lmasa yoki yuklanmasa, jamoa nomining bosh harflari bilan yumaloq belgi chiqadi.
// Football-data.org logotiplari SVG/PNG bo'lib, aniq va shaffof fonda; oq/och fonda ham ko'rinishi uchun
// ostiga yengil sirt rangi beriladi.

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
}: {
  src: string | null | undefined;
  name: string;
  size?: keyof typeof SIZES;
}) {
  const s = SIZES[size];
  if (!src) {
    return (
      <span
        aria-hidden="true"
        className={`inline-flex shrink-0 items-center justify-center rounded-full bg-line font-extrabold text-muted ${s.box} ${s.text}`}
      >
        {initials(name)}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={s.px}
      height={s.px}
      loading="lazy"
      referrerPolicy="no-referrer"
      className={`inline-block shrink-0 object-contain ${s.box}`}
    />
  );
}
