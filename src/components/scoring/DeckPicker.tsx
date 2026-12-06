"use client";

import { DECKS, type DeckId } from "@/lib/scoring/decks";
import { DeckIcon } from "./DeckIcon";

/** Optional deck pick; choosing the selected deck again clears it. */
export function DeckPicker({
  value,
  onChange,
  playerName,
}: {
  value: DeckId | null;
  onChange: (deck: DeckId | null) => void;
  playerName: string;
}) {
  return (
    <div
      role="group"
      aria-label={`Deck for ${playerName} (optional)`}
      className="grid max-w-[400px] grid-cols-4 gap-1.5"
    >
      {DECKS.map((deck) => {
        const selected = value === deck.id;
        return (
          <button
            key={deck.id}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(selected ? null : deck.id)}
            className={`press flex min-h-10 items-center justify-center gap-1 rounded-lg border-[1.5px] px-1 text-xs font-semibold ${
              selected
                ? "border-brandAccent bg-brandAccent text-brand"
                : "border-borderWarm bg-white text-textBody"
            }`}
          >
            <DeckIcon deck={deck.id} className="h-4 w-4 shrink-0" />
            {deck.label}
          </button>
        );
      })}
    </div>
  );
}
