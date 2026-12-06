"use client";

import { useId, useState } from "react";
import { StatusIndicator } from "./StatusIndicator";
import { PlayerMark } from "./PlayerMark";
import { type EntryMode, type EntryStatus, type PlayerEntry } from "./types";
import { GAME_RULES } from "@/lib/validation/gameRules";

interface ScoreEntryCardProps {
  name: string;
  color: string;
  /** Deck-card letters when the game needs two to tell players apart. */
  mark?: string;
  score: number;
  entry: PlayerEntry;
  status: EntryStatus;
  mode?: EntryMode;
  onUpdate: (field: keyof PlayerEntry, value: number | null) => void;
  deltaFlash?: number | null;
}

function handleNumericInput(
  value: string,
  max: number,
  onChange: (v: number | null) => void,
) {
  if (!/^\d*$/.test(value)) return;
  const raw = value;
  if (raw === "") {
    onChange(null);
    return;
  }
  const n = parseInt(raw, 10);
  if (!isNaN(n)) onChange(Math.min(max, Math.max(0, n)));
}

const inputClass =
  "w-full min-w-0 h-12 bg-[#fff7ea] border-[1.5px] border-[#e6d7c3] rounded-[10px] text-[#290806] text-[22px] font-bold text-center focus:border-[#8b5e3c] focus:outline-hidden focus-visible:ring-2 focus-visible:ring-[#8b5e3c]/40 scroll-mt-24 scroll-mb-32 transition-colors";

/**
 * "Do math" entry: one round total. Phone number pads have no minus key, so
 * the sign is a separate toggle and the field takes digits only.
 */
function TotalInput({
  name,
  value,
  onChange,
}: {
  name: string;
  value: number | null;
  onChange: (value: number | null) => void;
}) {
  const id = useId();
  // The toggle only needs its own state while there is no non-zero value.
  const [signPressed, setNegative] = useState(value !== null && value < 0);
  const negative = value ? value < 0 : signPressed;
  const magnitude = value === null ? "" : String(Math.abs(value));
  const apply = (digits: number | null, isNegative: boolean) => {
    if (digits === null) return onChange(null);
    const signed = isNegative ? -digits : digits;
    onChange(
      Math.min(
        GAME_RULES.MAX_ROUND_SCORE,
        Math.max(GAME_RULES.MIN_ROUND_SCORE, signed),
      ) || 0,
    );
  };
  return (
    <div className="min-w-0 flex-1">
      <label
        htmlFor={`${id}-total`}
        className="sr-only"
      >
        {name} Round score
      </label>
      <div className="flex gap-1.5">
        <button
          type="button"
          aria-pressed={negative}
          aria-label={`${name} score is negative`}
          onClick={() => {
            setNegative(!negative);
            apply(value === null ? null : Math.abs(value), !negative);
          }}
          className={`press h-12 w-11 shrink-0 rounded-[10px] border-[1.5px] text-xl font-bold ${
            negative
              ? "border-[#b91c1c] bg-[#fef2f2] text-[#b91c1c]"
              : "border-[#e6d7c3] bg-[#fff7ea] text-[#8b5e3c]"
          }`}
        >
          −
        </button>
        <input
          id={`${id}-total`}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          value={magnitude}
          onChange={(e) => {
            const raw = e.target.value;
            // Desktop keyboards can type the sign directly.
            const typedNegative = raw.startsWith("-");
            const digits = typedNegative ? raw.slice(1) : raw;
            if (!/^\d*$/.test(digits)) return;
            const isNegative = typedNegative || negative;
            if (typedNegative) setNegative(true);
            apply(digits === "" ? null : parseInt(digits, 10), isNegative);
          }}
          className={`${inputClass} ${negative ? "text-[#b91c1c]" : ""}`}
          placeholder="—"
        />
      </div>
    </div>
  );
}

/** The entry fields' box; ScoreEntryColumns mirrors it so labels line up. */
const ENTRY_FIELDS = "flex w-[128px] min-w-0 shrink gap-2";

