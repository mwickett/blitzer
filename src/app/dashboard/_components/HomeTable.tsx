import Link from "next/link";
import { Plus } from "lucide-react";
import { PlayerMark } from "@/components/scoring/PlayerMark";
import type { HomeTable as HomeTableData } from "@/lib/gameList";
import { SameTableButton } from "./SameTableButton";

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

const CARD =
  "rounded-[20px] border-[1.5px] border-borderWarm bg-white p-4 shadow-[0_3px_0_#e6d7c3] sm:p-5";
const TITLE =
  "mt-2 font-display text-[26px] font-bold leading-[1.1] tracking-[-0.02em] text-brandAccent [overflow-wrap:anywhere]";

/**
 * The first thing on Home is the table: the game being played, one tap from
 * its next round; or the last table, one tap from playing again.
 */
export function HomeTable({
  table,
  hasGames,
}: {
  table: HomeTableData;
  /** Whether the player has finished a game anywhere yet. */
  hasGames: boolean;
}) {
  if (!table) {
    return (
      <section aria-label="Start a game" className={CARD}>
        <p className="eyebrow">{hasGames ? "At the table" : "No games yet"}</p>
        <h2 className={TITLE}>
          {hasGames
            ? "Cards out? Start a game."
            : "Your stats start with your first game."}
        </h2>
        {!hasGames && (
          <p className="mt-1.5 text-sm leading-snug text-textBody">
            Score a game of Dutch Blitz and this page fills up with your win
            rate, streaks, rivals, and best hands.
          </p>
        )}
        <Link
          href="/games/new"
          className="ink-key mt-4 flex min-h-[52px] items-center justify-center gap-2 rounded-[14px] px-4 text-base font-bold"
        >
          <Plus aria-hidden className="h-[18px] w-[18px]" strokeWidth={2.5} />
          Start a game
        </Link>
      </section>
    );
  }

  if (table.kind === "active") {
    const { game, standings, winThreshold } = table;
    const [first, second] = standings;
    const lead = first && second ? first.score - second.score : 0;
    const title =
      game.roundCount === 0
        ? "Round 1 is waiting"
        : lead > 0
          ? `${first.name} leads by ${lead}`
          : `Level at the top on ${first?.score ?? 0}`;
    return (
      <section aria-label="Game in progress" className={CARD}>
        <p className="eyebrow">
          In progress · Round {game.roundCount + 1} · First to {winThreshold}
        </p>
        <h2 className={TITLE}>{title}</h2>
        <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-3" aria-label="Scores">
          {standings.map((player) => (
            <li key={player.key} className="flex items-center gap-2">
              <PlayerMark
                name={player.name}
                color={player.color}
                label={player.mark}
                size="sm"
              />
              <span className="sr-only">{player.name}</span>
              <span
                className={`figure text-xl ${
                  player.score < 0 ? "text-loss" : "text-brandAccent"
                }`}
              >
                {`${player.score}`.replace("-", "−")}
              </span>
            </li>
          ))}
        </ul>
        <Link
          href={`/games/${game.id}`}
          className="ink-key mt-4 flex min-h-[52px] items-center justify-center rounded-[14px] px-4 text-base font-bold"
        >
          {game.roundCount === 0 ? "Enter round 1" : "Back to the game"}
        </Link>
      </section>
    );
  }

  const { game, endedAt } = table;
  return (
    <section aria-label="Play again" className={CARD}>
      <p className="eyebrow">
        Last game{endedAt ? ` · ${shortDate(endedAt)}` : ""}
      </p>
      <h2 className={TITLE}>
        {game.winnerName ? `${game.winnerName} won. Again?` : "Play again?"}
      </h2>
      <ul className="mt-4 flex flex-wrap gap-x-3 gap-y-2.5" aria-label="Players">
        {game.players.map((player) => (
          <li
            key={player.key}
            className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-brandAccent"
          >
            <PlayerMark
              name={player.name}
              color={player.color}
              label={player.mark}
              size="sm"
            />
            <span className="[overflow-wrap:anywhere]">{player.name}</span>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap gap-2">
        <SameTableButton gameId={game.id} playerCount={game.players.length} />
        <Link
          href="/games/new"
          className="paper-key flex min-h-[52px] shrink-0 items-center justify-center gap-1.5 rounded-[14px] px-4 text-base font-bold"
        >
          <Plus aria-hidden className="h-[18px] w-[18px]" strokeWidth={2.5} />
          New table
        </Link>
      </div>
    </section>
  );
}
