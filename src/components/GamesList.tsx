import Link from "next/link";
import Form from "next/form";
import { ChevronRight, NotebookPen, Plus, SlidersHorizontal, Tag, QrCode } from "lucide-react";
import { PlayerMark } from "@/components/scoring/PlayerMark";
import { cn } from "@/lib/utils";
import {
  gameListHref,
  type GameListItem,
  type GameListPage,
  type GameStatusFilter,
} from "@/lib/gameList";

const statusLabels = {
  lobby: "Waiting in lobby",
  expired: "Expired lobby",
  completed: "Completed",
  active: "In progress",
  ended: "Ended without winner",
};

/** The status filters, in the order the chips show them. */
const STATUS_CHIPS: { status: GameStatusFilter; label: string }[] = [
  { status: "all", label: "All" },
  { status: "active", label: "In progress" },
  { status: "completed", label: "Finished" },
  { status: "lobby", label: "In lobby" },
  { status: "ended", label: "No winner" },
  { status: "expired", label: "Expired lobby" },
];

const FIELD =
  "h-11 rounded-xl border-[1.5px] border-borderWarm bg-white px-3 text-base text-brandAccent outline-hidden focus:border-brandAccent sm:text-sm";

const utc = (iso: string, options: Intl.DateTimeFormatOptions) =>
  new Date(iso).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });

/** One line for what a game came to: who won, or where it stands. */
function headline(game: GameListItem) {
  if (game.status === "completed") {
    return game.winnerName ? `${game.winnerName} won` : "Completed";
  }
  if (game.status === "active") return "In progress";
  return statusLabels[game.status];
}

/** Games group under the month they started; lobbies have no start yet. */
function groupLabel(game: GameListItem) {
  return game.startedAt
    ? utc(game.startedAt, { month: "long", year: "numeric" })
    : "Not started";
}

