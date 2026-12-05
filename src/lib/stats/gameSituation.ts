import {
  findLeadChanges,
  type ScoredGameSeries,
} from "@/lib/scoring/gameHighlights";
import { plural, round1 } from "./playerGames";

/**
 * Where a game stands between rounds, for live commentary: the gap to the
 * leader, each player's pace, runs of blitzes and who could finish next
 * round. Pure; built from buildScoredGameSeries(game).
 */

/** Pace looks at the latest rounds, where a player's current run shows. */
export const PACE_ROUNDS = 3;

export interface SituationPlayer {
  id: string;
  name: string;
  total: number;
  /** 1-based; tied players share a place. */
  place: number;
  behindLeader: number;
  pointsToWin: number;
  lastRound: number | null;
  /** Average of the latest PACE_ROUNDS rounds. */
  pace: number | null;
  /** Rounds to the target at the current pace; null if not gaining. */
  roundsToWinAtPace: number | null;
  /** Their best round this game would take them to the target. */
  withinBestRound: boolean;
  /** Consecutive blitzes ending with the latest round. */
  blitzRun: number;
}

export interface GameSituation {
  roundsPlayed: number;
  winThreshold: number;
  finished: boolean;
  players: SituationPlayer[];
  /** null while tied at the top or before the first round. */
  leaderId: string | null;
  leadMargin: number;
  leadChanges: number;
  /** Top scorer of the latest round, null on a tie. */
  lastRoundTop: { id: string; score: number } | null;
  summary: string[];
}

export function computeGameSituation(
  series: Pick<ScoredGameSeries, "players" | "scoresByRound" | "deltasByRound" | "blitzByRound">,
  winThreshold: number,
  finished: boolean,
): GameSituation {
  const { players, scoresByRound, deltasByRound, blitzByRound } = series;
  const roundsPlayed = Math.max(0, ...players.map((p) => scoresByRound[p.id]?.length ?? 0));
  const totals = players.map((p) => scoresByRound[p.id]?.at(-1) ?? 0);
  const top = Math.max(0, ...totals);

  const rows: SituationPlayer[] = players.map((p, i) => {
    const total = totals[i];
    const deltas = deltasByRound[p.id] ?? [];
    const latest = deltas.slice(-PACE_ROUNDS);
    const pace = latest.length ? round1(latest.reduce((a, b) => a + b, 0) / latest.length) : null;
    const pointsToWin = Math.max(winThreshold - total, 0);
    const piles = blitzByRound[p.id] ?? [];
    let blitzRun = 0;
    for (let r = piles.length - 1; r >= 0 && piles[r] === 0; r--) blitzRun++;
    return {
      id: p.id,
      name: p.name,
      total,
      place: 1 + totals.filter((t) => t > total).length,
      behindLeader: top - total,
      pointsToWin,
      lastRound: deltas.at(-1) ?? null,
      pace,
      roundsToWinAtPace:
        pointsToWin === 0 ? 0 : pace && pace > 0 ? Math.ceil(pointsToWin / pace) : null,
      withinBestRound: deltas.length > 0 && pointsToWin > 0 && Math.max(...deltas) >= pointsToWin,
      blitzRun,
    };
  });
  rows.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

  const leaders = rows.filter((r) => r.place === 1);
  const leaderId = roundsPlayed && leaders.length === 1 ? leaders[0].id : null;
  const second = rows.find((r) => r.place > 1);
  const lastScores = rows.map((r) => r.lastRound ?? -Infinity);
  const bestLast = Math.max(...lastScores);
  const lastTop = rows.filter((r) => r.lastRound === bestLast);

  const situation: Omit<GameSituation, "summary"> = {
    roundsPlayed,
    winThreshold,
    finished,
    players: rows,
    leaderId,
    leadMargin: leaderId && second ? top - second.total : 0,
    leadChanges: findLeadChanges(players, scoresByRound).length,
    lastRoundTop:
      roundsPlayed && lastTop.length === 1 ? { id: lastTop[0].id, score: bestLast } : null,
  };
  return { ...situation, summary: summarizeSituation(situation) };
}

function summarizeSituation(s: Omit<GameSituation, "summary">): string[] {
  if (!s.roundsPlayed) return [`No rounds yet. First to ${s.winThreshold} wins.`];
  const byId = new Map(s.players.map((p) => [p.id, p]));
  const lines: string[] = [];
  const leader = s.leaderId ? byId.get(s.leaderId)! : null;

  if (s.finished) {
    if (leader) lines.push(`${leader.name} won by ${plural(s.leadMargin, "point")}.`);
  } else if (leader) {
    lines.push(
      `${leader.name} leads by ${plural(s.leadMargin, "point")} and needs ${leader.pointsToWin} more.`,
    );
  } else {
    const tied = s.players.filter((p) => p.place === 1).map((p) => p.name);
    lines.push(`${tied.join(" and ")} are tied for the lead on ${s.players[0].total}.`);
  }

  if (s.lastRoundTop) {
    const top = byId.get(s.lastRoundTop.id)!;
    lines.push(`${top.name} took round ${s.roundsPlayed} with ${s.lastRoundTop.score}.`);
  }
  for (const p of s.players) {
    if (p.blitzRun >= 2) lines.push(`${p.name} has blitzed ${p.blitzRun} rounds running.`);
  }
  if (s.leadChanges >= 2) {
    lines.push(`The lead has changed hands ${plural(s.leadChanges, "time")}.`);
  }
  if (!s.finished) {
    const closers = s.players.filter((p) => p.withinBestRound);
    if (closers.length) {
      lines.push(
        `${closers.map((p) => p.name).join(" and ")} could finish it next round with a big one.`,
      );
    } else if (leader?.roundsToWinAtPace && s.roundsPlayed >= 2) {
      lines.push(
        `At this pace ${leader.name} gets there in about ${plural(leader.roundsToWinAtPace, "more round")}.`,
      );
    }
  }
  return lines;
}
