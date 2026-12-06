import { Zap } from "lucide-react";
import { type PlayerWithScore } from "../types";
import { ChartCard, ChartRowLabel, RoundColumns } from "./ChartCard";

interface BlitzPileCardProps {
  players: PlayerWithScore[];
  /**
   * playerId -> Blitz pile left per round; null when no score was saved or
   * the round total was typed without a breakdown.
   */
  blitzByRound: Record<string, (number | null)[]>;
}

/** Seven or more cards stuck in the Blitz pile is a rough round. */
export const HEAVY_BLITZ_PILE = 7;

export function BlitzPileCard({ players, blitzByRound }: BlitzPileCardProps) {
  const roundCount = Math.max(
    0,
    ...players.map((p) => blitzByRound[p.id]?.length ?? 0),
  );
  const blitzCounts = players
    .map((player) => ({
      player,
      count: (blitzByRound[player.id] ?? []).filter((left) => left === 0)
        .length,
    }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count);

  return (
    <ChartCard
      title="Blitz pile"
      subtitle="Cards left in each Blitz pile. A bolt means they blitzed, red is 7 or more."
    >
      <RoundColumns count={roundCount} />

      <div className="space-y-1.5">
        {players.map((player) => (
          <div key={player.id} className="flex items-center gap-2">
            <ChartRowLabel player={player} />
            <div className="flex flex-1 gap-1">
              {(blitzByRound[player.id] ?? []).map((left, ri) => {
                const blitzed = left === 0;
                const heavy = left !== null && left >= HEAVY_BLITZ_PILE;
                return (
                  <div
                    key={ri}
                    role="img"
                    aria-label={
                      left === null
                        ? `${player.name}, round ${ri + 1}: not recorded`
                        : blitzed
                          ? `${player.name}, round ${ri + 1}: blitzed`
                          : `${player.name}, round ${ri + 1}: ${left} left`
                    }
                    className="flex h-10 flex-1 items-center justify-center rounded-[7px] text-[13px] font-bold leading-none tabular-nums"
                    style={{
                      backgroundColor: blitzed
                        ? "#290806"
                        : heavy
                          ? "#fbe4e1"
                          : "#f5ead7",
                      color: blitzed ? "#fff7ea" : heavy ? "#b91c1c" : "#8b5e3c",
                    }}
                  >
                    {left === null ? (
                      "–"
                    ) : blitzed ? (
                      <Zap className="h-4 w-4" fill="currentColor" strokeWidth={0} />
                    ) : (
                      left
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {blitzCounts.length > 0 && (
        <div className="mt-auto pt-3 text-[13px] text-textMuted">
          Blitzes:{" "}
          {blitzCounts.map(({ player, count }, i) => (
            <span key={player.id}>
              {i > 0 && ", "}
              <span className="font-semibold text-brandAccent">
                {player.name}
              </span>{" "}
              {count}
            </span>
          ))}
        </div>
      )}
    </ChartCard>
  );
}
