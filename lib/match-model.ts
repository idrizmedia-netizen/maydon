// Statistik prognoz: ikki jamoaning reytingi va (bir chempionatdan bo'lsa) jadvaldagi hujum/himoya ko'rsatkichlaridan
// kutiladigan gollar (xG) hisoblanadi, so'ng Puasson taqsimoti bilan g'alaba/durang/mag'lubiyat ehtimoli va eng ehtimoliy hisob topiladi.
// Bu kafolat emas, faqat statistik taxmin: bashorat o'yinida va "oldindan tahlil" maqolalarida yordamchi sifatida ishlatiladi.

import type { TeamRating } from "./team-rating";

export type Forecast = { pHome: number; pDraw: number; pAway: number; likely: [number, number]; xgHome: number; xgAway: number };

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

function poisson(k: number, lambda: number): number {
  let p = Math.exp(-lambda);
  for (let i = 1; i <= k; i++) p *= lambda / i;
  return p;
}

export function forecast(h: TeamRating, a: TeamRating): Forecast {
  // 1) Reytingdan: kuchli jamoa ko'proq gol kutadi, uy maydoni afzalligi bor
  const d = (h.score - a.score) / 100;
  let xgH = clamp(1.4 + 1.1 * d + 0.12, 0.35, 3.4);
  let xgA = clamp(1.15 - 1.1 * d, 0.3, 3.2);

  // 2) Jadval ko'rsatkichlaridan (bir musobaqada kamida 5 tadan o'yin o'ynagan bo'lsa): hujum x raqib himoyasi
  const hr = h.row;
  const ar = a.row;
  if (hr && ar && h.leagueKey && h.leagueKey === a.leagueKey && hr.played >= 5 && ar.played >= 5) {
    const sH = ((hr.gf / hr.played) * (ar.ga / ar.played)) / 1.35;
    const sA = ((ar.gf / ar.played) * (hr.ga / hr.played)) / 1.35;
    xgH = clamp(0.5 * xgH + 0.5 * sH * 1.08, 0.3, 3.5);
    xgA = clamp(0.5 * xgA + 0.5 * sA * 0.94, 0.25, 3.3);
  }

  let pH = 0;
  let pD = 0;
  let pA = 0;
  let best = { p: -1, a: 1, b: 1 };
  for (let i = 0; i <= 8; i++) {
    for (let j = 0; j <= 8; j++) {
      const p = poisson(i, xgH) * poisson(j, xgA);
      if (i > j) pH += p;
      else if (i === j) pD += p;
      else pA += p;
      if (p > best.p) best = { p, a: i, b: j };
    }
  }
  const total = pH + pD + pA || 1;
  return { pHome: pH / total, pDraw: pD / total, pAway: pA / total, likely: [best.a, best.b], xgHome: xgH, xgAway: xgA };
}

// 100 ga yig'iladigan butun foizlar
export function percents(f: Forecast): [number, number, number] {
  const h = Math.round(f.pHome * 100);
  const a = Math.round(f.pAway * 100);
  return [h, 100 - h - a, a];
}