function GameRow({ game }: { game: GameListItem }) {
  const names = game.players.map((player) => player.name).join(", ");
  const live = game.status === "active" || game.status === "lobby";
  return (
    <li className="border-t border-borderSoft first:border-t-0">
      <Link
        href={`/games/${game.id}${game.status === "lobby" ? "/lobby" : ""}`}
        className="flex items-center gap-3 px-3.5 py-3 active:bg-well hover:bg-surfaceSubtle"
      >
        <span className="w-9 shrink-0 text-center">
          {game.startedAt ? (
            <time dateTime={game.startedAt} title={utc(game.startedAt, { year: "numeric", month: "short", day: "numeric" })}>
              <span className="figure block text-[22px] text-brandAccent">
                {utc(game.startedAt, { day: "numeric" })}
              </span>
              <span className="mt-1 block text-[10px] font-bold uppercase leading-none tracking-[0.08em] text-textMuted">
                {utc(game.startedAt, { weekday: "short" })}
              </span>
              <span className="sr-only">
                {utc(game.startedAt, { year: "numeric", month: "short", day: "numeric" })}
              </span>
            </time>
          ) : (
            <>
              <QrCode
                aria-hidden="true"
                className="mx-auto h-6 w-6 text-[#b39c7d]"
                strokeWidth={1.75}
              />
              <span className="sr-only">Not started</span>
            </>
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span
              className={cn(
                "min-w-0 truncate text-[15px] font-bold leading-tight",
                game.status === "expired" ? "text-textMuted" : "text-brandAccent",
              )}
            >
              {headline(game)}
            </span>
            {live && (
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 self-center rounded-full bg-gain"
              />
            )}
            <span className="ml-auto shrink-0 text-xs tabular-nums text-textMuted">
              {game.roundCount} {game.roundCount === 1 ? "round" : "rounds"}
              {game.kind === "PICKUP" && game.startedAt ? " · Pickup" : ""}
            </span>
          </span>
          <span className="mt-1.5 flex items-center gap-2">
            <span className="flex shrink-0 gap-1" aria-hidden="true">
              {game.players.map((player) => (
                <PlayerMark
                  key={player.key}
                  name={player.name}
                  color={player.color}
                  label={player.mark}
                  size="sm"
                />
              ))}
            </span>
            <span className="min-w-0 truncate text-[13px] text-textMuted">
              {names}
            </span>
          </span>
          {(game.tag || game.note) && (
            <span className="mt-1.5 flex min-w-0 items-center gap-2 text-xs text-textMuted">
              {game.tag && (
                <span className="flex min-w-0 max-w-[50%] shrink-0 items-center gap-1 rounded-md bg-well px-1.5 py-0.5 font-semibold text-textBody">
                  <Tag aria-hidden className="h-3 w-3 shrink-0" />
                  <span className="sr-only">Tag: </span>
                  <span className="truncate">{game.tag}</span>
                </span>
              )}
              {game.note && (
                <span className="flex min-w-0 items-center gap-1">
                  <NotebookPen aria-hidden className="h-3 w-3 shrink-0" />
                  <span className="sr-only">Note: </span>
                  <span className="truncate">{game.note}</span>
                </span>
              )}
            </span>
          )}
        </span>
        <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-[#cdb99c]" />
      </Link>
    </li>
  );
}

export default function GameList({
  page,
  legacy = false,
}: {
  page: GameListPage;
  legacy?: boolean;
}) {
  const basePath = legacy ? "/games/legacy" : "/games";
  const { games, filters, playerOptions } = page;
  const detailFilters =
    filters.players.length + (filters.search ? 1 : 0) + (filters.tag ? 1 : 0);
  const hasFilters = filters.status !== "all" || detailFilters > 0;
  const firstPage = gameListHref(basePath, filters);

  // Consecutive games that started in the same month share a heading.
  const groups: { label: string; games: GameListItem[] }[] = [];
  for (const game of games) {
    const label = groupLabel(game);
    const current = groups[groups.length - 1];
    if (current?.label === label) current.games.push(game);
    else groups.push({ label, games: [game] });
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-4 md:pt-8">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-[30px] font-bold leading-none tracking-[-0.02em] text-brandAccent">
            {legacy ? "Legacy games" : "Games"}
          </h1>
          <p className="mt-2 text-sm text-textMuted">
            Showing {games.length} of {page.totalMatches} matching{" "}
            {page.totalMatches === 1 ? "game" : "games"}.
          </p>
        </div>
        <Link
          href={legacy ? "/games" : "/games/new"}
          className={cn(
            "h-10 shrink-0 items-center gap-1.5 rounded-xl px-4 text-sm font-bold",
            // On a phone the tab bar's own button starts a game.
            legacy ? "paper-key flex" : "ink-key hidden md:flex",
          )}
        >
          {!legacy && <Plus aria-hidden className="h-4 w-4" strokeWidth={2.5} />}
          {legacy ? "Back to games" : "New game"}
        </Link>
      </div>
      {legacy && (
        <p className="mt-2 text-sm text-textMuted">
          Games from before Circles are read-only and still count toward your
          personal statistics.
        </p>
      )}

      <nav
        aria-label="Game status"
        className="scrollbar-hide relative -mx-4 mt-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]"
      >
        {STATUS_CHIPS.filter(
          ({ status }) =>
            !legacy || (status !== "lobby" && status !== "expired"),
        ).map(({ status, label }) => (
          <Link
            key={status}
            href={gameListHref(basePath, { ...filters, status })}
            aria-current={filters.status === status ? "true" : undefined}
            className={cn(
              "press flex h-9 shrink-0 items-center rounded-full border-[1.5px] px-3.5 text-[13px] font-semibold",
              filters.status === status
                ? "border-brandAccent bg-brandAccent text-brand"
                : "border-borderWarm bg-white text-textBody",
            )}
          >
            {label}
          </Link>
        ))}
      </nav>

      <details
        open={detailFilters > 0}
        className="group mt-3 rounded-2xl border-[1.5px] border-borderWarm bg-white"
      >
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3.5 text-sm font-semibold text-brandAccent [&::-webkit-details-marker]:hidden">
          <SlidersHorizontal aria-hidden className="h-4 w-4 text-textMuted" />
          Filter by player or tag
          {detailFilters > 0 && (
            <span className="rounded-full bg-brandAccent px-2 py-0.5 text-[11px] font-bold leading-none text-brand">
              {detailFilters}
            </span>
          )}
          <ChevronRight
            aria-hidden
            className="ml-auto h-4 w-4 text-textMuted transition-transform duration-200 group-open:rotate-90"
          />
        </summary>
        <Form
          action={basePath}
          key={JSON.stringify(filters)}
          className="space-y-4 border-t border-borderSoft p-3.5"
        >
          <div className="flex flex-wrap items-end gap-3">
            <label
              className="grid gap-1.5 text-[13px] font-semibold text-textBody"
              htmlFor="game-status"
            >
              Game status
              <select
                id="game-status"
                name="status"
                defaultValue={filters.status}
                className={cn(FIELD, "font-normal")}
              >
                <option value="all">All games</option>
                {Object.entries(statusLabels)
                  .filter(
                    ([status]) =>
                      !legacy || (status !== "lobby" && status !== "expired"),
                  )
                  .map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
              </select>
            </label>
            <label
              className="grid gap-1.5 text-[13px] font-semibold text-textBody"
              htmlFor="game-tag"
            >
              Tag
              <input
                id="game-tag"
                name="tag"
                type="search"
                defaultValue={filters.tag}
                maxLength={24}
                placeholder="Any tag"
                className={cn(FIELD, "w-36 font-normal")}
              />
            </label>
          </div>
          <fieldset className="space-y-3">
            <legend className="text-[13px] font-semibold text-textBody">
              Players
              {filters.players.length > 0
                ? ` (${filters.players.length} selected)`
                : ""}
            </legend>
            <div className="flex flex-wrap items-end gap-2">
              <label className="sr-only" htmlFor="player-search">
                Find a player
              </label>
              <input
                id="player-search"
                name="search"
                type="search"
                defaultValue={filters.search}
                maxLength={100}
                placeholder="Find a player"
                className={cn(FIELD, "min-w-0 flex-1 font-normal")}
              />
              <button
                type="submit"
                className="paper-key h-11 shrink-0 rounded-xl px-4 text-sm font-bold"
              >
                Search players
              </button>
            </div>
            <p className="text-xs leading-snug text-textMuted">
              Choose up to eight players. Matching games include every selected
              player. Choices come from all games you can view
              {legacy ? " in this legacy list" : " in this list"}.
            </p>
            {playerOptions.length > 0 ? (
              <div className="grid max-h-48 grid-cols-2 gap-x-3 overflow-y-auto sm:grid-cols-3">
                {playerOptions.map((player) => (
                  <label
                    key={player.key}
                    className="flex min-h-10 min-w-0 items-center gap-2 text-sm text-brandAccent"
                  >
                    <input
                      type="checkbox"
                      name="player"
                      value={player.key}
                      defaultChecked={filters.players.includes(player.key)}
                      className="h-4 w-4 shrink-0 accent-[#290806]"
                    />
                    <span className="wrap-break-word">
                      {player.name}
                      {player.key.startsWith("guest:") ? " (guest)" : ""}
                    </span>
                  </label>
                ))}
              </div>
            ) : (
              <p className="text-sm text-textMuted">
                No players match this search.
              </p>
            )}
            {page.hasMorePlayerOptions && (
              <p className="text-xs text-textMuted">
                More players are available. Search by name to find them.
              </p>
            )}
            {filters.players.length > 8 && (
              <p role="alert" className="text-sm text-loss">
                Select at most eight players.
              </p>
            )}
          </fieldset>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              className="ink-key h-11 rounded-xl px-5 text-sm font-bold"
            >
              Apply filters
            </button>
            {hasFilters && (
              <Link
                href={basePath}
                className="press flex h-11 items-center rounded-full px-4 text-sm font-semibold text-textMuted active:bg-well"
              >
                Clear filters
              </Link>
            )}
          </div>
        </Form>
      </details>

      {games.length === 0 ? (
        <p className="py-12 text-center text-sm text-textMuted">
          No games match these filters.
        </p>
      ) : (
        <div className="mt-5 space-y-5">
          {groups.map((group, index) => (
            <section key={`${group.label}-${index}`}>
              <h2 className="eyebrow mb-2 px-1">{group.label}</h2>
              <ul
                aria-label={`Games, ${group.label}`}
                className="overflow-hidden rounded-2xl border-[1.5px] border-borderWarm bg-white"
              >
                {group.games.map((game) => (
                  <GameRow key={game.id} game={game} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      {(filters.cursor || page.nextCursor) && (
        <nav
          aria-label="Game pages"
          className="mt-6 flex items-center justify-between gap-3"
        >
          {filters.cursor ? (
            <Link
              href={firstPage}
              className="paper-key flex h-11 items-center rounded-xl px-4 text-sm font-bold"
            >
              First page
            </Link>
          ) : (
            <span />
          )}
          {page.nextCursor && (
            <Link
              href={gameListHref(basePath, filters, page.nextCursor)}
              className="paper-key flex h-11 items-center rounded-xl px-4 text-sm font-bold"
            >
              Next page
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
