import type { BadgeGame } from "@/lib/scoring/badges";
import type { CircleRecord } from "@/server/queries/circleRecords";
import { plural } from "./playerGames";

/** Recent form across a Circle's latest finished games. Pure. */

export const CIRCLE_FORM_GAMES = 10;

export interface CircleForm {
  /** Winner names of the latest games, newest first. */
  recentWinners: string[];
  /** Most wins in the latest CIRCLE_FORM_GAMES games; null on a tie or no wins. */
  hottest: { id: string; name: string; wins: number; games: number } | null;
  summary: string[];
}

export function computeCircleForm(games: BadgeGame[]): CircleForm {
  const latest = [...games]
    .sort((a, b) => b.finishedAt.localeCompare(a.finishedAt) || b.gameId.localeCompare(a.gameId))
    .slice(0, CIRCLE_FORM_GAMES);
  const nameOf = (game: BadgeGame, id: string | null) =>
    game.players.find((p) => p.id === id)?.name ?? null;
  const recentWinners = latest.flatMap((g) => nameOf(g, g.winnerId) ?? []);

  const wins = new Map<string, { id: string; name: string; wins: number; games: number }>();
  for (const game of latest) {
    for (const p of game.players) {
      const entry = wins.get(p.id) ?? { id: p.id, name: p.name, wins: 0, games: 0 };
      entry.games++;
      if (game.winnerId === p.id) entry.wins++;
      wins.set(p.id, entry);
    }
  }
  const ranked = [...wins.values()].sort((a, b) => b.wins - a.wins);
  const hottest =
    ranked[0]?.wins && ranked[0].wins !== ranked[1]?.wins ? ranked[0] : null;

  const summary: string[] = [];
  if (!latest.length) {
    summary.push("This Circle hasn't finished a game yet.");
  } else {
    if (hottest) {
      summary.push(
        `${hottest.name} is the one to beat: ${plural(hottest.wins, "win")} in the last ${plural(latest.length, "game")}.`,
      );
    }
    if (recentWinners[0]) summary.push(`${recentWinners[0]} won the last game.`);
    let run = 0;
    while (recentWinners[run] && recentWinners[run] === recentWinners[0]) run++;
    if (run >= 2) summary.push(`That's ${run} in a row for ${recentWinners[0]}.`);
  }
  return { recentWinners, hottest, summary };
}

/** One Circle record as a sentence to read aloud. */
export function describeCircleRecord(record: CircleRecord): string {
  const who = record.playerName ?? "Someone";
  switch (record.kind) {
    case "highestRound":
      return `Highest round: ${who} with ${record.value}.`;
    case "lowestRound":
      return `Lowest round: ${who} with ${record.value}.`;
    case "mostBlitzes":
      return `Most blitzes in a game: ${who} with ${record.value}.`;
    case "biggestComeback":
      return `Biggest comeback: ${who} won from ${record.value} points down.`;
    case "longestGame":
      return `Longest game: ${plural(record.value, "round")}.`;
    case "fastestWin":
      return `Fastest win: ${who} in ${plural(record.value, "round")}.`;
  }
}

/**
 * Record watch for a game in progress: a round this game that ties or beats
 * the Circle's highest round. Records count finished games only, so the
 * record book updates when this game ends.
 */
export function recordWatch(
  records: CircleRecord[],
  players: { id: string; name: string }[],
  deltasByRound: Record<string, number[]>,
): string[] {
  const highest = records.find((r) => r.kind === "highestRound");
  if (!highest) return [];
  const lines: string[] = [];
  for (const p of players) {
    const best = Math.max(-Infinity, ...(deltasByRound[p.id] ?? []));
    if (best > highest.value) {
      lines.push(`${p.name}'s ${best} beats the Circle record round of ${highest.value}.`);
    } else if (best === highest.value) {
      lines.push(`${p.name}'s ${best} ties the Circle record round.`);
    }
  }
  return lines;
}
