import { type EntryStatus } from "./types";

const LABELS: Record<EntryStatus, string> = {
  empty: "Not entered",
  partial: "Partly entered",
  complete: "Entered",
};

/** Dashed ring until a player's round is in, then a solid green check. */
export function StatusIndicator({ status }: { status: EntryStatus }) {
  return (
    <svg
      role="img"
      aria-label={LABELS[status]}
      viewBox="0 0 28 28"
      className="h-7 w-7 shrink-0"
    >
      {status === "complete" ? (
        <>
          <circle cx="14" cy="14" r="14" fill="#2a6517" />
          <path
            d="M8 14.5l4 4 8-9"
            fill="none"
            stroke="#fff"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : (
        <>
          <circle
            cx="14"
            cy="14"
            r="12.5"
            fill="none"
            stroke={status === "partial" ? "#b45309" : "#a08a6f"}
            strokeWidth="2"
            strokeDasharray="4 4"
          />
          {status === "partial" && <circle cx="14" cy="14" r="4" fill="#b45309" />}
        </>
      )}
    </svg>
  );
}
