import { Trophy } from "lucide-react";
import { PlayerMark } from "../PlayerMark";
import { type PlayerWithScore } from "../types";
import { ChartCard } from "./ChartCard";

interface RoundMvpsCardProps {
  players: PlayerWithScore[];
  deltasByRound: Record<string, number[]>; // playerId -> delta per round
  /** false marks a round with no saved score for that player. */
  scoredByRound?: Record<string, boolean[]>;
}

export interface RoundMvpSummary {
  /** Player ids with the top score in each round; ties share the round. */
  mvpsByRound: string[][];
  /** Rounds won (outright or shared) per player id. */
  winsByPlayer: Record<string, number>;
}

export function computeRoundMvps(
  players: PlayerWithScore[],
  deltasByRound: Record<string, number[]>,
  scoredByRound?: Record<string, boolean[]>,
): RoundMvpSummary {
  const roundCount = Math.max(
    0,
    ...players.map((p) => deltasByRound[p.id]?.length ?? 0),
  );
  const winsByPlayer: Record<string, number> = Object.fromEntries(
    players.map((p) => [p.id, 0]),
  );
  const mvpsByRound: string[][] = [];

  for (let round = 0; round < roundCount; round++) {
    let best = -Infinity;
    let mvps: string[] = [];
    for (const player of players) {
      const delta = deltasByRound[player.id]?.[round];
      // A player without a saved score did not "score zero" that round.
      // Typed round totals still count: the MVP is decided by score alone.
      if (delta === undefined || scoredByRound?.[player.id]?.[round] === false)
        continue;
      if (delta > best) {
        best = delta;
        mvps = [player.id];
      } else if (delta === best) {
        mvps.push(player.id);
      }
    }
    mvpsByRound.push(mvps);
    for (const id of mvps) winsByPlayer[id] += 1;
  }

  return { mvpsByRound, winsByPlayer };
}

export function RoundMvpsCard({
  players,
  deltasByRound,
  scoredByRound,
}: RoundMvpsCardProps) {
  const { mvpsByRound, winsByPlayer } = computeRoundMvps(
    players,
    deltasByRound,
    scoredByRound,
  );
  const byId = new Map(players.map((p) => [p.id, p]));
  const leaderboard = [...players]
    .filter((p) => winsByPlayer[p.id] > 0)
    .sort((a, b) => winsByPlayer[b.id] - winsByPlayer[a.id]);
  const topWins = leaderboard.length ? winsByPlayer[leaderboard[0].id] : 0;

  return (
    <ChartCard title="Round MVPs" subtitle="Top scorer in each round">
      <ol className="mb-3 flex flex-wrap gap-x-1.5 gap-y-2" aria-label="MVP by round">
        {mvpsByRound.map((ids, round) => {
          const names = ids.map((id) => byId.get(id)?.name ?? "").join(" & ");
          return (
            <li
              key={round}
              className="flex w-10 flex-col items-center gap-1"
              aria-label={`Round ${round + 1}: ${names}`}
            >
              <span className="text-[11px] font-bold text-textMuted">
                R{round + 1}
              </span>
              <span className="flex h-8 items-center -space-x-2">
                {ids.map((id) => {
                  const player = byId.get(id);
                  return player ? (
                    <PlayerMark
                      key={id}
                      name={player.name}
                      color={player.color}
                      label={player.mark}
                      size="sm"
                      className="ring-2 ring-white"
                    />
                  ) : null;
                })}
              </span>
            </li>
          );
        })}
      </ol>

      <ul className="border-t border-borderSoft pt-1">
        {leaderboard.map((player) => {
          const wins = winsByPlayer[player.id];
          return (
            <li
              key={player.id}
              className="flex items-center justify-between gap-2 border-t border-borderSoft py-1.5 text-sm first:border-t-0"
            >
              <span className="flex min-w-0 items-center gap-1.5 font-semibold text-brandAccent">
                <span className="truncate">{player.name}</span>
                {wins === topWins && (
                  <Trophy
                    aria-hidden="true"
                    className="h-3.5 w-3.5 shrink-0"
                    strokeWidth={2.25}
                  />
                )}
              </span>
              <span className="shrink-0 font-bold tabular-nums text-brandAccent">
                {wins} {wins === 1 ? "round" : "rounds"}
              </span>
            </li>
          );
        })}
      </ul>
    </ChartCard>
  );
}
