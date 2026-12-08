import { ArrowDown, ArrowUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { PlayerMark } from "./PlayerMark";
import { type PlayerWithScore } from "./types";

interface ScoreboardProps {
  players: PlayerWithScore[];
  winThreshold: number;
  /** Running totals after each round; drives the latest-round figures. */
  scoresByRound?: Record<string, number[]>;
  /** The finished game's winner, who is marked instead of the gap to go. */
  winnerId?: string;
  /** A short line under a player's lane, such as their round wins. */
  note?: (player: PlayerWithScore) => string | undefined;
  className?: string;
}

/** Places with ties: players on the same score share the better place. */
function placesFor(scores: number[]) {
  return scores.map(
    (score) => 1 + scores.filter((other) => other > score).length,
  );
}

const signed = (value: number) =>
  value > 0 ? `+${value}` : `${value}`.replace("-", "−");

/**
 * One lane per player, from the lowest score at the table to the target.
 * The fill slides with a transform, so a new round animates without layout.
 */
function Lane({
  score,
  floor,
  target,
  color,
}: {
  score: number;
  floor: number;
  target: number;
  color: string;
}) {
  const span = target - floor || 1;
  const zero = ((0 - floor) / span) * 100;
  const gain = Math.max(0, Math.min(score, target));
  const loss = Math.max(0, Math.min(-score, -floor));
  return (
    <div
      aria-hidden="true"
      className="relative mt-2 flex h-2 overflow-hidden rounded-full bg-well"
    >
      {floor < 0 && (
        <div className="h-full overflow-hidden" style={{ width: `${zero}%` }}>
          {/* The player's own colour, faded: red here would read as the red seat. */}
          <div
            className="h-full w-full rounded-l-full opacity-40 transition-[translate] duration-300 ease-out motion-reduce:transition-none"
            style={{
              backgroundColor: color,
              translate: `${100 - (loss / -floor) * 100}% 0`,
            }}
          />
        </div>
      )}
      {floor < 0 && (
        <div data-zero className="h-full w-0.5 shrink-0 bg-textMuted" />
      )}
      <div className="h-full min-w-0 flex-1 overflow-hidden">
        <div
          className="h-full w-full rounded-r-full transition-[translate] duration-300 ease-out motion-reduce:transition-none"
          style={{
            backgroundColor: color,
            translate: `${(gain / target) * 100 - 100}% 0`,
          }}
        />
      </div>
    </div>
  );
}

/**
 * The table between rounds: who is where, what the last round did to them,
 * and how far the target is. One card, a row per player, best score first.
 */
export function Scoreboard({
  players,
  winThreshold,
  scoresByRound,
  winnerId,
  note,
  className,
}: ScoreboardProps) {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  const places = placesFor(sorted.map((player) => player.score));
  const top = sorted[0]?.score ?? 0;
  const floor = Math.min(0, ...sorted.map((player) => player.score));
  const roundsPlayed = Math.max(
    0,
    ...players.map((player) => scoresByRound?.[player.id]?.length ?? 0),
  );

  // Where everyone stood a round ago, to show who climbed and who slipped.
  const before = sorted.map((player) =>
    roundsPlayed >= 2 ? (scoresByRound?.[player.id]?.at(-2) ?? 0) : null,
  );
  const placesBefore =
    roundsPlayed >= 2 ? placesFor(before.map((score) => score ?? 0)) : null;

  return (
    <ol
      className={cn(
        "rounded-2xl border-[1.5px] border-borderWarm bg-white",
        className,
      )}
    >
      {sorted.map((player, index) => {
        const place = places[index];
        const moved = placesBefore ? placesBefore[index] - place : 0;
        const series = scoresByRound?.[player.id];
        const lastRound =
          series && series.length
            ? series[series.length - 1] - (series[series.length - 2] ?? 0)
            : null;
        const toGo = Math.max(0, winThreshold - player.score);
        const behind = top - player.score;
        const isWinner = winnerId === player.id;
        return (
          <li
            key={player.id}
            data-standing
            className="flex items-center gap-3 border-t border-borderSoft px-3.5 py-3 first:border-t-0"
          >
            <div className="flex w-5 shrink-0 flex-col items-center">
              <span
                className={cn(
                  "font-display text-lg font-semibold leading-none lining-nums",
                  place === 1 ? "text-brandAccent" : "text-textMuted",
                )}
              >
                <span className="sr-only">Place </span>
                {place}
              </span>
              {moved !== 0 && (
                <span
                  className={cn(
                    "mt-1 flex items-center text-[10px] font-bold leading-none tabular-nums",
                    moved > 0 ? "text-gain" : "text-loss",
                  )}
                >
                  {moved > 0 ? (
                    <ArrowUp aria-hidden className="h-2.5 w-2.5" strokeWidth={3} />
                  ) : (
                    <ArrowDown aria-hidden className="h-2.5 w-2.5" strokeWidth={3} />
                  )}
                  <span className="sr-only">
                    {moved > 0 ? "up" : "down"}{" "}
                  </span>
                  {Math.abs(moved)}
                </span>
              )}
            </div>
            <PlayerMark
              name={player.name}
              color={player.color}
              label={player.mark}
            />
            <div className="min-w-0 flex-1">
              <div className="[overflow-wrap:anywhere] text-base font-bold leading-tight text-brandAccent">
                {player.name}
              </div>
              <Lane
                score={player.score}
                floor={floor}
                target={Math.max(winThreshold, top, 1)}
                color={player.color}
              />
              {note?.(player) && (
                <div className="mt-1.5 text-xs leading-none text-textMuted">
                  {note(player)}
                </div>
              )}
            </div>
            {/* A fixed column width so every lane starts, crosses zero and ends
                at the same x, whatever the text beside it says. */}
            <div data-score-column className="w-[5.75rem] shrink-0 text-right">
              <div
                className={cn(
                  "font-display text-[30px] font-bold leading-none lining-nums tabular-nums",
                  player.score < 0 ? "text-loss" : "text-brandAccent",
                )}
              >
                {`${player.score}`.replace("-", "−")}
              </div>
              <div className="mt-1 flex items-center justify-end gap-1.5 whitespace-nowrap text-xs leading-none text-textMuted tabular-nums">
                {lastRound !== null && (
                  <span
                    className={cn(
                      "font-bold",
                      lastRound < 0
                        ? "text-loss"
                        : lastRound > 0
                          ? "text-gain"
                          : "text-textMuted",
                    )}
                  >
                    {signed(lastRound)}
                    <span className="sr-only"> last round</span>
                  </span>
                )}
                {lastRound !== null && <span aria-hidden="true">·</span>}
                <span>
                  {winnerId
                    ? isWinner
                      ? "Winner"
                      : `${behind} back`
                    : behind === 0
                      ? `${toGo} to go`
                      : `${behind} back`}
                </span>
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
