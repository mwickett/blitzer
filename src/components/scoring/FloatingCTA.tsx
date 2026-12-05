"use client";

export type CTAState =
  | { mode: "submit"; remainingCount: number; allComplete: boolean }
  | { mode: "nextRound"; roundNumber: number }
  | { mode: "gameOver" };

export function FloatingCTA({
  state,
  onAction,
  disabled = false,
}: {
  state: CTAState;
  onAction: () => void;
  disabled?: boolean;
}) {
  if (state.mode === "gameOver") return null;

  const isSubmit = state.mode === "submit";
  const isDisabled = disabled || (isSubmit && !state.allComplete);
  const label = isSubmit
    ? state.allComplete
      ? "Submit Round"
      : `Submit Round (${state.remainingCount} remaining)`
    : `Enter Round ${state.roundNumber} Scores`;

  return (
    <div className="sticky bottom-0 z-40 p-4 pb-safe bg-linear-to-t from-[#fff7ea] via-[#fff7ea] to-transparent pt-8">
      <div className="max-w-[440px] mx-auto">
        <button
          type="button"
          onClick={onAction}
          disabled={isDisabled}
          className={`w-full min-h-14 py-3.5 rounded-2xl text-[17px] font-bold press ${
            isDisabled
              ? "bg-[#f0e6d2] text-[#a08a6f] cursor-not-allowed"
              : "bg-[#290806] text-[#fff7ea] hover:bg-[#3d1a0a] cursor-pointer"
          }`}
        >
          {label}
        </button>
      </div>
    </div>
  );
}
