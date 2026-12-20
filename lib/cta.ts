// Maqolalar ostidagi qiziqtiruvchi matnlar: o'quvchini saytga, "Hisobni top" o'yiniga va Telegram kanalga chorlaydi.
// Har maqolaga `seed` bo'yicha turli variant tanlanadi, shuning uchun maqolalar bir xil ko'rinmaydi.

import { siteConfig } from "./config";

const TG = siteConfig.social.telegram || "https://t.me/maydon_u";
const TG_NAME = "@" + TG.replace(/^https?:\/\/t\.me\//, "");

function pick<T>(seed: string, list: T[]): T {
  let h = 7;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return list[h % list.length];
}

const GAME = `${siteConfig.url}/hisobni-top`;

// O'yin tugagandan keyingi maqola uchun
export function resultPitch(seed: string): string {
  return pick(seed, [
    `## Keyingi o'yinlar hisobini topa olasizmi?\n\nBu o'yin natijasini oldindan bilganmidingiz? [Hisobni top](${GAME}) o'yinida yaqin o'yinlarning hisobini taxmin qiling: aniq hisob uchun 5 ochko, eng ko'p ochko to'plaganlar reytingda yuqorida. Qatnashish bepul.`,
    `## Siz-chi, hisobni topasizmi?\n\nFutbolni yaxshi bilasizmi? [Hisobni top](${GAME}) bo'limida o'yinlar boshlanishidan oldin hisobni yozing, ochko to'plang va do'stlaringiz bilan reytingda bellashing.`,
    `## Maydon News bilan o'yinlardan chetda qolmang\n\nBarcha o'yinlar natijasi, turnir jadvallari va tahlillar bir joyda: [maydonnews.uz](${siteConfig.url}). Eng qiziqarli o'yinlar xabarlari Telegram kanalimizda: [${TG_NAME}](${TG}).`,
  ]);
}

// O'yin oldidan tahlil maqolasi uchun
export function previewPitch(seed: string): string {
  return pick(seed, [
    `## O'yinga siz ham qo'shiling\n\nSizningcha bu uchrashuv qanday hisob bilan tugaydi? [Hisobni top](${GAME}) o'yinida hisobni o'yin boshlanishidan oldin yozing: aniq hisob 5 ochko beradi, aksiya davrida ochko yanada ko'payadi. Natijani birinchi bo'lib bilish uchun Telegram kanalimizga ham qo'shiling: [${TG_NAME}](${TG}).`,
    `## Hisobni oldindan topib ko'ring\n\nTahlilni o'qidingiz, endi o'z fikringizni sinab ko'ring: [Hisobni top](${GAME}) bo'limida hisobni yozing va reytingda do'stlaringizdan o'zib keting. O'yin natijasi va yangi tahlillar [Maydon News](${siteConfig.url}) saytida va ${TG_NAME} kanalida.`,
    `## Kim g'alaba qozonadi?\n\nFikringizni hisobga aylantiring: [Hisobni top](${GAME}) o'yinida aniq hisobni topsangiz, eng ko'p ochko olasiz. O'yin tugagach to'liq tahlil va natija shu saytda, tezkor xabarlar esa Telegramda: [${TG_NAME}](${TG}).`,
  ]);
}

// Tur yakunlangandagi maqola uchun
export function roundPitch(seed: string): string {
  return pick(seed, [
    `## Keyingi tur hisobini toping\n\nKeyingi tur o'yinlari hisobini [Hisobni top](${GAME}) o'yinida taxmin qiling va reytingda yuqoriga ko'tariling. Har bir tur tahlili Telegram kanalimizda ham: [${TG_NAME}](${TG}).`,
    `## Turni birga kuzating\n\nTurnir jadvali, natijalar va tahlillar [Maydon News](${siteConfig.url}) saytida har kuni yangilanadi. Keyingi turda hisobni topib ko'ring: [Hisobni top](${GAME}).`,
  ]);
}
