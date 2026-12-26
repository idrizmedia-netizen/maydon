// O'yin borishi (gollar, kartochkalar, almashtirishlar, statistika): ESPN summary'dan
import type { MatchReport } from "./match-report";
import { shortTeamName } from "./team-name";

export type Timeline = { lines: string[]; stats: string[] };

const STATS: Record<string, string> = { possessionPct: "To'p nazorati, %", totalShots: "Zarbalar", shotsOnTarget: "Aniq zarbalar", wonCorners: "Burchak to'plari", foulsCommitted: "Qoidabuzarliklar", offsides: "Ofsayd" };

export async function getTimeline(r: MatchReport): Promise<Timeline> {
  const empty = { lines: [], stats: [] };
  const [slug, id] = r.key.split(":");
  try {
    const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/summary?event=${id}`, { cache: "no-store", signal: AbortSignal.timeout(7000) });
    if (!res.ok) return empty;
    const data = await res.json();
    const lines: string[] = [];
    for (const e of (data.keyEvents ?? []) as any[]) {
      const type = String(e.type?.text ?? "").toLowerCase();
      const names: string[] = (e.participants ?? []).map((p: any) => p.athlete?.displayName).filter(Boolean);
      const team = e.team?.displayName ? ` (${shortTeamName(e.team.displayName)})` : "";
      const min = e.clock?.displayValue ?? "";
      if (!names.length || e.shootout) continue;
      const icon = e.scoringPlay ? "⚽️" : type.includes("yellow") ? "🟨" : type.includes("red") ? "🟥" : type.includes("substitution") ? "🔄" : "";
      if (!icon) continue;
      const who = icon === "🔄" && names[1] ? `${names[0]} ⬅️ ${names[1]}` : names[0];
      const extra = e.scoringPlay ? (type.includes("own") ? " (avtogol)" : type.includes("penalty") ? " (penalti)" : "") : "";
      lines.push(`${min} ${icon} ${who}${extra}${team}`);
    }
    const teams = (data.boxscore?.teams ?? []) as any[];
    const home = teams.find((t) => t.homeAway === "home") ?? teams[0];
    const away = teams.find((t) => t !== home);
    const value = (t: any, name: string) => t?.statistics?.find((s: any) => s.name === name)?.displayValue;
    const stats = Object.entries(STATS)
      .filter(([k]) => value(home, k) !== undefined && value(away, k) !== undefined)
      .map(([k, label]) => `${label}: ${value(home, k)} – ${value(away, k)}`);
    return { lines, stats };
  } catch {
    return empty;
  }
}

// Saytdagi maqola uchun markdown
export function timelineMarkdown(t: Timeline): string {
  return [t.lines.length ? `## O'yin borishi\n\n${t.lines.map((l) => `- ${l}`).join("\n")}` : "", t.stats.length ? `## Statistika\n\n${t.stats.map((l) => `- ${l}`).join("\n")}` : ""].filter(Boolean).join("\n\n");
}

// Telegram rasm izohi 1024 belgidan oshmasligi kerak: sig'ganicha qo'shiladi (avval kartochka va gol, keyin almashtirish)
export function timelineCaption(caption: string, t: Timeline): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const at = caption.lastIndexOf("\n\n🔗");
  const head = caption.slice(0, at);
  const link = caption.slice(at);
  const keep = new Set<string>();
  let size = caption.length + 40;
  for (const l of [...t.lines.filter((x) => !x.includes("🔄")), ...t.lines.filter((x) => x.includes("🔄"))]) {
    if (size + l.length + 1 > 1024) continue;
    keep.add(l);
    size += l.length + 1;
  }
  const lines = t.lines.filter((l) => keep.has(l));
  return lines.length ? `${head}\n\n📋 <b>O'yin borishi</b>\n${esc(lines.join("\n"))}${link}` : caption;
}
