// O'zbek lotin yozuvini kirill yozuviga o'giradi (va qidiruv uchun teskarisini). Sayt matnini "Lotin / Кирилл"
// tugmasi bilan almashtirish uchun brauzerda ishlatiladi (components/ScriptToggle.tsx).

const APOS = /[ʻʼ’‘`´']/;
const isLetter = (c: string) => /\p{L}/u.test(c);

const BASE: Record<string, string> = {
  a: "а", b: "б", d: "д", e: "е", f: "ф", g: "г", h: "ҳ", i: "и", j: "ж", k: "к", l: "л", m: "м",
  n: "н", o: "о", p: "п", q: "қ", r: "р", s: "с", t: "т", u: "у", v: "в", x: "х", y: "й", z: "з", w: "в",
};

function cased(src: string, cyr: string): string {
  return src !== src.toLowerCase() ? cyr.toUpperCase() : cyr;
}

export function latinToCyrillic(input: string): string {
  const s = input;
  const n = s.length;
  let out = "";
  for (let i = 0; i < n; ) {
    const ch = s[i];
    const lower = ch.toLowerCase();
    const next = s[i + 1] ?? "";
    const nl = next.toLowerCase();
    const prev = i > 0 ? s[i - 1] : "";

    // Lotin harfi bo'lmasa - o'zgarishsiz
    if (!/[a-z]/i.test(ch)) {
      // tutuq belgisi: unlidan keyin, harfdan oldin (ma'no -> маъно)
      if (APOS.test(ch) && /[aeiouаеиоуў]/i.test(prev) && isLetter(next)) {
        out += "ъ";
      } else {
        out += ch;
      }
      i++;
      continue;
    }

    // o' va g' (har xil apostroflar bilan)
    if ((lower === "o" || lower === "g") && APOS.test(next)) {
      out += cased(ch, lower === "o" ? "ў" : "ғ");
      i += 2;
      continue;
    }
    if (lower === "s" && nl === "h") {
      out += cased(ch, "ш");
      i += 2;
      continue;
    }
    if (lower === "c" && nl === "h") {
      out += cased(ch, "ч");
      i += 2;
      continue;
    }
    if (lower === "y") {
      const n2 = s[i + 2] ?? "";
      if (nl === "o" && !APOS.test(n2)) {
        out += cased(ch, "ё");
        i += 2;
        continue;
      }
      if (nl === "u") {
        out += cased(ch, "ю");
        i += 2;
        continue;
      }
      if (nl === "a") {
        out += cased(ch, "я");
        i += 2;
        continue;
      }
      if (nl === "e") {
        out += cased(ch, "е");
        i += 2;
        continue;
      }
    }
    if (lower === "e") {
      // so'z boshida "э" (elektr -> электр), boshqa joyda "е"
      const wordStart = i === 0 || !isLetter(prev);
      out += cased(ch, wordStart ? "э" : "е");
      i++;
      continue;
    }
    if (lower === "c") {
      out += cased(ch, /[eiy]/i.test(next) ? "ц" : "к");
      i++;
      continue;
    }
    out += cased(ch, BASE[lower] ?? ch);
    i++;
  }
  return out;
}

// Qidiruv uchun: foydalanuvchi kirillda yozgan so'rovni lotinga o'giradi.
const REVERSE: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z", и: "i", й: "y", к: "k", л: "l",
  м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "x", ц: "ts", ч: "ch", ш: "sh",
  щ: "sh", ъ: "'", ы: "i", ь: "", э: "e", ю: "yu", я: "ya", ў: "o'", қ: "q", ғ: "g'", ҳ: "h",
};

export function cyrillicToLatin(input: string): string {
  let out = "";
  for (const ch of input) {
    const lower = ch.toLowerCase();
    const rep = REVERSE[lower];
    if (rep === undefined) {
      out += ch;
      continue;
    }
    out += ch !== lower ? rep.charAt(0).toUpperCase() + rep.slice(1) : rep;
  }
  return out;
}

export const hasCyrillic = (s: string) => /[\u0400-\u04FF]/.test(s);