/**
 * Column labels for a stack of ScoreEntryCards, shown once above them. Each
 * field keeps its own screen-reader label, so this row is decoration.
 */
export function ScoreEntryColumns({ mode = "cards" }: { mode?: EntryMode }) {
  return (
    <div
      aria-hidden="true"
      className="flex items-end gap-3 px-[calc(0.75rem+1.5px)] text-xs font-semibold leading-tight text-[#8b5e3c]"
    >
      <span className="min-w-[calc(30px+0.75rem+4rem)] flex-1" />
      <span className={`${ENTRY_FIELDS} text-center`}>
        {mode === "total" ? (
          <>
            {/* Stands in for the minus toggle, so the label sits over the field. */}
            <span className="-mr-0.5 w-11 shrink-0" />
            <span className="min-w-0 flex-1">Round score</span>
          </>
        ) : (
          <>
            <span className="min-w-0 flex-1">Blitz left</span>
            <span className="min-w-0 flex-1">Cards</span>
          </>
        )}
      </span>
      <span className="w-7 shrink-0" />
    </div>
  );
}

export function ScoreEntryCard({
  name,
  color,
  mark,
  score,
  entry,
  status,
  mode = "cards",
  onUpdate,
  deltaFlash,
}: ScoreEntryCardProps) {
  const id = useId();
  return (
    <div
      className="relative bg-white border-[1.5px] border-[#e6d7c3] rounded-2xl p-3 flex items-center gap-3"
    >
      <PlayerMark name={name} color={color} label={mark} />
      <div className="min-w-16 flex-1">
        <div className="text-base font-bold leading-tight text-[#290806] [overflow-wrap:anywhere]">
          {name}
        </div>
        <div
          className={`text-xs ${score < 0 ? "text-[#b91c1c]" : "text-[#8b5e3c]"}`}
        >
          {score} pts
        </div>
      </div>

      <div className={ENTRY_FIELDS}>
        {mode === "total" ? (
          <TotalInput
            name={name}
            value={entry.total}
            onChange={(value) => onUpdate("total", value)}
          />
        ) : (
          <>
            <div className="min-w-0 flex-1">
              <label
                htmlFor={`${id}-blitz`}
                className="sr-only"
              >
                {name} Blitz left
              </label>
              <input
                id={`${id}-blitz`}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={
                  entry.blitzRemaining !== null
                    ? String(entry.blitzRemaining)
                    : ""
                }
                onChange={(e) =>
                  handleNumericInput(
                    e.target.value,
                    GAME_RULES.MAX_BLITZ_PILE,
                    (v) => onUpdate("blitzRemaining", v),
                  )
                }
                className={inputClass}
                placeholder="—"
              />
            </div>
            <div className="min-w-0 flex-1">
              <label
                htmlFor={`${id}-cards`}
                className="sr-only"
              >
                {name} Cards played
              </label>
              <input
                id={`${id}-cards`}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={
                  entry.cardsPlayed !== null ? String(entry.cardsPlayed) : ""
                }
                onChange={(e) =>
                  handleNumericInput(
                    e.target.value,
                    GAME_RULES.MAX_CARDS_PLAYED,
                    (v) => onUpdate("cardsPlayed", v),
                  )
                }
                className={inputClass}
                placeholder="—"
              />
            </div>
          </>
        )}
      </div>

      <StatusIndicator status={status} />

      {/* Delta flash overlay */}
      {deltaFlash !== null && deltaFlash !== undefined && (
        <div
          className="absolute inset-0 flex items-center justify-center rounded-2xl animate-[deltaFlash_1.2s_ease-out_forwards] pointer-events-none"
          style={{ backgroundColor: deltaFlash >= 0 ? "#dcfce7" : "#fef2f2" }}
        >
          <span
            className={`text-2xl font-black ${deltaFlash >= 0 ? "text-[#2a6517]" : "text-[#b91c1c]"}`}
          >
            {deltaFlash > 0 ? `+${deltaFlash}` : deltaFlash}
          </span>
        </div>
      )}
    </div>
  );
}
