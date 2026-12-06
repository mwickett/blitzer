"use client";

import { Check } from "lucide-react";
import { ACCENT_COLORS } from "@/lib/scoring/colors";

/** The palette as a row of card backs: one tap picks a player's colour. */
export function ColorPicker({
  value,
  onChange,
  usedColors = [],
  allowTakenColors = false,
}: {
  value: string | null;
  onChange: (color: string) => void;
  usedColors?: string[];
  /** A taken colour can still be picked: the two players swap. */
  allowTakenColors?: boolean;
}) {
  return (
    <div className="grid max-w-[400px] grid-cols-8 gap-1.5">
      {ACCENT_COLORS.map((c) => {
        const isUsed =
          !allowTakenColors &&
          usedColors.includes(c.value) &&
          c.value !== value;
        const isSelected = value === c.value;
        return (
          <button
            key={c.value}
            type="button"
            onClick={() => !isUsed && onChange(c.value)}
            className={`press flex h-11 items-center justify-center rounded-lg text-brand ${
              isSelected
                ? "shadow-[0_0_0_2px_#fff,0_0_0_4px_#290806]"
                : isUsed
                  ? "cursor-not-allowed opacity-25"
                  : ""
            }`}
            style={{ backgroundColor: c.value }}
            title={isUsed ? `${c.label} (taken)` : c.label}
            disabled={isUsed}
            aria-label={`${c.label}${isSelected ? " (selected)" : ""}${isUsed ? " (taken)" : ""}`}
          >
            {isSelected && (
              <Check aria-hidden className="h-4 w-4" strokeWidth={3} />
            )}
          </button>
        );
      })}
    </div>
  );
}
