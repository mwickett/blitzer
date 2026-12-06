"use client";

import { useSyncExternalStore } from "react";
import { Calculator, Pencil } from "lucide-react";
import { usePostHog } from "posthog-js/react";
import { cn } from "@/lib/utils";
import { type PlayerWithScore, type RoundData } from "./types";
import {
  calculateRoundScore,
  GAME_RULES,
  hasBreakdown,
} from "@/lib/validation/gameRules";
import { PlayerMark } from "./PlayerMark";
import { findPlayerScore } from "./utils";

interface RoundHistoryTableProps {
  players: PlayerWithScore[];
  rounds: RoundData[];
  onEditRound?: (roundIndex: number) => void;
  disabled?: boolean;
}

export const roundEditButtonId = (roundId: string) => `edit-round-${roundId}`;

const SHOW_MATH_STORAGE_KEY = "blitzer:round-history-show-math";

// Per-device preference. The in-memory value keeps the toggle working when
// storage is blocked; listeners keep every mounted table in sync.
let showMathFallback = false;
let showMathStorageUsable = true;
const showMathListeners = new Set<() => void>();

function subscribeShowMath(listener: () => void) {
  showMathListeners.add(listener);
  return () => {
    showMathListeners.delete(listener);
  };
}

function readShowMath(): boolean {
  if (!showMathStorageUsable) return showMathFallback;
  try {
    return window.localStorage.getItem(SHOW_MATH_STORAGE_KEY) === "true";
  } catch {
    return showMathFallback;
  }
}

function writeShowMath(value: boolean) {
  showMathFallback = value;
  try {
    window.localStorage.setItem(SHOW_MATH_STORAGE_KEY, String(value));
  } catch {
    // Storage is a convenience. Once a write fails, reads use memory so a
    // readable-but-unwritable store cannot snap the toggle back.
    showMathStorageUsable = false;
  }
  showMathListeners.forEach((listener) => listener());
}

const ROUND_COLUMN = 52;
/** Room a column needs once "20 played − 5×2" sits under each score. */
const MATH_COLUMN = 60;

/**
 * Every round in one sheet. The columns are the players' cards, so a full
 * table of eight fits a phone without scrolling sideways; only the math
 * view, which needs wider columns, scrolls on a crowded table.
 */
export function RoundHistoryTable({
  players,
  rounds,
  onEditRound,
  disabled = false,
}: RoundHistoryTableProps) {
  const posthog = usePostHog();
  const showMath = useSyncExternalStore(
    subscribeShowMath,
    readShowMath,
    () => false,
  );

  if (rounds.length === 0) return null;

  const toggleShowMath = () => {
    writeShowMath(!showMath);
    try {
      posthog?.capture("scoring_show_math_toggled", { enabled: !showMath });
    } catch {
      // Optional analytics must not affect the toggle.
    }
  };

  const showNames = players.length <= 5;

  return (
    <section className="mx-4">
      <div className="mb-1 flex items-center justify-between gap-3">
        <h3 className="font-display text-xl font-bold tracking-[-0.01em] text-brandAccent">
          Round by round
        </h3>
        <button
          type="button"
          aria-pressed={showMath}
          onClick={toggleShowMath}
          className="press -mr-2 flex min-h-11 items-center gap-1.5 rounded-full px-2 text-[13px] font-semibold text-textMuted active:bg-well focus-visible:outline-2 focus-visible:outline-textMuted"
        >
          <Calculator aria-hidden className="h-4 w-4" />
          {showMath ? "Hide the math" : "Show the math"}
        </button>
      </div>
      <div
        role="region"
        aria-label="Round scores"
        tabIndex={0}
        className="relative overflow-x-auto rounded-2xl border-[1.5px] border-borderWarm bg-white focus-visible:outline-2 focus-visible:outline-textMuted"
      >
        <table
          className="w-full table-fixed border-collapse text-sm"
          style={
            showMath
              ? { minWidth: ROUND_COLUMN + players.length * MATH_COLUMN }
              : undefined
          }
        >
          <caption className="sr-only">
            Round scores
            {onEditRound && ". Choose a round to fix it."}
          </caption>
          <colgroup>
            <col style={{ width: ROUND_COLUMN }} />
            {players.map((player) => (
              <col key={player.id} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 z-10 bg-white">
                <span className="sr-only">Round</span>
              </th>
              {players.map((player) => (
                <th
                  key={player.id}
                  scope="col"
                  className="px-0.5 pt-3 pb-2 font-semibold"
                >
                  <span className="flex flex-col items-center gap-1.5">
                    <PlayerMark
                      name={player.name}
                      color={player.color}
                      label={player.mark}
                      size="sm"
                    />
                    <span
                      className={cn(
                        "block w-full truncate text-center text-[11px] leading-none text-textMuted",
                        !showNames && "sr-only",
                      )}
                    >
                      {player.name}
                    </span>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rounds.map((round, index) => {
              const deltas = players.map((player) => {
                const score = findPlayerScore(player, round.scores);
                return { score, delta: score ? calculateRoundScore(score) : 0 };
              });
              const best = Math.max(...deltas.map((cell) => cell.delta));
              return (
                <tr key={round.id} className="border-t border-borderSoft">
                  <th
                    scope="row"
                    className="sticky left-0 z-10 bg-white p-0 text-left font-normal"
                  >
                    {onEditRound ? (
                      <button
                        type="button"
                        id={roundEditButtonId(round.id)}
                        aria-label={`Edit round ${index + 1}`}
                        disabled={disabled}
                        onClick={() => onEditRound(index)}
                        className="press flex min-h-11 w-full items-center gap-1.5 pl-3.5 text-textMuted active:bg-well focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-textMuted disabled:opacity-50"
                      >
                        <span className="figure w-4 text-left text-[15px] text-brandAccent">
                          {index + 1}
                        </span>
                        <Pencil aria-hidden className="h-3 w-3" />
                      </button>
                    ) : (
                      <span className="figure flex min-h-11 items-center pl-3.5 text-[15px] text-brandAccent">
                        {index + 1}
                      </span>
                    )}
                  </th>
                  {deltas.map(({ score, delta }, column) => (
                    <td
                      key={players[column].id}
                      className={cn(
                        "px-0.5 py-1.5 text-center align-middle tabular-nums",
                        delta < 0
                          ? "text-loss"
                          : delta === best
                            ? "font-bold text-brandAccent"
                            : "text-textBody",
                      )}
                    >
                      <span className="block">
                        {delta > 0 ? `+${delta}` : `${delta}`.replace("-", "−")}
                      </span>
                      {showMath && score && (
                        <span className="block text-[10px] font-normal leading-tight text-textMuted">
                          {hasBreakdown(score) ? (
                            <>
                              {score.totalCardsPlayed} played
                              {score.blitzPileRemaining > 0 &&
                                ` − ${score.blitzPileRemaining}×${GAME_RULES.BLITZ_PENALTY_MULTIPLIER}`}
                            </>
                          ) : (
                            "total entered"
                          )}
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-[1.5px] border-borderWarm bg-surfaceSubtle">
              <th
                scope="row"
                className="eyebrow sticky left-0 z-10 bg-surfaceSubtle py-3 pl-3.5 text-left"
              >
                Total
              </th>
              {players.map((player) => (
                <td
                  key={player.id}
                  className={cn(
                    "figure px-0.5 py-3 text-center text-base",
                    player.score < 0 ? "text-loss" : "text-brandAccent",
                  )}
                >
                  {`${player.score}`.replace("-", "−")}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
