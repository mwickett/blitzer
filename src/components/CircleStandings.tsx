import Link from "next/link";
import { PlayerMark } from "@/components/scoring/PlayerMark";
import { assignColorsToPlayers } from "@/lib/scoring/colors";
import { playerMarkLabels } from "@/lib/scoring/playerMarks";
import type {
  CircleHeadToHeadRow,
  CircleStandingRow,
} from "@/server/queries/circleStandings";

function formatWinRate(winRate: number, decidedGames: number): string {
  if (!decidedGames) return "—";
  return `${winRate.toFixed(0)}%`;
}

export function CircleStandingsTable({
  standings,
}: {
  standings: CircleStandingRow[];
}) {
  if (standings.length === 0) {
    return (
      <div className="rounded-2xl border-[1.5px] border-dashed border-[#e6d7c3] p-8 text-center">
        <p className="font-medium">No Circle games yet</p>
        <p className="mt-2 text-sm text-muted-foreground">
          Start a Circle game with your crew and standings will show up here.
        </p>
        <Link
          href="/games/new?type=circle"
          className="mt-4 inline-block text-sm font-medium underline"
        >
          New Circle game
        </Link>
      </div>
    );
  }

  const colors = assignColorsToPlayers(
    standings.map((row) => ({
      id: row.playerId,
      resolvedColor: row.accentColor,
    })),
  );
  const marks = playerMarkLabels(standings.map((row) => row.displayName));

  return (
    <div className="overflow-x-auto rounded-2xl border-[1.5px] border-[#e6d7c3] bg-white">
      <table className="w-full min-w-[32rem] text-left text-sm">
        <thead className="text-xs font-semibold uppercase tracking-[0.06em] text-[#8b5e3c]">
          <tr>
            <th className="py-3 pl-3.5 pr-1 font-semibold">
              <span className="sr-only">Rank</span>#
            </th>
            <th className="px-2 py-3 font-semibold">Player</th>
            <th className="px-2 py-3 text-right font-semibold">W–L</th>
            <th className="px-2 py-3 text-right font-semibold">Win %</th>
            <th className="px-2 py-3 text-right font-semibold">Games</th>
            <th className="px-2 py-3 text-right font-semibold">
              <abbr title="Batting average" className="no-underline">
                BA
              </abbr>
            </th>
            <th className="py-3 pl-2 pr-3.5 text-right font-semibold">
              Score
            </th>
          </tr>
        </thead>
        <tbody className="whitespace-nowrap tabular-nums text-[#290806]">
          {standings.map((row, index) => (
            <tr key={row.playerId} className="border-t border-[#efe3d0]">
              <td className="py-3 pl-3.5 pr-1 font-display text-base font-semibold text-[#8b5e3c]">
                {index + 1}
              </td>
              <td className="px-2 py-3">
                <div className="flex items-center gap-2.5">
                  <PlayerMark
                    name={row.displayName}
                    color={colors[row.playerId]}
                    label={marks[index]}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="whitespace-normal font-bold [overflow-wrap:anywhere]">
                      {row.displayName}
                      {row.playerKind === "guest" && (
                        <span className="ml-1.5 text-xs font-normal text-[#8b5e3c]">
                          guest
                        </span>
                      )}
                    </div>
                    <div className="whitespace-normal text-xs text-[#8b5e3c]">
                      {row.totalRounds}{" "}
                      {row.totalRounds === 1 ? "round" : "rounds"} ·{" "}
                      {row.totalBlitzes} blitz
                      {row.totalBlitzes === 1 ? "" : "es"}
                    </div>
                  </div>
                </div>
              </td>
              <td className="px-2 py-3 text-right font-semibold">
                {row.winCount}–{row.lossCount}
              </td>
              <td className="px-2 py-3 text-right">
                {formatWinRate(row.winRate, row.decidedGames)}
              </td>
              <td className="px-2 py-3 text-right">{row.gamesPlayed}</td>
              <td className="px-2 py-3 text-right">{row.battingAverage}</td>
              <td className="py-3 pl-2 pr-3.5 text-right font-display text-base font-bold">
                {row.cumulativeScore}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CircleHeadToHeadList({
  pairs,
}: {
  pairs: CircleHeadToHeadRow[];
}) {
  if (pairs.length === 0) return null;

  return (
    <div className="space-y-3">
      <h2 className="font-display text-xl font-bold text-brandAccent">Head-to-head</h2>
      <p className="text-sm text-muted-foreground">
        Completed Circle games where both players were in the roster. Ranked by
        shared games played.
      </p>
      <ul className="divide-y divide-[#efe3d0] rounded-2xl border-[1.5px] border-[#e6d7c3] bg-white">
        {pairs.map((pair) => (
          <li
            key={`${pair.playerAId}:${pair.playerBId}`}
            className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
          >
            <div>
              <span className="font-medium">{pair.playerAName}</span>
              <span className="text-muted-foreground"> vs </span>
              <span className="font-medium">{pair.playerBName}</span>
              <div className="text-xs text-muted-foreground">
                {pair.gamesPlayed}{" "}
                {pair.gamesPlayed === 1 ? "game" : "games"} together
              </div>
            </div>
            <div className="tabular-nums font-medium">
              {pair.aWins}–{pair.bWins}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
