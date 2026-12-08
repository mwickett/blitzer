"use client";

import { useMemo } from "react";
import dynamic from "next/dynamic";
import { type PlayerWithScore } from "../types";
import { PlayerMark } from "../PlayerMark";
import { ChartCard } from "./ChartCard";

// The chart library loads after the page is usable; the box keeps its size
// meanwhile, and the chart only ever draws in the browser.
const ScoreProgressionChart = dynamic(() => import("./ScoreProgressionChart"), {
  ssr: false,
});

interface ScoreProgressionCardProps {
  players: PlayerWithScore[];
  scoresByRound: Record<string, number[]>; // playerId -> cumulative scores per round
  winThreshold: number;
}

export function ScoreProgressionCard({
  players,
  scoresByRound,
  winThreshold,
}: ScoreProgressionCardProps) {
  const data = useMemo(() => {
    const roundCount = Object.values(scoresByRound)[0]?.length ?? 0;
    return Array.from({ length: roundCount }, (_, i) => {
      const point: Record<string, number | string> = { round: i + 1 };
      for (const player of players) {
        point[player.id] = scoresByRound[player.id]?.[i] ?? 0;
      }
      return point;
    });
  }, [players, scoresByRound]);

  return (
    <ChartCard
      title="Score progression"
      subtitle="Running totals after each round"
    >
      {/* Who each line is, leader first, so nobody decodes colours alone.
          Each line also ends in its player's letter. */}
      <ul className="mb-2 flex flex-wrap gap-x-3 gap-y-1.5">
        {[...players]
          .sort((a, b) => b.score - a.score)
          .map((player) => (
            <li
              key={player.id}
              className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-brandAccent"
            >
              <PlayerMark
                name={player.name}
                color={player.color}
                label={player.mark}
                size="sm"
              />
              <span className="truncate">{player.name}</span>
            </li>
          ))}
      </ul>
      <div className="relative min-h-[180px] flex-1">
        <div className="absolute inset-0">
          <ScoreProgressionChart
            data={data}
            players={players}
            winThreshold={winThreshold}
          />
        </div>
      </div>
    </ChartCard>
  );
}
