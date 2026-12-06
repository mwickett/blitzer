import Link from "next/link";
import type {
  CircleRecord,
  CircleRecordKind,
} from "@/server/queries/circleRecords";

const LABELS: Record<CircleRecordKind, string> = {
  highestRound: "Highest round",
  lowestRound: "Lowest round",
  mostBlitzes: "Most blitzes in a game",
  biggestComeback: "Biggest comeback",
  longestGame: "Longest game",
  fastestWin: "Fastest win",
};

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function formatDate(at: Date): string {
  return at.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function recordLabel(kind: CircleRecordKind): string {
  return LABELS[kind];
}

/** The headline number, with its unit where the bare number would be unclear. */
export function recordValue(record: CircleRecord): string {
  switch (record.kind) {
    case "highestRound":
    case "lowestRound":
      return record.value < 0
        ? `−${Math.abs(record.value)}`
        : `${record.value}`;
    case "mostBlitzes":
      return `${record.value}`;
    case "biggestComeback":
      return `${record.value} pts`;
    case "longestGame":
    case "fastestWin":
      return plural(record.value, "round");
  }
}

/** One line of who and how, e.g. "Priya in round 4". */
export function recordDetail(record: CircleRecord): string {
  const who = record.playerName ?? "";
  switch (record.kind) {
    case "highestRound":
    case "lowestRound":
      return record.roundNumber ? `${who} in round ${record.roundNumber}` : who;
    case "mostBlitzes":
      return `${who} emptied their Blitz pile ${plural(record.value, "time")}`;
    case "biggestComeback":
      return `${who} won from ${record.value} points behind`;
    case "longestGame":
      return "Most rounds in a finished game";
    case "fastestWin":
      return `${who} reached the target`;
  }
}

export function CircleRecordBook({ records }: { records: CircleRecord[] }) {
  if (records.length === 0) return null;

  return (
    <section>
      <h2 className="font-display text-xl font-bold tracking-[-0.01em] text-brandAccent">
        Record book
      </h2>
      <p className="mt-1 text-sm leading-snug text-textMuted">
        All-time bests and worsts from your Circle games. The first game to set
        a record keeps it until someone beats it.
      </p>
      <ul className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border-[1.5px] border-borderWarm bg-borderSoft lg:grid-cols-3">
        {records.map((record) => (
          <li key={record.kind} className="bg-white">
            <Link
              href={`/games/${record.gameId}`}
              className="flex h-full flex-col px-3.5 py-3.5 active:bg-well hover:bg-surfaceSubtle"
            >
              <span className="eyebrow leading-tight">
                {recordLabel(record.kind)}
              </span>
              <span className="figure mt-2 text-[26px] text-brandAccent">
                {recordValue(record)}
              </span>
              <span className="mt-1.5 text-xs leading-snug text-textMuted">
                {recordDetail(record)}
              </span>
              <span className="mt-0.5 text-xs leading-snug text-textMuted">
                {formatDate(record.at)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Shown on a finished game that holds one or more Circle records. */
export function GameRecordsHeld({ records }: { records: CircleRecord[] }) {
  if (records.length === 0) return null;

  return (
    <section
      aria-labelledby="game-records-heading"
      className="mx-4 mt-6 rounded-2xl border-[1.5px] border-dashed border-brandAccent bg-white p-4"
    >
      <h2 id="game-records-heading" className="eyebrow text-brandAccent">
        {records.length === 1 ? "Circle record" : "Circle records"}
      </h2>
      <ul className="mt-2.5 space-y-1.5 text-sm text-brandAccent">
        {records.map((record) => (
          <li key={record.kind}>
            <span className="font-bold">{recordLabel(record.kind)}:</span>{" "}
            <span className="tabular-nums">{recordValue(record)}</span>
            <span className="text-textMuted">
              {" "}
              · {recordDetail(record)}
            </span>
          </li>
        ))}
      </ul>
      <Link
        href="/circles"
        className="mt-3 inline-block text-xs font-semibold text-textMuted underline underline-offset-4"
      >
        See the record book
      </Link>
    </section>
  );
}
