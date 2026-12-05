import type { BadgeGame } from "@/lib/scoring/badges";
import { plural, round1 } from "./playerGames";

/**
 * Head-to-head between the player and one opponent, from the finished games
 * they both sat in. "Ahead" compares final totals, so it counts every game,
 * not only the ones either of them won.
 */

export interface Opponent {
  id: string;
  name: string;
  gamesTogether: number;
}

export interface Meeting {
  gameId: string;
  at: string;
  myTotal: number;
  theirTotal: number;
  /** null when neither of them won the game. */
  winnerIsMe: boolean | null;
}

export interface HeadToHead {
  opponent: Opponent;
  gamesTogether: number;
  /** Games the player finished with more points than the opponent. */
  aheadCount: number;
  behindCount: number;
  tiedCount: number;
  /** Games the player won outright with the opponent at the table. */
  myWins: number;
  theirWins: number;
  /** Average of (my total - their total). */
  averageMargin: number;
  /** Newest first: consecutive games one of them finished ahead. */
  currentRun: { leaderIsMe: boolean; length: number } | null;
  lastMeeting: Meeting | null;
  myBiggestWin: Meeting | null;
  theirBiggestWin: Meeting | null;
  /** Newest first, at most RECENT_MEETINGS. */
  recentMeetings: Meeting[];
  summary: string[];
}

export const RECENT_MEETINGS = 10;

const total = (game: BadgeGame, id: string) => game.scoresByRound[id]?.at(-1) ?? 0;

const newestFirst = (games: BadgeGame[]) =>
  [...games].sort(
    (a, b) => b.finishedAt.localeCompare(a.finishedAt) || b.gameId.localeCompare(a.gameId),
  );

/** Everyone the player has finished a game with, most games first. */
export function listOpponents(games: BadgeGame[], playerId: string): Opponent[] {
  const byId = new Map<string, Opponent>();
  for (const game of newestFirst(games)) {
    if (!game.players.some((p) => p.id === playerId)) continue;
    for (const p of game.players) {
      if (p.id === playerId) continue;
      // The newest game's name wins, so renamed players read as they are now.
      const entry = byId.get(p.id) ?? { id: p.id, name: p.name, gamesTogether: 0 };
      entry.gamesTogether++;
      byId.set(p.id, entry);
    }
  }
  return [...byId.values()].sort(
    (a, b) => b.gamesTogether - a.gamesTogether || a.name.localeCompare(b.name),
  );
}

const normalize = (name: string) =>
  name.normalize("NFKD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

/**
 * Opponents whose name matches what was said: an exact match first, then a
 * name that starts with it, then one that contains it. Several results mean
 * the caller should ask which one.
 */
export function matchOpponents(opponents: Opponent[], spoken: string): Opponent[] {
  const query = normalize(spoken);
  if (!query) return [];
  for (const test of [
    (n: string) => n === query,
    (n: string) => n.startsWith(query) || n.split(/\s+/).some((w) => w.startsWith(query)),
    (n: string) => n.includes(query),
  ]) {
    const found = opponents.filter((o) => test(normalize(o.name)));
    if (found.length) return found;
  }
  return [];
}

export function computeHeadToHead(
  games: BadgeGame[],
  playerId: string,
  opponent: Opponent,
): HeadToHead {
  const meetings: Meeting[] = newestFirst(games)
    .filter(
      (g) =>
        g.players.some((p) => p.id === playerId) &&
        g.players.some((p) => p.id === opponent.id),
    )
    .map((g) => ({
      gameId: g.gameId,
      at: g.finishedAt,
      myTotal: total(g, playerId),
      theirTotal: total(g, opponent.id),
      winnerIsMe:
        g.winnerId === playerId ? true : g.winnerId === opponent.id ? false : null,
    }));

  const margin = (m: Meeting) => m.myTotal - m.theirTotal;
  let currentRun: HeadToHead["currentRun"] = null;
  const first = meetings.find((m) => margin(m) !== 0);
  if (first && margin(meetings[0]) !== 0) {
    const leaderIsMe = margin(first) > 0;
    const end = meetings.findIndex((m) => margin(m) === 0 || margin(m) > 0 !== leaderIsMe);
    currentRun = { leaderIsMe, length: end === -1 ? meetings.length : end };
  }
  const biggest = (sign: 1 | -1) => {
    let best: Meeting | null = null;
    // Oldest first, so the first game to set it keeps it.
    for (const m of [...meetings].reverse()) {
      if (sign * margin(m) > 0 && (!best || sign * margin(m) > sign * margin(best))) best = m;
    }
    return best;
  };

  const result: Omit<HeadToHead, "summary"> = {
    opponent: { ...opponent, gamesTogether: meetings.length },
    gamesTogether: meetings.length,
    aheadCount: meetings.filter((m) => margin(m) > 0).length,
    behindCount: meetings.filter((m) => margin(m) < 0).length,
    tiedCount: meetings.filter((m) => margin(m) === 0).length,
    myWins: meetings.filter((m) => m.winnerIsMe === true).length,
    theirWins: meetings.filter((m) => m.winnerIsMe === false).length,
    averageMargin: meetings.length
      ? round1(meetings.reduce((s, m) => s + margin(m), 0) / meetings.length)
      : 0,
    currentRun,
    lastMeeting: meetings[0] ?? null,
    myBiggestWin: biggest(1),
    theirBiggestWin: biggest(-1),
    recentMeetings: meetings.slice(0, RECENT_MEETINGS),
  };
  return { ...result, summary: summarizeHeadToHead(result) };
}

function summarizeHeadToHead(h: Omit<HeadToHead, "summary">): string[] {
  const name = h.opponent.name;
  if (!h.gamesTogether) return [`You haven't finished a game with ${name} yet.`];
  const lines: string[] = [];
  const lead =
    h.aheadCount > h.behindCount
      ? `You lead ${h.aheadCount} to ${h.behindCount}`
      : h.aheadCount < h.behindCount
        ? `${name} leads ${h.behindCount} to ${h.aheadCount}`
        : `It's level at ${h.aheadCount} each`;
  lines.push(
    `${lead}: that's who finished with more points across ${plural(h.gamesTogether, "game")} together.`,
  );
  if (h.myWins || h.theirWins) {
    lines.push(`Outright wins: you ${h.myWins}, ${name} ${h.theirWins}.`);
  }
  if (h.averageMargin) {
    lines.push(
      h.averageMargin > 0
        ? `You finish ${h.averageMargin} points ahead on average.`
        : `${name} finishes ${-h.averageMargin} points ahead on average.`,
    );
  }
  if (h.currentRun && h.currentRun.length >= 2) {
    lines.push(
      h.currentRun.leaderIsMe
        ? `You've finished ahead the last ${h.currentRun.length} times.`
        : `${name} has finished ahead the last ${h.currentRun.length} times.`,
    );
  }
  if (h.lastMeeting) {
    const m = h.lastMeeting;
    lines.push(
      m.myTotal === m.theirTotal
        ? `Last time you tied on ${m.myTotal}.`
        : `Last time: you ${m.myTotal}, ${name} ${m.theirTotal}.`,
    );
  }
  return lines;
}
