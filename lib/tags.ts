// Maqolalarni ligalarga va jamoalarga bog'lash: maqola tegi (yoki sarlavhasi) liga/jamoa nomiga mos kelsa,
// u shu liga/jamoa sahifasida "Yangiliklar" bo'limida chiqadi.

export function normTag(s: string): string {
  return s
    .toLocaleLowerCase("uz")
    .replace(/[ʻʼ’‘`´]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

type Taggable = { title: string; tags: string[] };

// - teg to'liq mos kelsa (har qanday uzunlikda): masalan teg "Arsenal" yoki "PL"
// - yoki sarlavhada 5+ harfli nom so'z sifatida uchrasa: masalan "Arsenal Premier Ligada yetakchi"
export function articleMatches(a: Taggable, aliases: string[]): boolean {
  const names = Array.from(new Set(aliases.map(normTag).filter(Boolean)));
  if (names.length === 0) return false;
  const tags = a.tags.map(normTag);
  if (names.some((n) => tags.includes(n))) return true;
  const title = ` ${normTag(a.title).replace(/[^\p{L}\p{N}']+/gu, " ")} `;
  return names.some((n) => n.length >= 5 && title.includes(` ${n} `));
}

// "Arsenal FC" -> "arsenal", "Manchester City FC" -> "manchester city"
export function teamAliases(...names: (string | null | undefined)[]): string[] {
  const out = new Set<string>();
  for (const raw of names) {
    if (!raw) continue;
    const base = normTag(raw);
    out.add(base);
    const stripped = base.replace(/\b(fc|afc|cf|sc|ac|as|ssc|us|rc|fk|bk|sk)\b/g, " ").replace(/\s+/g, " ").trim();
    if (stripped) out.add(stripped);
  }
  return Array.from(out);
}
