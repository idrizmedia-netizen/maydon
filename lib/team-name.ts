// Jamoa nomini qisqa ko'rinishga keltiradi: "Manchester United FC" -> "Man United", "Olympique de Marseille" -> "Marseille".
// Faqat KO'RSATISH uchun (rasm va tor ekranlar). Bazadagi nomlar o'zgarmaydi, shuning uchun o'yinlarni moslashtirish buzilmaydi.

const OVERRIDES: Record<string, string> = {
  "manchester united": "Man United",
  "manchester city": "Man City",
  "tottenham hotspur": "Tottenham",
  "wolverhampton wanderers": "Wolves",
  "newcastle united": "Newcastle",
  "west ham united": "West Ham",
  "brighton & hove albion": "Brighton",
  "brighton and hove albion": "Brighton",
  "nottingham forest": "Nott'm Forest",
  "leeds united": "Leeds",
  "leicester city": "Leicester",
  "aston villa": "Aston Villa",
  "afc bournemouth": "Bournemouth",
  "brighton hove": "Brighton",
  "wolverhampton": "Wolves",
  "nottingham": "Nott'm Forest",
  "paris saint-germain": "PSG",
  "olympique de marseille": "Marseille",
  "olympique lyonnais": "Lyon",
  "olympique lyon": "Lyon",
  "as monaco": "Monaco",
  "losc lille": "Lille",
  "stade rennais": "Rennes",
  "ogc nice": "Nice",
  "rc strasbourg alsace": "Strasbourg",
  "borussia mönchengladbach": "Gladbach",
  "borussia monchengladbach": "Gladbach",
  "borussia dortmund": "Dortmund",
  "bayer 04 leverkusen": "Leverkusen",
  "bayer leverkusen": "Leverkusen",
  "fc bayern münchen": "Bayern",
  "fc bayern munchen": "Bayern",
  "rb leipzig": "Leipzig",
  "eintracht frankfurt": "Frankfurt",
  "1. fc union berlin": "Union Berlin",
  "1. fsv mainz 05": "Mainz",
  "sv werder bremen": "Werder",
  "vfl wolfsburg": "Wolfsburg",
  "vfb stuttgart": "Stuttgart",
  "tsg 1899 hoffenheim": "Hoffenheim",
  "sc freiburg": "Freiburg",
  "fc augsburg": "Augsburg",
  "1. fc köln": "Köln",
  "1. fc heidenheim 1846": "Heidenheim",
  "fc st. pauli 1910": "St. Pauli",
  "hamburger sv": "Hamburg",
  "club atlético de madrid": "Atlético",
  "atlético de madrid": "Atlético",
  "athletic club": "Athletic",
  "real betis balompié": "Betis",
  "real sociedad de fútbol": "Real Sociedad",
  "rcd espanyol de barcelona": "Espanyol",
  "rcd mallorca": "Mallorca",
  "rc celta de vigo": "Celta",
  "deportivo alavés": "Alavés",
  "rayo vallecano de madrid": "Rayo Vallecano",
  "ud las palmas": "Las Palmas",
  "villarreal cf": "Villarreal",
  "fc barcelona": "Barcelona",
  "real madrid cf": "Real Madrid",
  "fc internazionale milano": "Inter",
  "ac milan": "Milan",
  "ac pisa 1909": "Pisa",
  "as roma": "Roma",
  "ss lazio": "Lazio",
  "ssc napoli": "Napoli",
  "acf fiorentina": "Fiorentina",
  "hellas verona fc": "Verona",
  "bologna fc 1909": "Bologna",
  "torino fc": "Torino",
  "genoa cfc": "Genoa",
  "atalanta bc": "Atalanta",
  "juventus fc": "Juventus",
  "us lecce": "Lecce",
  "us sassuolo calcio": "Sassuolo",
  "udinese calcio": "Udinese",
  "cagliari calcio": "Cagliari",
  "parma calcio 1913": "Parma",
  "como 1907": "Como",
  "fc kairat": "Kairat",
};

// Nomning boshi/oxiridagi klub shakli qisqartmalari (FC, CF, AFC, SSC, ...)
const AFFIX = /^(?:fc|cf|afc|sc|ac|as|ss|ssc|us|ud|cd|rc|rcd|sv|vfb|vfl|tsg|fsv|sd|uc|acf|sk|fk|ca|cfc|bc|1\.)$/i;

export function shortTeamName(name: string): string {
  const raw = name.trim().replace(/\s+/g, " ");
  const direct = OVERRIDES[raw.toLowerCase()];
  if (direct) return direct;

  const words = raw.split(" ");
  // Boshidagi va oxiridagi qisqartmalarni olib tashlaymiz, lekin kamida bitta so'z qolsin.
  while (words.length > 1 && AFFIX.test(words[0])) words.shift();
  while (words.length > 1 && AFFIX.test(words[words.length - 1])) words.pop();
  const stripped = words.join(" ");
  // "Manchester United FC" -> "Manchester United" -> lug'atda "Man United"
  return OVERRIDES[stripped.toLowerCase()] ?? stripped;
}

// Rasmda (Latin-1 shrift) chiqmaydigan belgilarni (masalan Turkcha ş, ğ) eng yaqin oddiy harfga almashtiradi.
export function latinSafe(text: string): string {
  return text
    .replace(/[ʻʼ‘’`´]/g, "'")
    .replace(/ł/g, "l")
    .replace(/Ł/g, "L")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/ı/g, "i")
    .replace(/İ/g, "I")
    .split("")
    .map((ch) => {
      if (ch.charCodeAt(0) <= 0xff) return ch;
      const base = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      return base.charCodeAt(0) <= 0xff ? base : "";
    })
    .join("");
}
