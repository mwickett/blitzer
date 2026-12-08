"use client";

import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  LabelList,
} from "recharts";
import { type PlayerWithScore } from "../types";

/** The player's letter just past the last point of their line. */
function lineEnd(player: PlayerWithScore, lastIndex: number) {
  const letter = (player.mark ?? player.name.trim().charAt(0)).toUpperCase();
  function LineEndLabel(props: {
    x?: number | string;
    y?: number | string;
    index?: number;
  }) {
    if (props.index !== lastIndex) return null;
    return (
      <text
        x={Number(props.x) + 6}
        y={Number(props.y)}
        dy={4}
        fontSize={11}
        fontWeight={700}
        fill={player.color}
      >
        {letter}
      </text>
    );
  }
  return LineEndLabel;
}

export default function ScoreProgressionChart({
  data,
  players,
  winThreshold,
}: {
  data: Record<string, number | string>[];
  players: PlayerWithScore[];
  winThreshold: number;
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 8, right: 22, bottom: 0, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#f0e6d2" />
        <XAxis
          dataKey="round"
          tick={{ fontSize: 12, fill: "#8b5e3c" }}
          tickLine={false}
          axisLine={{ stroke: "#e6d7c3" }}
        />
        <YAxis
          tick={{ fontSize: 12, fill: "#8b5e3c" }}
          tickLine={false}
          axisLine={{ stroke: "#e6d7c3" }}
        />
        <Tooltip
          contentStyle={{
            fontSize: 11,
            borderRadius: 8,
            border: "1px solid #e6d7c3",
          }}
        />
        <ReferenceLine
          y={winThreshold}
          stroke="#290806"
          strokeDasharray="4 3"
          strokeWidth={1}
          opacity={0.3}
          label={{
            value: `${winThreshold} wins`,
            position: "insideTopLeft",
            fontSize: 10,
            fill: "#8b5e3c",
          }}
        />
        <ReferenceLine y={0} stroke="#d1bfa8" strokeWidth={0.5} />
        {players.map((player) => (
          <Line
            key={player.id}
            dataKey={player.id}
            name={player.name}
            stroke={player.color}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4 }}
            isAnimationActive={false}
          >
            <LabelList
              dataKey={player.id}
              content={lineEnd(player, data.length - 1)}
            />
          </Line>
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
