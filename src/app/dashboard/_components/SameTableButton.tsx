"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { usePostHog } from "posthog-js/react";
import { cloneGame } from "@/server/mutations/games";

/** Seats the last game's players in a new game and opens its first round. */
export function SameTableButton({
  gameId,
  playerCount,
}: {
  gameId: string;
  playerCount: number;
}) {
  const router = useRouter();
  const posthog = usePostHog();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const starting = useRef(false);

  const start = async () => {
    if (starting.current) return;
    starting.current = true;
    setPending(true);
    setError(null);
    try {
      posthog?.capture("home_same_table_again", { player_count: playerCount });
    } catch {
      // Optional analytics must not prevent creating the game.
    }
    try {
      const id = await cloneGame(gameId);
      // Stay disabled until the new game replaces this page.
      router.push(`/games/${id}`);
    } catch (cause) {
      starting.current = false;
      setPending(false);
      setError(
        cause instanceof Error && cause.message
          ? cause.message
          : "Unable to start the game. Please try again.",
      );
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={start}
        disabled={pending}
        className="ink-key flex min-h-[52px] min-w-0 flex-1 items-center justify-center gap-2 rounded-[14px] px-4 text-base font-bold"
      >
        <RotateCcw aria-hidden className="h-[18px] w-[18px]" />
        {pending ? "Dealing…" : "Same table again"}
      </button>
      {error && (
        <p role="alert" className="order-last w-full text-sm text-loss">
          {error}
        </p>
      )}
    </>
  );
}
