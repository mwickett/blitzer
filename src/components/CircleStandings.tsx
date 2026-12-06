import Link from "next/link";
import { ChevronDown } from "lucide-react";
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

/** Each player's deck card on this page: colour and letters, by player id. */
export type CirclePlayerCards = Record<string, { color: string; mark: string }>;

export function circlePlayerCards(
  standings: CircleStandingRow[],
): CirclePlayerCards {
  const colors = assignColorsToPlayers(
    standings.map((row) => ({
      id: row.playerId,
      resolvedColor: row.accentColor,
    })),
  );
  const marks = playerMarkLabels(standings.map((row) => row.displayName));
  return Object.fromEntries(
    standings.map((row, index) => [
      row.playerId,
      { color: colors[row.playerId], mark: marks[index] },
    ]),
  );
}

const HEAD = "px-2 py-3 text-right font-bold";
const CELL = "hidden px-2 py-3 text-right sm:table-cell";

/**
 * The Circle's table. A phone shows the place, the player, their record on
 * one line and the win rate; wider screens add a column for each figure.
 */
export function CircleStandingsTable({
  standings,
}: {
  standings: CircleStandingRow[];
}) {
  if (standings.length === 0) {
    return (
      <div className="rounded-2xl border-[1.5px] border-dashed border-borderWarm p-8 text-center">
        <p className="font-display text-xl font-bold text-brandAccent">
          No Circle games yet
        </p>
        <p className="mt-2 text-sm text-textMuted">
          Start a Circle game with your crew and standings will show up here.
        </p>
        <Link
          href="/games/new?type=circle"
          className="ink-key mt-4 inline-flex h-11 items-center rounded-xl px-5 text-sm font-bold"
        >
          New Circle game
        </Link>
      </div>
    );
  }

  const cards = circlePlayerCards(standings);

  return (
    <div className="overflow-hidden rounded-2xl border-[1.5px] border-borderWarm bg-white">
      <table className="w-full text-left text-sm">
        <thead className="eyebrow">
          <tr>
            <th className="py-3 pl-3.5 pr-1 font-bold">
              <span className="sr-only">Rank</span>
              <span aria-hidden="true">#</span>
            </th>
            <th className="px-2 py-3 font-bold">Player</th>
            <th className={`${HEAD} hidden sm:table-cell`}>W–L</th>
            <th className={`${HEAD} hidden sm:table-cell`}>Games</th>
            <th className={`${HEAD} hidden sm:table-cell`}>
              <abbr title="Batting average" className="no-underline">
                BA
              </abbr>
            </th>
            <th className={`${HEAD} hidden sm:table-cell`}>Score</th>
            <th className="py-3 pl-2 pr-3.5 text-right font-bold">Win %</th>
          </tr>
        </thead>
        <tbody className="tabular-nums text-brandAccent">
          {standings.map((row, index) => (
            <tr key={row.playerId} className="border-t border-borderSoft">
              <td
                className={`figure py-3 pl-3.5 pr-1 text-lg ${
                  index === 0 ? "text-brandAccent" : "text-textMuted"
                }`}
              >
                {index + 1}
              </td>
              <td className="px-2 py-3">
                <div className="flex items-center gap-3">
                  <PlayerMark
                    name={row.displayName}
                    color={cards[row.playerId].color}
                    label={cards[row.playerId].mark}
                  />
                  <div className="min-w-0">
                    <div className="text-base font-bold leading-tight [overflow-wrap:anywhere]">
                      {row.displayName}
                      {row.playerKind === "guest" && (
                        <span className="ml-1.5 text-xs font-normal text-textMuted">
                          guest
                        </span>
                      )}
                    </div>
                    {/* The record a phone has no columns for. */}
                    <div className="mt-0.5 text-xs leading-snug text-textMuted sm:hidden">
                      {row.winCount}–{row.lossCount} · {row.gamesPlayed}{" "}
                      {row.gamesPlayed === 1 ? "game" : "games"} ·{" "}
                      {row.battingAverage} BA
                    </div>
                    <div className="mt-0.5 hidden text-xs leading-snug text-textMuted sm:block">
                      {row.totalRounds}{" "}
                      {row.totalRounds === 1 ? "round" : "rounds"} ·{" "}
                      {row.totalBlitzes} blitz
                      {row.totalBlitzes === 1 ? "" : "es"}
                    </div>
                  </div>
                </div>
              </td>
              <td className={`${CELL} font-semibold`}>
                {row.winCount}–{row.lossCount}
              </td>
              <td className={CELL}>{row.gamesPlayed}</td>
              <td className={CELL}>{row.battingAverage}</td>
              <td className={`${CELL} font-semibold`}>{row.cumulativeScore}</td>
              <td className="figure py-3 pl-2 pr-3.5 text-right text-[22px]">
                {formatWinRate(row.winRate, row.decidedGames)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Pairing({
  pair,
  cards,
}: {
  pair: CircleHeadToHeadRow;
  cards?: CirclePlayerCards;
}) {
  const a = cards?.[pair.playerAId];
  const b = cards?.[pair.playerBId];
  return (
    <li className="flex items-center gap-2 border-t border-borderSoft px-3.5 py-2.5 text-sm first:border-t-0">
      <span className="flex min-w-0 flex-1 items-center gap-2">
        {a && (
          <PlayerMark
            name={pair.playerAName}
            color={a.color}
            label={a.mark}
            size="sm"
          />
        )}
        <span
          className={`min-w-0 truncate ${
            pair.aWins >= pair.bWins
              ? "font-bold text-brandAccent"
              : "text-textBody"
          }`}
        >
          {pair.playerAName}
        </span>
      </span>
      <span className="shrink-0 text-center">
        <span className="figure block text-base text-brandAccent">
          {pair.aWins}–{pair.bWins}
        </span>
        <span className="mt-1 block text-[10px] leading-none text-textMuted">
          <span className="sr-only">in </span>
          {pair.gamesPlayed} {pair.gamesPlayed === 1 ? "game" : "games"}
        </span>
      </span>
      <span className="flex min-w-0 flex-1 items-center justify-end gap-2">
        <span
          className={`min-w-0 truncate ${
            pair.bWins >= pair.aWins
              ? "font-bold text-brandAccent"
              : "text-textBody"
          }`}
        >
          {pair.playerBName}
        </span>
        {b && (
          <PlayerMark
            name={pair.playerBName}
            color={b.color}
            label={b.mark}
            size="sm"
          />
        )}
      </span>
    </li>
  );
}

/** The busiest pairings show at once; the rest open on request. */
const PAIRINGS_SHOWN = 6;

export function CircleHeadToHeadList({
  pairs,
  cards,
}: {
  pairs: CircleHeadToHeadRow[];
  cards?: CirclePlayerCards;
}) {
  if (pairs.length === 0) return null;
  const rest = pairs.slice(PAIRINGS_SHOWN);

  return (
    <section>
      <h2 className="font-display text-xl font-bold tracking-[-0.01em] text-brandAccent">
        Head-to-head
      </h2>
      <p className="mt-1 text-sm leading-snug text-textMuted">
        Finished Circle games where both played, busiest pairings first.
      </p>
      <ul className="mt-3 overflow-hidden rounded-2xl border-[1.5px] border-borderWarm bg-white">
        {pairs.slice(0, PAIRINGS_SHOWN).map((pair) => (
          <Pairing
            key={`${pair.playerAId}:${pair.playerBId}`}
            pair={pair}
            cards={cards}
          />
        ))}
      </ul>
      {rest.length > 0 && (
        <details className="group mt-2">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-center gap-1.5 text-sm font-semibold text-textMuted [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">
              All {pairs.length} pairings
            </span>
            <span className="hidden group-open:inline">Fewer pairings</span>
            <ChevronDown
              aria-hidden
              className="h-4 w-4 transition-transform duration-200 group-open:rotate-180"
            />
          </summary>
          <ul className="mt-1 overflow-hidden rounded-2xl border-[1.5px] border-borderWarm bg-white">
            {rest.map((pair) => (
              <Pairing
                key={`${pair.playerAId}:${pair.playerBId}`}
                pair={pair}
                cards={cards}
              />
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
