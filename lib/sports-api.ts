// Futbol musobaqalari ro'yxati va o'yinlarni avtomatik yuklash uchun umumiy turlar.
//
// Manbalar (har birining kodi alohida faylda):
//   - lib/football-data.ts  -> football-data.org: 5 yirik liga, Chempionlar Ligasi, Chempionship, Eredivisie, Primeira Liga,
//     Brasileirao, Jahon va Yevropa chempionati (jadval, to'purarlar, assistentlar bilan). Env: FOOTBALL_DATA_TOKEN.
//   - lib/espn.ts           -> ESPN (kalitsiz): Superliga, kuboklar, terma jamoalar, yoshlar, olimpiada va boshqa ligalar; gollar ham shu yerdan.
//   - lib/thesportsdb.ts    -> TheSportsDB: zaxira manba; logotiplar. Env (ixtiyoriy): THESPORTSDB_KEY.

import type { GameStatus } from "./games";

export type FetchedGame = {
  team1: string;
  team2: string;
  time: string;
  status: GameStatus;
  score1: number | null;
  score2: number | null;
  league?: string;
  // Quyidagilar faqat football-data.org'dan keladi (logotip, jadval va natijalar arxivi uchun):
  extId?: string; // musobaqa API'dagi o'yin raqami
  utcDate?: string; // o'yin boshlanish vaqti (UTC, ISO)
  matchday?: number | null; // tur raqami
  stage?: string | null; // bosqich (REGULAR_SEASON, LEAGUE_STAGE, ...)
  logo1?: string | null;
  logo2?: string | null;
};

// Nima uchun muvaffaqiyatsiz bo'lganini admin panelda aniq ko'rsatish uchun.
export type SyncFailReason = "no_key" | "http_error" | "rate_limited" | "network_error" | "not_found";
export type SyncResult =
  | { ok: true; games: FetchedGame[] }
  | { ok: false; reason: SyncFailReason; detail?: string };

export function tashkentTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Tashkent",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

// "2026-11-30" - o'yin Toshkent vaqti bilan qaysi sanaga tushishi (UTC vaqtidan)
export function tashkentDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent" }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

/* ---------- Futbol: ligalar ro'yxati (barcha manbalar uchun umumiy) ---------- */

export type LeagueKey =
  | "uzbekistan"
  | "premier-league"
  | "la-liga"
  | "serie-a"
  | "bundesliga"
  | "ligue-1"
  | "champions-league"
  | "europa-league"
  | "conference-league"
  | "afc-champions"
  | "afc-cup"
  | "world-cup"
  | "euro"
  | "nations-league"
  | "wcq-uefa"
  | "wcq-afc"
  | "olympic-football"
  | "u20-world-cup"
  | "championship"
  | "eredivisie"
  | "primeira-liga"
  | "super-lig"
  | "saudi-pro-league"
  | "mls"
  | "brasileirao"
  | "copa-del-rey"
  | "fa-cup"
  | "efl-cup"
  | "dfb-pokal"
  | "coppa-italia"
  | "coupe-de-france"
  | "turkish-cup"
  | "supercoppa"
  | "la-liga-2"
  | "serie-b"
  | "bundesliga-2"
  | "ligue-2"
  | "supercopa-espana"
  | "dfl-supercup"
  | "trophee-champions"
  | "community-shield"
  | "turkish-super-cup"
  | "portugal-supertaca"
  | "johan-cruyff-shield";

// football-data.org (jadval, to'purarlar bilan) | TheSportsDB | faqat ESPN (o'yinlar, natijalar, jadval)
export type LeagueSource = "football-data" | "thesportsdb" | "espn";

