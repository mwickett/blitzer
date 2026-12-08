import { Flame } from "lucide-react";
import { type PlayerWithScore } from "../types";
import { ChartCard, ChartRowLabel, RoundColumns } from "./ChartCard";

interface HotColdCardProps {
  players: PlayerWithScore[];
  deltasByRound: Record<string, number[]>; // playerId -> delta per round
}

export function HotColdCard({ players, deltasByRound }: HotColdCardProps) {
  const roundCount = Object.values(deltasByRound)[0]?.length ?? 0;

  // Each player's best round gets the flame
  const bestRoundByPlayer: Record<string, number> = {};
  for (const player of players) {
    const deltas = deltasByRound[player.id] ?? [];
    let bestIdx = 0;
    for (let i = 1; i < deltas.length; i++) {
      if (deltas[i] > deltas[bestIdx]) bestIdx = i;
    }
    if (deltas[bestIdx] > 0) bestRoundByPlayer[player.id] = bestIdx;
  }

  return (
    <ChartCard
      title="Hot and cold"
      subtitle="Each round's score. Filled is 10 or more, red is below zero, and the flame marks each player's best round."
    >
      <RoundColumns count={roundCount} />

      <div className="space-y-1.5">
        {players.map((player) => {
          const deltas = deltasByRound[player.id] ?? [];
          return (
            <div key={player.id} className="flex items-center gap-2">
              <ChartRowLabel player={player} />
              <div className="flex flex-1 gap-1">
                {deltas.map((d, ri) => {
                  const isBest = bestRoundByPlayer[player.id] === ri;
                  const isNeg = d < 0;
                  const isHot = d >= 10;

                  return (
                    <div
                      key={ri}
                      data-best={isBest || undefined}
                      className="relative flex h-10 flex-1 items-center justify-center rounded-[7px] text-[13px] font-bold leading-none tabular-nums"
                      // Below zero is pale red with red figures, so it never
                      // reads as a red player's good round.
                      style={{
                        backgroundColor: isNeg
                          ? "#fbe4e1"
                          : isHot
                            ? player.color
                            : "#f5ead7",
                        color: isNeg ? "#b91c1c" : isHot ? "#fff" : "#8b5e3c",
                      }}
                    >
                      {d > 0 ? `+${d}` : d < 0 ? `−${-d}` : d}
                      {isBest && (
                        <span className="absolute top-0.5 right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-brandAccent text-brand">
                          <Flame
                            aria-hidden="true"
                            className="h-2 w-2"
                            strokeWidth={2.5}
                          />
                          <span className="sr-only">, best round</span>
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </ChartCard>
  );
}
