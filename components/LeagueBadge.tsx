// Liga belgisi: rangli yumaloq kvadrat ichida qisqa yozuv. Bayroq emoji'lari Windows'da
// harf bo'lib ("UZ", "ES") ko'rinib qolgani uchun, endi hamma qurilmada bir xil chiqadigan belgi ishlatiladi.

export default function LeagueBadge({
  short,
  color,
  size = "md",
}: {
  short: string;
  color: string;
  size?: "sm" | "md" | "lg";
}) {
  const isEmoji = !/^[A-Z0-9]+$/.test(short);
  const box = size === "lg" ? "h-12 w-12 rounded-xl" : size === "md" ? "h-9 w-9 rounded-lg" : "h-7 w-7 rounded-md";
  const text =
    isEmoji
      ? size === "lg" ? "text-2xl" : size === "md" ? "text-lg" : "text-sm"
      : short.length > 2
      ? size === "lg" ? "text-[0.8rem]" : size === "md" ? "text-[0.65rem]" : "text-[0.55rem]"
      : size === "lg" ? "text-base" : size === "md" ? "text-sm" : "text-[0.7rem]";

  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center font-extrabold tracking-tight text-white shadow-sm ${box} ${text}`}
      style={{ backgroundColor: color }}
    >
      {short}
    </span>
  );
}
