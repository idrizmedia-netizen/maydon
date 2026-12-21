// Saytning asosiy sozlamalari. Nomni, tavsifni va kategoriyalarni shu yerda o'zgartiring.

// Asosiy domen. Vercel'dagi eski *.vercel.app manzili havolalarga tushib qolmasligi uchun u e'tiborga olinmaydi.
const MAIN_URL = "https://maydonnews.uz";

function siteUrl(): string {
  let env = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/^["']|["']$/g, "").replace(/\/+$/, "");
  if (env && !/^https?:\/\//i.test(env)) env = `https://${env}`;
  if (env && !/\.vercel\.app$/i.test(env)) return env;
  return process.env.NODE_ENV === "production" ? MAIN_URL : "http://localhost:3000";
}

export const siteConfig = {
  name: "Maydon News",
  tagline: "Futbol yangiliklari va natijalar",
  description:
    "O'zbek tilida futbol yangiliklari: o'yin natijalari, jonli hisoblar, turnir jadvallari va tahlillar. O'zbekiston va jahon futboli bir joyda.",
  // Sayt manzili (Telegram, sitemap, RSS va ulashish havolalari shu yerdan olinadi).
  url: siteUrl(),
  // Har birini to'ldiring - bo'sh qoldirilsa, ijtimoiy tarmoq tugmasi ko'rinmaydi.
  social: {
    telegram: "https://t.me/maydon_u", // Telegram kanal
    instagram: "", // https://instagram.com/nomi
    facebook: "", // https://facebook.com/nomi
    x: "", // https://x.com/nomi
    youtube: "", // https://youtube.com/@nomi
  },
};

export type Category = {
  slug: string;
  name: string;
  description: string;
  color: string; // Belgi va chiziqlar rangi
  hidden?: boolean; // true - saytda ko'rsatilmaydi (menyu, bosh sahifa, forma), lekin eski maqolalar ishlashda qoladi
};

// Sayt faqat futbolga ixtisoslashgan. Bo'limlar futbol yo'nalishlari bo'yicha; avto-maqolalar musobaqaga qarab shularga tushadi.
// Eski bo'limlar (boks, kurash, tennis, MMA, boshqa sport) yashirilgan: menyuda ko'rinmaydi, lekin ularda yozilgan
// eski maqolalar va havolalar buzilmaydi.
export const categories: Category[] = [
  {
    slug: "futbol",
    name: "Futbol",
    description: "Futbol yangiliklari, o'yin sharhlari, transferlar va taktika tahlillari.",
    color: "#1B8A4B",
  },
  {
    slug: "uzbekiston",
    name: "O'zbekiston",
    description: "Superliga, O'zbekiston terma jamoalari va Osiyo kuboklaridagi o'zbek klublari.",
    color: "#0F8FB8",
  },
  {
    slug: "chempionatlar",
    name: "Chempionatlar",
    description: "Premier Liga, La Liga, Seriya A, Bundesliga, Ligue 1 va Yevropa kuboklari.",
    color: "#4B1D7A",
  },
  {
    slug: "terma",
    name: "Terma jamoalar",
    description: "Jahon chempionati, Yevropa chempionati, Millatlar ligasi va saralash o'yinlari.",
    color: "#C93B3B",
  },
  {
    slug: "yoshlar",
    name: "Yoshlar",
    description: "Yoshlar jahon chempionati, olimpiada futbol turniri va yosh futbolchilar.",
    color: "#E8771A",
  },
  { slug: "boks", name: "Boks", description: "Eski bo'lim.", color: "#C93B3B", hidden: true },
  { slug: "kurash", name: "Kurash", description: "Eski bo'lim.", color: "#2456C7", hidden: true },
  { slug: "tennis", name: "Tennis", description: "Eski bo'lim.", color: "#A16207", hidden: true },
  { slug: "mma", name: "MMA", description: "Eski bo'lim.", color: "#6D3FC9", hidden: true },
  { slug: "boshqa", name: "Boshqa sport", description: "Eski bo'lim.", color: "#0E7C86", hidden: true },
];

// Saytda ko'rinadigan bo'limlar (menyu, bosh sahifa, sitemap, maqola formasi)
export const visibleCategories: Category[] = categories.filter((c) => !c.hidden);

export const kinds = [
  { value: "yangilik", label: "Yangilik" },
  { value: "maqola", label: "Maqola" },
] as const;

export function getCategory(slug: string): Category | undefined {
  return categories.find((c) => c.slug === slug);
}
