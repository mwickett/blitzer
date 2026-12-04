"use client";

import { useId, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { usePostHog } from "posthog-js/react";
import { ACCENT_COLORS } from "@/lib/scoring/colors";
import { GAME_RULES, calculateRoundScore } from "@/lib/validation/gameRules";
import { cn } from "@/lib/utils";

const MIN_PLAYERS = 2;
const START_PLAYERS = 4;

interface Row {
  name: string;
  left: number | null;
  played: number | null;
}

const EMPTY_ROW: Row = { name: "", left: null, played: null };

/** The round's score once both counts are in, else null. */
export function roundScore({ left, played }: Pick<Row, "left" | "played">) {
  if (left === null || played === null) return null;
  return calculateRoundScore({
    blitzPileRemaining: left,
    totalCardsPlayed: played,
  });
}

/** A signed score with a true minus, so −4 never reads as a dash. */
export function signedScore(score: number) {
  if (score > 0) return `+${score}`;
  if (score < 0) return `−${-score}`;
  return "0";
}

/**
 * Digits only, held to the rule's range. Returns undefined for a keystroke
 * to ignore, and null when the field is cleared.
 */
function parseCount(raw: string, max: number): number | null | undefined {
  if (!/^\d*$/.test(raw)) return undefined;
  if (raw === "") return null;
  return Math.min(max, parseInt(raw, 10));
}

const inputClass =
  "h-11 w-full min-w-0 rounded-lg border-[1.5px] border-[#e6d7c3] bg-[#fff7ea] text-center text-xl font-semibold text-[#290806] transition-colors focus:border-[#8b5e3c] focus:outline-hidden";

/*
 * Phones give the name its own line over the two counts, with the score
 * beside both; wider screens put a player on one line. The header uses the
 * same columns and padding as the rows so the labels sit over the fields.
 */
const COLUMNS =
  "grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_3.5rem] gap-x-2 sm:grid-cols-[minmax(0,1fr)_4.5rem_4.5rem_3.5rem]";
const ROW_PADDING = "pl-[calc(0.5rem+3.5px)] pr-3";

const stepperClass =
  "press flex h-9 w-9 items-center justify-center rounded-md border-[1.5px] border-borderWarm bg-white text-brandAccent disabled:opacity-40";

/**
 * One round of Dutch Blitz, scored the way Blitzer's own score entry asks
 * for it: Blitz cards left, then cards played. Nothing is saved; the page
 * offers a game for keeping the running total.
 */
export function ScoreCalculator() {
  const id = useId();
  const posthog = usePostHog();
  const counted = useRef(false);
  const [playerCount, setPlayerCount] = useState(START_PLAYERS);
  // All eight rows are kept, so going from four players to three and back
  // doesn't lose anyone's numbers.
  const [rows, setRows] = useState<Row[]>(() =>
    Array.from({ length: GAME_RULES.MAX_PLAYERS }, () => EMPTY_ROW),
  );

  const shown = rows.slice(0, playerCount);
  const scores = shown.map(roundScore);
  const everyoneIn = scores.every((score) => score !== null);
  const nobodyBlitzed = everyoneIn && shown.every((row) => row.left !== 0);

  const update = (index: number, patch: Partial<Row>) => {
    const next = rows.map((row, i) => (i === index ? { ...row, ...patch } : row));
    setRows(next);
    if (!counted.current && roundScore(next[index]) !== null) {
      counted.current = true;
      try {
        posthog?.capture("score_calculator_used", { player_count: playerCount });
      } catch {
        // Optional analytics must not get in the way of the arithmetic.
      }
    }
  };

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="rounded-xl border-[1.5px] border-borderWarm bg-surfaceRaised p-3 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-1 sm:px-0">
        <h2
          id={`${id}-title`}
          className="font-display text-xl font-bold tracking-[-0.018em] text-brandAccent"
        >
          Score a round
        </h2>
        <div className="flex items-center gap-2">
          <span id={`${id}-players`} className="text-sm text-textMuted">
            Players
          </span>
          <button
            type="button"
            aria-label="Remove a player"
            disabled={playerCount <= MIN_PLAYERS}
            onClick={() => setPlayerCount(playerCount - 1)}
            className={stepperClass}
          >
            <Minus className="h-4 w-4" aria-hidden />
          </button>
          <output
            aria-labelledby={`${id}-players`}
            className="w-5 text-center text-base font-semibold text-brandAccent tabular-nums"
          >
            {playerCount}
          </output>
          <button
            type="button"
            aria-label="Add a player"
            disabled={playerCount >= GAME_RULES.MAX_PLAYERS}
            onClick={() => setPlayerCount(playerCount + 1)}
            className={stepperClass}
          >
            <Plus className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </div>

      <div className="mt-4 space-y-2">
        <div
          aria-hidden="true"
          className={cn(
            COLUMNS,
            ROW_PADDING,
            "items-end text-xs font-medium leading-tight text-[#8b5e3c]",
          )}
        >
          <span className="hidden sm:block">Player</span>
          <span className="text-center">Blitz left</span>
          <span className="text-center">Cards played</span>
          <span className="text-right">Score</span>
        </div>

        {shown.map((row, index) => {
          const label = row.name.trim() || `Player ${index + 1}`;
          const score = scores[index];
          const field = `${id}-${index}`;
          return (
            <div
              key={index}
              className={cn(
                COLUMNS,
                ROW_PADDING,
                "items-center gap-y-1 rounded-xl border-[1.5px] border-[#e6d7c3] bg-white py-2 sm:gap-y-0",
              )}
              style={{
                borderLeftWidth: 5,
                borderLeftColor: ACCENT_COLORS[index % ACCENT_COLORS.length].value,
              }}
            >
              <input
                id={`${field}-name`}
                aria-label={`Player ${index + 1} name`}
                value={row.name}
                maxLength={24}
                placeholder={`Player ${index + 1}`}
                autoComplete="off"
                onChange={(event) => update(index, { name: event.target.value })}
                className="col-span-2 col-start-1 row-start-1 h-9 w-full min-w-0 rounded-lg border-[1.5px] border-transparent bg-transparent px-1 text-sm font-semibold text-[#290806] placeholder:font-medium placeholder:text-[#290806]/65 focus:border-[#e6d7c3] focus:outline-hidden sm:col-span-1 sm:h-11"
              />
              <input
                id={`${field}-left`}
                aria-label={`${label}: Blitz cards left`}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                placeholder="—"
                value={row.left === null ? "" : String(row.left)}
                onChange={(event) => {
                  const left = parseCount(event.target.value, GAME_RULES.MAX_BLITZ_PILE);
                  if (left !== undefined) update(index, { left });
                }}
                className={cn(inputClass, "col-start-1 row-start-2 sm:col-start-2 sm:row-start-1")}
              />
              <input
                id={`${field}-played`}
                aria-label={`${label}: cards played`}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                placeholder="—"
                value={row.played === null ? "" : String(row.played)}
                onChange={(event) => {
                  const played = parseCount(event.target.value, GAME_RULES.MAX_CARDS_PLAYED);
                  if (played !== undefined) update(index, { played });
                }}
                className={cn(inputClass, "col-start-2 row-start-2 sm:col-start-3 sm:row-start-1")}
              />
              <output
                htmlFor={`${field}-left ${field}-played`}
                aria-label={`${label}'s score`}
                className={cn(
                  "col-start-3 row-span-2 row-start-1 text-right text-2xl font-bold tabular-nums sm:col-start-4 sm:row-span-1",
                  score !== null && score < 0 ? "text-[#b91c1c]" : "text-brandAccent",
                )}
              >
                {score === null ? "" : signedScore(score)}
              </output>
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 px-1 sm:px-0">
        <p role="status" className="text-sm text-textBody">
          {nobodyBlitzed
            ? "Nobody has 0 left yet. A round ends when someone empties their Blitz pile."
            : ""}
        </p>
        <button
          type="button"
          onClick={() => setRows(rows.map((row) => ({ ...row, left: null, played: null })))}
          className="press rounded-lg border-[1.5px] border-borderWarm bg-white px-4 py-2 text-sm font-semibold text-brandAccent hover:border-brandAccent"
        >
          Clear the round
        </button>
      </div>
    </section>
  );
}
