import Link from "next/link";
import type { HighlightGame, HighlightRival, PlayerHighlights as Highlights } from "@/server/queries/playerHighlights";
import { MomentIcon } from "@/components/MomentIcon";

type Moment = {
  key: string;
  emoji: string;
  title: string;
  headline: string;
  detail: string;
  gameId?: string;
};

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
const when = (game: HighlightGame) =>
  game.finishedAt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const record = (rival: HighlightRival) =>
  `You ${rival.wins}, ${rival.name} ${rival.losses} across ${plural(rival.gamesPlayed, "game")}`;

export function highlightMoments(highlights: Highlights): Moment[] {
  const { currentStreak, rivals, biggestComeback, closestWin, biggestWin, heartbreaker, blitzStreak } = highlights;
  const moments: Array<Moment | null> = [
    currentStreak && currentStreak.length >= 2
      ? currentStreak.result === "W"
        ? { key: "streak", emoji: "🔥", title: "On a heater", headline: plural(currentStreak.length, "win") + " in a row", detail: `Best recent run: ${plural(highlights.longestWinStreak, "win")}` }
        : { key: "streak", emoji: "🌧️", title: "Due for a bounce", headline: `${currentStreak.length} losses in a row`, detail: `Your best recent run is ${plural(highlights.longestWinStreak, "win")}` }
      : null,
    biggestComeback
      ? { key: "comeback", emoji: "🎢", title: "Biggest comeback", headline: `Down ${biggestComeback.maxDeficit}, still won`, detail: when(biggestComeback), gameId: biggestComeback.gameId }
      : null,
    rivals.nemesis
      ? { key: "nemesis", emoji: "😈", title: "Your nemesis", headline: rivals.nemesis.name, detail: record(rivals.nemesis) }
      : null,
    rivals.favoriteOpponent
      ? { key: "favorite", emoji: "😇", title: "Favorite opponent", headline: rivals.favoriteOpponent.name, detail: record(rivals.favoriteOpponent) }
      : null,
    closestWin
      ? { key: "closest", emoji: "😅", title: "Photo finish", headline: closestWin.finalMargin ? `Won by ${plural(closestWin.finalMargin, "point")}` : "Won on a tiebreak", detail: when(closestWin), gameId: closestWin.gameId }
      : null,
    heartbreaker
      ? { key: "heartbreaker", emoji: "💔", title: "So close", headline: heartbreaker.finalMargin ? `Lost by ${plural(-heartbreaker.finalMargin, "point")}` : "Lost on a tiebreak", detail: when(heartbreaker), gameId: heartbreaker.gameId }
      : null,
    biggestWin
      ? { key: "blowout", emoji: "🚀", title: "Biggest blowout", headline: `Won by ${plural(biggestWin.finalMargin, "point")}`, detail: when(biggestWin), gameId: biggestWin.gameId }
      : null,
    blitzStreak
      ? { key: "blitz", emoji: "⚡", title: "Hottest hand", headline: `${blitzStreak.rounds} blitzes in a row`, detail: "In a single game", gameId: blitzStreak.gameId }
      : null,
    !rivals.nemesis && !rivals.favoriteOpponent && rivals.mostPlayed
      ? { key: "rival", emoji: "🤝", title: "Usual suspect", headline: rivals.mostPlayed.name, detail: record(rivals.mostPlayed) }
      : null,
  ];
  return moments.filter((moment): moment is Moment => moment !== null);
}

export default function PlayerHighlights({ highlights }: { highlights: Highlights }) {
  const moments = highlightMoments(highlights);

  if (!highlights.sampledGames) {
    return (
      <div className="rounded-2xl border-[1.5px] border-dashed border-borderWarm p-6 text-center text-sm text-textMuted">
        Finish a game to start collecting highlights.
      </div>
    );
  }

  return (
    <section aria-labelledby="highlights-heading">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <h2
          id="highlights-heading"
          className="font-display text-xl font-bold tracking-[-0.01em] text-brandAccent"
        >
          Highlights
        </h2>
        {highlights.recentResults.length ? (
          <div className="flex items-center gap-1" aria-label="Recent results, oldest to newest">
            <span className="eyebrow mr-1.5">Recent form</span>
            {/* Oldest to newest, the same direction as the dashboard. */}
            {[...highlights.recentResults].reverse().map((result, index) => (
              <span
                key={index}
                title={result === "W" ? "Win" : "Loss"}
                className={`flex h-6 w-6 items-center justify-center rounded-md text-xs font-bold ${
                  result === "W"
                    ? "bg-brandAccent text-brand"
                    : "border-[1.5px] border-borderWarm bg-white text-textMuted"
                }`}
              >
                {result}
              </span>
            ))}
          </div>
        ) : null}
      </div>
      {moments.length ? (
        <ul className="mt-3 grid gap-px overflow-hidden rounded-2xl border-[1.5px] border-borderWarm bg-borderSoft sm:grid-cols-2">
          {moments.map((moment) => {
            const body = (
              <span className="flex items-center gap-3">
                <MomentIcon icon={moment.emoji} />
                <span className="min-w-0">
                  <span className="block text-xs font-medium text-textMuted">
                    {moment.title}
                  </span>
                  <span className="block text-base font-bold leading-tight text-brandAccent">
                    {moment.headline}
                  </span>
                  <span className="mt-0.5 block text-[13px] leading-snug text-textMuted">
                    {moment.detail}
                  </span>
                </span>
              </span>
            );
            return (
              <li key={moment.key} className="bg-white">
                {moment.gameId ? (
                  <Link
                    href={`/games/${moment.gameId}`}
                    className="block h-full px-3.5 py-3 active:bg-well hover:bg-surfaceSubtle"
                  >
                    {body}
                  </Link>
                ) : (
                  <div className="px-3.5 py-3">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-textMuted">
          Play a few more games and the stories will start showing up here.
        </p>
      )}
    </section>
  );
}
