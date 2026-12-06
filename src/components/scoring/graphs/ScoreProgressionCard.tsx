"use client";

import { useMemo } from "react";
import dynamic from "next/dynamic";
import { type PlayerWithScore } from "../types";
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
