// Tur yakunida kanalga: barcha natijalar, turnir jadvali va to'purarlar
import { getScorers, getStandings, type LeagueMatch } from "./league-store";
import type { LeagueDef } from "./sports-api";
import { tgRequest } from "./telegram-api";
import { shortTeamName } from "./team-name";
import { cleanChannelId } from "./telegram";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function sendRoundDetails(def: LeagueDef, matches: LeagueMatch[], title: string): Promise<void> {
  const [standings, scorers] = await Promise.all([getStandings(def.key).catch(() => null), getScorers(def.key).catch(() => null)]);
  const results = [...matches]
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
    .map((m) => `${esc(shortTeamName(m.team1))} <b>${m.score1}:${m.score2}</b> ${esc(shortTeamName(m.team2))}`);
  const rows = standings?.tables?.[0]?.rows ?? [];
  const line = (a: string | number, team: string, p: string | number, pts: string | number) => `${String(a).padEnd(3)}${team.slice(0, 14).padEnd(15)}${String(p).padStart(3)}${String(pts).padStart(4)}`;
  const table = rows.length ? [line("#", "Jamoa", "O'", "Och"), ...rows.slice(0, 24).map((r) => line(r.pos, shortTeamName(r.team), r.played, r.points))].join("\n") : "";
  const top = (scorers?.rows ?? []).slice(0, 10).map((s, i) => `${i + 1}. ${esc(s.player)} (${esc(shortTeamName(s.team))}): <b>${s.goals}</b>`);

  const parts = [
    `📋 <b>${esc(title)}</b>\n\n⚽️ <b>Tur natijalari</b>\n${results.join("\n")}`,
    table && `📊 <b>Turnir jadvali</b>\n<pre>${esc(table)}</pre>`,
    top.length && `👟 <b>To'purarlar</b>\n${top.join("\n")}`,
  ].filter(Boolean) as string[];

  // Telegram xabari 4096 belgigacha: sig'masa, bo'laklab yuboriladi
  const messages: string[] = [];
  for (const part of parts) {
    const last = messages[messages.length - 1];
    if (last && last.length + part.length < 4000) messages[messages.length - 1] = `${last}\n\n${part}`;
    else messages.push(part);
  }
  for (const text of messages) {
    await tgRequest("sendMessage", { chat_id: cleanChannelId(process.env.TELEGRAM_CHANNEL_ID), text, parse_mode: "HTML", link_preview_options: { is_disabled: true } });
  }
}
