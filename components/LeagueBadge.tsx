// Liga belgisi. Logotip bo'lsa - oq yumaloq kvadrat ichida logotip, bo'lmasa (yoki yuklanmasa) -
// rangli kvadrat ichida qisqa yozuv. Bayroq emoji'lari Windows'da harf bo'lib ("UZ", "ES")
// ko'ringani uchun ular ishlatilmaydi.

export default function LeagueBadge({
  short,
  color,
  logo,
  size = "md",
}: {
  short: string;
  color: string;
  logo?: string | null;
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
  const pad = size === "lg" ? "p-1.5" : size === "md" ? "p-1" : "p-0.5";

  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden font-extrabold tracking-tight text-white shadow-sm ${box} ${text}`}
      style={{ backgroundColor: color }}
    >
      {short}
      {logo && (
        // Logotip yuklansa, rangli belgini oq fon bilan to'liq yopadi. Yuklanmasa (alt bo'sh),
        // brauzer hech narsa chizmaydi va pastdagi rangli belgi ko'rinib turadi.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logo}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          className={`absolute inset-0 h-full w-full bg-white object-contain ${pad}`}
        />
      )}
    </span>
  );
}
