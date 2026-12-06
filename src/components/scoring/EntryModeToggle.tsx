"use client";

import { type EntryMode } from "./types";

const OPTIONS: { mode: EntryMode; label: string }[] = [
  { mode: "cards", label: "Cards + Blitz" },
  { mode: "total", label: "Round totals" },
];

/** Switches between entering the card breakdown and "Do math" totals. */
export function EntryModeToggle({
  mode,
  onChange,
}: {
  mode: EntryMode;
  onChange: (mode: EntryMode) => void;
}) {
  return (
    <div
      role="group"
      aria-label="How to enter scores"
      className="inline-flex shrink-0 rounded-full bg-well p-[3px] text-xs font-semibold"
    >
      {OPTIONS.map((option) => (
        <button
          key={option.mode}
          type="button"
          aria-pressed={mode === option.mode}
          onClick={() => {
            if (mode !== option.mode) onChange(option.mode);
          }}
          className={`press min-h-9 rounded-full px-2.5 py-1.5 ${
            mode === option.mode
              ? "bg-white text-brandAccent shadow-[0_1px_0_#dccbb0]"
              : "text-textMuted"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
