// O'zbek futbolchilari va ular o'ynaydigan klublar: Telegram tarkib/natija xabarlarida ularga alohida e'tibor beriladi.
//
// DIQQAT: transferlar tez-tez o'zgaradi, shuning uchun bu ro'yxat boshlang'ich. Vercel'da o'zgartirish mumkin (kod o'zgarmaydi):
//   UZ_CLUBS=Manchester City,Istanbul Basaksehir,...   - o'zbek futbolchisi bor klublar (vergul bilan)
//   UZ_PLAYERS=Khusanov,Shomurodov,...                  - o'zbek futbolchilarining familiyalari (vergul bilan)
// Env berilsa, standart ro'yxat o'rniga SHU ro'yxat ishlatiladi.

import { shortTeamName } from "./team-name";

const DEFAULT_CLUBS = ["Manchester City", "Istanbul Basaksehir", "Basaksehir"];
const DEFAULT_PLAYERS = [
  "Khusanov",
  "Husanov",
  "Shomurodov",
  "Fayzullaev",
  "Fayzullayev",
  "Masharipov",
  "Urunov",
  "Ashurmatov",
  "Shukurov",
  "Hamrobekov",
  "Khamrobekov",
  "Alijonov",
];

const list = (v: string | undefined, fallback: string[]) => {
  const parsed = (v ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  return parsed.length ? parsed : fallback;
};

// Diakritika va belgilarsiz, kichik harfli kalit: "Başakşehir" -> "basaksehir"
export const plain = (s: string): string =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ı/g, "i")
    .replace(/ł/g, "l")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const clubKeys = () => list(process.env.UZ_CLUBS, DEFAULT_CLUBS).map((c) => plain(shortTeamName(c)));
const playerKeys = () => list(process.env.UZ_PLAYERS, DEFAULT_PLAYERS).map(plain);

// O'zbekiston terma jamoasi (har qanday yosh toifasi) o'yinimi?
export function isUzbekistanNational(team: string): boolean {
  return /^uzbekistan\b/.test(plain(team));
}

// Jamoada o'zbek futbolchisi bor klubmi?
export function isUzbekClub(team: string): boolean {
  const k = plain(shortTeamName(team));
  return clubKeys().some((c) => c === k || (c.length > 5 && (k.includes(c) || c.includes(k))));
}

// Futbolchi o'zbekmi (familiyasi ro'yxatda)?
export function isUzbekPlayer(fullName: string): boolean {
  const words = plain(fullName).split(" ");
  const keys = playerKeys();
  return words.some((w) => w.length >= 4 && keys.includes(w));
}
