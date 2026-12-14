// Qo'lda o'yinlarni ko'plab qo'shish uchun matnni tahlil qiladi. API bermaydigan musobaqalar (masalan
// O'zbekiston Superligasi) jadvalini saytdan yoki Telegramdan nusxalab, bitta oynaga joylash mumkin.
//
// Har qatorda bitta o'yin. Qabul qilinadigan ko'rinishlar:
//   18:00 Pakhtakor - Nasaf
//   Pakhtakor - Nasaf 18:00
//   Pakhtakor 2:1 Nasaf            (hisob bilan, o'yin tugagan deb olinadi)
//   Pakhtakor - Nasaf 2:1
//   Pakhtakor vs Nasaf

export type BulkGame = { team1: string; team2: string; time: string; score1: number | null; score2: number | null };
export type BulkParse = { games: BulkGame[]; skipped: string[] };

const TIME = /(?<!\d)([01]?\d|2[0-3]):([0-5]\d)(?!\d)/;

export function parseBulkGames(text: string, limit = 80): BulkParse {
  const games: BulkGame[] = [];
  const skipped: string[] = [];

  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim().replace(/\s+/g, " ");
    if (!line) continue;
    if (games.length >= limit) {
      skipped.push(raw.trim());
      continue;
    }

    // Vaqt (masalan 18:00): ikki xonali daqiqa bilan, hisob (2:1) bilan adashmaydi
    let time = "";
    const tm = TIME.exec(line);
    if (tm) {
      time = `${tm[1].padStart(2, "0")}:${tm[2]}`;
      line = (line.slice(0, tm.index) + " " + line.slice(tm.index + tm[0].length)).replace(/\s+/g, " ").trim();
    }
    line = line.replace(/^[\s,;.\-–—|]+|[\s,;.\-–—|]+$/g, "");

    let team1 = "";
    let team2 = "";
    let score1: number | null = null;
    let score2: number | null = null;

    // 1) "Jamoa 1  2:1  Jamoa 2"
    const mid = /^(.+?)\s+(\d{1,2})\s*[:\-–]\s*(\d{1,2})\s+(.+)$/.exec(line);
    if (mid) {
      team1 = mid[1];
      score1 = Number(mid[2]);
      score2 = Number(mid[3]);
      team2 = mid[4];
    } else {
      // 2) "Jamoa 1 - Jamoa 2" (oxirida hisob bo'lishi mumkin)
      const parts = line.split(/\s+(?:-|–|—|vs\.?|v)\s+/i);
      if (parts.length === 2) {
        team1 = parts[0];
        team2 = parts[1];
        const tail = /^(.+?)\s+(\d{1,2})\s*[:\-–]\s*(\d{1,2})$/.exec(team2);
        if (tail) {
          team2 = tail[1];
          score1 = Number(tail[2]);
          score2 = Number(tail[3]);
        }
      }
    }

    team1 = team1.replace(/\s+/g, " ").trim();
    team2 = team2.replace(/\s+/g, " ").trim();
    if (!team1 || !team2 || team1.length > 60 || team2.length > 60) {
      skipped.push(raw.trim());
      continue;
    }
    games.push({ team1, team2, time, score1, score2 });
  }
  return { games, skipped };
}