// Sayt bo'limlari (ligalar sahifasi va yon panel shu guruhlar bilan ko'rsatiladi)
export type LeagueGroup = "top" | "kuboklar" | "milliy-kuboklar" | "uzbekiston" | "terma" | "yoshlar" | "boshqa";
export const LEAGUE_GROUPS: { key: LeagueGroup; label: string }[] = [
  { key: "top", label: "Top-5 chempionat" },
  { key: "kuboklar", label: "Yevropa kuboklari" },
  { key: "milliy-kuboklar", label: "Milliy kuboklar (Ispaniya, Angliya, Germaniya...)" },
  { key: "uzbekiston", label: "O'zbekiston va Osiyo" },
  { key: "terma", label: "Terma jamoalar va jahon turnirlari" },
  { key: "yoshlar", label: "Yoshlar va olimpiada" },
  { key: "boshqa", label: "Boshqa mashhur ligalar" },
];

export type LeagueDef = {
  key: LeagueKey;
  label: string;
  source: LeagueSource;
  short: string; // belgi ichidagi qisqa yozuv (UZ, PL, ...) - bayroq emoji Windows'da chiqmagani uchun
  color: string; // belgi foni (liga rangi)
  sub: string; // ligalar sahifasidagi kichik yozuv (davlat/hudud)
  footballDataCode?: string; // football-data.org musobaqa kodi (source: "football-data")
  theSportsDbMatch?: RegExp; // TheSportsDB'dagi strLeague nomiga moslashtirish uchun (source: "thesportsdb")
  theSportsDbId?: string; // TheSportsDB liga raqami (bilsak): logotipni shu orqali to'g'ridan-to'g'ri topamiz
  apiFootball?: { id: number; name: RegExp }; // API-Football liga raqami va nomi (ikkalasi mos kelsagina o'yinlar olinadi)
  espnAlt?: string[]; // ESPN kodi aniq bo'lmagan musobaqalar uchun zaxira kodlar (birinchisi ishlamasa sinaladi)
  espnSlug?: string; // ESPN'dagi liga kodi (lib/espn.ts): kalitsiz, TheSportsDB ishlamaganda asosiy manba
  aliases: string[]; // maqola tegi/sarlavhasida shu so'zlar uchrasa, maqola shu ligaga tegishli hisoblanadi
  group: LeagueGroup; // sayt bo'limi
  category: string; // avto-maqola shu kategoriyaga tushadi (lib/config.ts)
};

