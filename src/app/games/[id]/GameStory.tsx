import { tellGameStory } from "@/server/ai/gameStory";
import { BookOpen } from "lucide-react";
import type { GameDetail } from "@/server/queries/games";

/** Streams in under the finished scoreboard; a failed story never breaks the page. */
export default async function GameStory({ game, viewerId }: { game: GameDetail; viewerId: string }) {
  const result = await tellGameStory(game, viewerId, "game_story");
  if (!result) return null;

  return (
    <section
      aria-labelledby="game-story-heading"
      className="mx-4 mt-6 rounded-2xl border-[1.5px] border-borderWarm bg-white px-4 pt-4 pb-3.5"
    >
      <h2 id="game-story-heading" className="eyebrow flex items-center gap-2">
        <BookOpen aria-hidden="true" className="h-4 w-4" />
        The story of this game
      </h2>
      <p className="mt-3 whitespace-pre-wrap font-display text-[17px] leading-[1.55] text-brandAccent">
        {result.story}
      </p>
      <p className="mt-3 text-xs text-textMuted">
        Written by AI from this game&apos;s scores.
      </p>
    </section>
  );
}

export function GameStorySkeleton() {
  return (
    <div
      className="mx-4 mt-6 rounded-2xl border-[1.5px] border-borderWarm bg-white p-4 text-sm text-textMuted"
      aria-live="polite"
    >
      Writing the story of this game…
    </div>
  );
}