// Tartib muhim: bu musobaqalarning ahamiyat tartibi (avto-maqola va yon panelda shu tartibda).
// ESPN kodlari (espnSlug) - o'yinlar, natijalar, jadvallar va gol urganlar uchun; football-data - to'purarlar va assistentlar uchun.
export const FOOTBALL_LEAGUES: LeagueDef[] = [
  { key: "premier-league", label: "Angliya - Premier Liga", source: "football-data", short: "PL", color: "#4B1D7A", sub: "Angliya", footballDataCode: "PL", espnSlug: "eng.1", group: "top", category: "chempionatlar", aliases: ["premier liga","premier league","angliya premier ligasi","apl"] },
  { key: "la-liga", label: "Ispaniya - La Liga", source: "football-data", short: "LL", color: "#D9501E", sub: "Ispaniya", footballDataCode: "PD", espnSlug: "esp.1", group: "top", category: "chempionatlar", aliases: ["la liga","laliga","ispaniya la ligasi","primera"] },
  { key: "serie-a", label: "Italiya - Seriya A", source: "football-data", short: "SA", color: "#0A6FB8", sub: "Italiya", footballDataCode: "SA", espnSlug: "ita.1", group: "top", category: "chempionatlar", aliases: ["seriya a","serie a","italiya seriya a"] },
  { key: "bundesliga", label: "Germaniya - Bundesliga", source: "football-data", short: "BL", color: "#C8102E", sub: "Germaniya", footballDataCode: "BL1", espnSlug: "ger.1", group: "top", category: "chempionatlar", aliases: ["bundesliga","germaniya bundesligasi"] },
  { key: "ligue-1", label: "Fransiya - Ligue 1", source: "football-data", short: "L1", color: "#1F3A8A", sub: "Fransiya", footballDataCode: "FL1", espnSlug: "fra.1", group: "top", category: "chempionatlar", aliases: ["ligue 1","liga 1","fransiya ligue 1"] },
  { key: "champions-league", label: "UEFA Chempionlar Ligasi", source: "football-data", short: "UCL", color: "#0B1F5C", sub: "Yevropa", footballDataCode: "CL", espnSlug: "uefa.champions", group: "kuboklar", category: "chempionatlar", aliases: ["chempionlar ligasi","champions league","uefa chempionlar ligasi","uefa champions league"] },
  { key: "europa-league", label: "UEFA Yevropa Ligasi", source: "thesportsdb", short: "UEL", color: "#E8771A", sub: "Yevropa", theSportsDbMatch: /europa league/i, apiFootball: { id: 3, name: /^uefa europa league$|^europa league$/i }, espnSlug: "uefa.europa", group: "kuboklar", category: "chempionatlar", aliases: ["yevropa ligasi","europa league","uefa yevropa ligasi","uefa europa league"] },
  { key: "conference-league", label: "UEFA Konferensiya Ligasi", source: "espn", short: "UECL", color: "#1E9E5A", sub: "Yevropa", apiFootball: { id: 848, name: /conference/i }, espnSlug: "uefa.europa.conf", group: "kuboklar", category: "chempionatlar", aliases: ["konferensiya ligasi","conference league","uefa konferensiya ligasi"] },
  { key: "uzbekistan", label: "O'zbekiston Superligasi", source: "thesportsdb", short: "UZ", color: "#0F8FB8", sub: "O'zbekiston", theSportsDbMatch: /uzbekistan/i, theSportsDbId: "4794", espnSlug: "uzb.1", group: "uzbekiston", category: "uzbekiston", aliases: ["superliga","o'zbekiston superligasi","uzbekistan super league","o'zbekiston chempionati"] },
  { key: "afc-champions", label: "AFC Chempionlar Ligasi", source: "espn", short: "ACL", color: "#B8860B", sub: "Osiyo", espnSlug: "afc.champions", group: "uzbekiston", category: "uzbekiston", aliases: ["afc chempionlar ligasi","afc champions league","osiyo chempionlar ligasi"] },
  { key: "afc-cup", label: "AFC Chempionlar Ligasi 2", source: "espn", short: "AC2", color: "#7A5C12", sub: "Osiyo", espnSlug: "afc.cup", group: "uzbekiston", category: "uzbekiston", aliases: ["afc kubogi","afc cup","afc chempionlar ligasi 2"] },
  { key: "world-cup", label: "FIFA Jahon chempionati", source: "football-data", short: "WC", color: "#8C1D40", sub: "Jahon", footballDataCode: "WC", espnSlug: "fifa.world", group: "terma", category: "terma", aliases: ["jahon chempionati","world cup","fifa jahon chempionati"] },
  { key: "euro", label: "UEFA Yevropa chempionati", source: "football-data", short: "EURO", color: "#003DA5", sub: "Yevropa", footballDataCode: "EC", espnSlug: "uefa.euro", group: "terma", category: "terma", aliases: ["yevropa chempionati","yevro","euro"] },
  { key: "nations-league", label: "UEFA Millatlar ligasi", source: "espn", short: "UNL", color: "#2B6CB0", sub: "Yevropa", espnSlug: "uefa.nations", group: "terma", category: "terma", aliases: ["millatlar ligasi","nations league"] },
  { key: "wcq-uefa", label: "Jahon chempionati saralash (Yevropa)", source: "espn", short: "WCQ", color: "#6B2D5C", sub: "Yevropa", espnSlug: "fifa.worldq.uefa", group: "terma", category: "terma", aliases: ["jahon chempionati saralash","saralash o'yinlari"] },
  { key: "wcq-afc", label: "Jahon chempionati saralash (Osiyo)", source: "espn", short: "WCQ", color: "#9C3D54", sub: "Osiyo", espnSlug: "fifa.worldq.afc", group: "terma", category: "terma", aliases: ["osiyo saralash","jahon chempionati osiyo saralash"] },
  { key: "olympic-football", label: "Olimpiada futbol turniri", source: "espn", short: "OLY", color: "#0085C7", sub: "Yoshlar (U-23)", espnSlug: "fifa.olympics", group: "yoshlar", category: "yoshlar", aliases: ["olimpiada","olimpiada futboli","olympic football"] },
  { key: "u20-world-cup", label: "FIFA U-20 Jahon chempionati", source: "espn", short: "U20", color: "#D4572B", sub: "Yoshlar", espnSlug: "fifa.world.u20", group: "yoshlar", category: "yoshlar", aliases: ["yoshlar jahon chempionati","u-20","u20 jahon chempionati"] },
  { key: "championship", label: "Angliya - Chempionship", source: "football-data", short: "EFL", color: "#0C2D5E", sub: "Angliya", footballDataCode: "ELC", espnSlug: "eng.2", group: "boshqa", category: "chempionatlar", aliases: ["chempionship","championship","efl chempionship"] },
  { key: "eredivisie", label: "Niderlandiya - Eredivisie", source: "football-data", short: "ERE", color: "#E4572E", sub: "Niderlandiya", footballDataCode: "DED", espnSlug: "ned.1", group: "boshqa", category: "chempionatlar", aliases: ["eredivisie","niderlandiya chempionati"] },
  { key: "primeira-liga", label: "Portugaliya - Primeira Liga", source: "football-data", short: "PRI", color: "#0B6E4F", sub: "Portugaliya", footballDataCode: "PPL", espnSlug: "por.1", group: "boshqa", category: "chempionatlar", aliases: ["primeira liga","portugaliya chempionati"] },
  { key: "super-lig", label: "Turkiya - Super Liga", source: "espn", short: "TSL", color: "#C8102E", sub: "Turkiya", apiFootball: { id: 203, name: /s[uü]per lig/i }, espnSlug: "tur.1", group: "boshqa", category: "chempionatlar", aliases: ["super liga turkiya","turkiya super ligasi","super lig"] },
  { key: "saudi-pro-league", label: "Saudiya Arabistoni - Pro Liga", source: "espn", short: "SPL", color: "#0B7A3E", sub: "Saudiya Arabistoni", espnSlug: "ksa.1", group: "boshqa", category: "chempionatlar", aliases: ["saudiya pro ligasi","saudi pro league"] },
  { key: "mls", label: "AQSh - MLS", source: "espn", short: "MLS", color: "#1D2A57", sub: "AQSh", espnSlug: "usa.1", group: "boshqa", category: "chempionatlar", aliases: ["mls","major league soccer"] },
  { key: "brasileirao", label: "Braziliya - Brasileirao", source: "football-data", short: "BRA", color: "#2E8B2E", sub: "Braziliya", footballDataCode: "BSA", espnSlug: "bra.1", group: "boshqa", category: "chempionatlar", aliases: ["brasileirao","braziliya chempionati"] },
  // Milliy kuboklar (ESPN): natijalar, jadval (guruh/bosqich) va avto-maqolalar. Jamoa reytingi ularning chempionatdagi o'rniga qarab olinadi (lib/team-rating.ts).
  { key: "copa-del-rey", label: "Ispaniya - Qirol kubogi", source: "espn", short: "CDR", color: "#B5121B", sub: "Ispaniya", espnSlug: "esp.copa_del_rey", group: "milliy-kuboklar", category: "chempionatlar", aliases: ["qirol kubogi","ispaniya kubogi","copa del rey"] },
  { key: "fa-cup", label: "Angliya - FA kubogi", source: "espn", short: "FAC", color: "#D71920", sub: "Angliya", espnSlug: "eng.fa", group: "milliy-kuboklar", category: "chempionatlar", aliases: ["fa kubogi","angliya kubogi","fa cup"] },
  { key: "efl-cup", label: "Angliya - Liga kubogi", source: "espn", short: "EFL", color: "#00205B", sub: "Angliya", espnSlug: "eng.league_cup", group: "milliy-kuboklar", category: "chempionatlar", aliases: ["liga kubogi","efl kubogi","carabao cup","efl cup"] },
  { key: "dfb-pokal", label: "Germaniya - DFB kubogi", source: "espn", short: "DFB", color: "#B3141D", sub: "Germaniya", espnSlug: "ger.dfb_pokal", group: "milliy-kuboklar", category: "chempionatlar", aliases: ["dfb kubogi","germaniya kubogi","dfb pokal"] },
  { key: "coppa-italia", label: "Italiya - Kubok", source: "espn", short: "CIT", color: "#1A6FB5", sub: "Italiya", espnSlug: "ita.coppa_italia", group: "milliy-kuboklar", category: "chempionatlar", aliases: ["italiya kubogi","coppa italia"] },
  { key: "coupe-de-france", label: "Fransiya - Kubok", source: "espn", short: "CDF", color: "#1F4E9C", sub: "Fransiya", espnSlug: "fra.coupe_de_france", group: "milliy-kuboklar", category: "chempionatlar", aliases: ["fransiya kubogi","coupe de france"] },
  { key: "turkish-cup", label: "Turkiya - Kubok", source: "espn", short: "TUK", color: "#B3141D", sub: "Turkiya", apiFootball: { id: 206, name: /turkish cup|t[uü]rkiye kupas/i }, espnSlug: "tur.cup", espnAlt: ["tur.turkish_cup", "tur.ziraat_cup"], theSportsDbMatch: /turkish cup|turkiye kupasi|ziraat/i, group: "milliy-kuboklar", category: "chempionatlar", aliases: ["turkiya kubogi","ziraat kubogi","turkish cup","ziraat turkiye kupasi"] },
  { key: "supercoppa", label: "Italiya - Superkubok", source: "espn", short: "ISC", color: "#0F4C81", sub: "Italiya", apiFootball: { id: 547, name: /super ?cup|supercoppa/i }, espnSlug: "ita.super_cup", espnAlt: ["ita.supercoppa"], theSportsDbMatch: /supercoppa|italian super cup/i, group: "milliy-kuboklar", category: "chempionatlar", aliases: ["italiya superkubogi","superkubok","supercoppa","italian super cup"] },
  { key: "la-liga-2", label: "Ispaniya - La Liga 2", source: "espn", short: "LL2", color: "#E3772F", sub: "Ispaniya", espnSlug: "esp.2", espnAlt: ["esp.segunda"], theSportsDbMatch: /spanish la liga 2|segunda divisi/i, group: "boshqa", category: "chempionatlar", aliases: ["la liga 2","segunda","ispaniya ikkinchi liga"] },
  { key: "serie-b", label: "Italiya - Seriya B", source: "espn", short: "SB", color: "#2D8BC9", sub: "Italiya", espnSlug: "ita.2", theSportsDbMatch: /italian serie b/i, group: "boshqa", category: "chempionatlar", aliases: ["seriya b","serie b","italiya seriya b"] },
  { key: "bundesliga-2", label: "Germaniya - 2. Bundesliga", source: "espn", short: "BL2", color: "#D8434E", sub: "Germaniya", espnSlug: "ger.2", theSportsDbMatch: /2\. bundesliga|german 2/i, group: "boshqa", category: "chempionatlar", aliases: ["2 bundesliga","bundesliga 2","germaniya ikkinchi bundesliga"] },
  { key: "ligue-2", label: "Fransiya - Ligue 2", source: "espn", short: "L2", color: "#3F5FB0", sub: "Fransiya", espnSlug: "fra.2", theSportsDbMatch: /french ligue 2/i, group: "boshqa", category: "chempionatlar", aliases: ["ligue 2","fransiya ligue 2"] },
  { key: "community-shield", label: "Angliya - Superkubok", source: "espn", short: "ECS", color: "#1D3E8A", sub: "Angliya", espnSlug: "eng.charity", espnAlt: ["eng.community_shield"], theSportsDbMatch: /community shield/i, group: "milliy-kuboklar", category: "chempionatlar", aliases: ["angliya superkubogi","community shield","charity shield"] },
  { key: "supercopa-espana", label: "Ispaniya - Superkubok", source: "espn", short: "SUP", color: "#C41E2D", sub: "Ispaniya", espnSlug: "esp.super_cup", espnAlt: ["esp.supercopa"], theSportsDbMatch: /supercopa|spanish super cup/i, group: "milliy-kuboklar", category: "chempionatlar", aliases: ["ispaniya superkubogi","supercopa","spanish super cup"] },
  { key: "dfl-supercup", label: "Germaniya - Superkubok", source: "espn", short: "DSC", color: "#9E1B26", sub: "Germaniya", espnSlug: "ger.super_cup", espnAlt: ["ger.supercup"], theSportsDbMatch: /german super cup|dfl.supercup/i, group: "milliy-kuboklar", category: "chempionatlar", aliases: ["germaniya superkubogi","dfl supercup","german super cup"] },
  { key: "trophee-champions", label: "Fransiya - Superkubok", source: "espn", short: "FSC", color: "#2A4FA3", sub: "Fransiya", espnSlug: "fra.super_cup", espnAlt: ["fra.trophee_champions"], theSportsDbMatch: /trophee des champions|french super cup/i, group: "milliy-kuboklar", category: "chempionatlar", aliases: ["fransiya superkubogi","trophee des champions"] },
  { key: "turkish-super-cup", label: "Turkiya - Superkubok", source: "espn", short: "TSC", color: "#A5121B", sub: "Turkiya", espnSlug: "tur.super_cup", espnAlt: ["tur.supercup"], theSportsDbMatch: /turkish super cup/i, group: "milliy-kuboklar", category: "chempionatlar", aliases: ["turkiya superkubogi","turkish super cup"] },
  { key: "portugal-supertaca", label: "Portugaliya - Superkubok", source: "espn", short: "PSC", color: "#0B6E4F", sub: "Portugaliya", espnSlug: "por.super_cup", espnAlt: ["por.supertaca"], theSportsDbMatch: /supertaca|portuguese super cup/i, group: "milliy-kuboklar", category: "chempionatlar", aliases: ["portugaliya superkubogi","supertaca"] },
  { key: "johan-cruyff-shield", label: "Niderlandiya - Superkubok", source: "espn", short: "NSC", color: "#E4572E", sub: "Niderlandiya", espnSlug: "ned.super_cup", espnAlt: ["ned.supercup"], theSportsDbMatch: /johan cruijff|johan cruyff|dutch super cup/i, group: "milliy-kuboklar", category: "chempionatlar", aliases: ["niderlandiya superkubogi","johan cruyff shield"] },
];

// O'yinlar markazidagi yon panel va "Ligalar" sahifasi uchun ro'yxat (faqat futbol musobaqalari).
// `filter` - /oyinlar?liga=... filtrida ishlatiladigan qiymat (o'yinning `league` maydoniga mos keladi).
export type GameCenterItem = { label: string; filter: string; short: string; color: string; sub: string; key?: string; logo?: string; group?: LeagueGroup };

export const GAME_CENTER_ITEMS: GameCenterItem[] = FOOTBALL_LEAGUES.map((l) => ({
  label: l.label,
  filter: l.label,
  short: l.short,
  color: l.color,
  sub: l.sub,
  key: l.key as string,
  group: l.group,
}));
