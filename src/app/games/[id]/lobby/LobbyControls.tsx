"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Link2 } from "lucide-react";
import { startPickupGame } from "@/server/mutations/lobbies";
import { StickyAction } from "@/components/scoring/StickyAction";

interface LobbyControlsProps {
  gameId: string;
  joinUrl: string;
  isHost: boolean;
  canStart: boolean;
}

export function LobbyControls({
  gameId,
  joinUrl,
  isHost,
  canStart,
}: LobbyControlsProps) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = window.setInterval(refreshWhenVisible, 5_000);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [router]);

  // The Clipboard API rejects outside secure contexts and on some older
  // mobile browsers — the lobby code below is the fallback, so say so rather
  // than leaving an unhandled rejection and a button that did nothing.
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setError("");
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1_800);
    } catch {
      setError("Couldn't copy the link — share the lobby code instead.");
    }
  };

  const startGame = () => {
    startTransition(async () => {
      try {
        const result = await startPickupGame(gameId);
        if (!result.ok) {
          setError(result.message);
          return;
        }
        router.push(`/games/${gameId}`);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Unable to start");
      }
    });
  };

  return (
    <StickyAction
      className="mt-0"
      notice={
        <>
          {!isHost && (
            <p className="mb-2 text-center text-sm text-textMuted">
              Waiting for the host to start the game…
            </p>
          )}
          {error && (
            <p role="alert" className="mb-2 text-sm font-semibold text-loss">
              {error}
            </p>
          )}
        </>
      }
    >
      <button
        type="button"
        onClick={copy}
        className={
          isHost
            ? "paper-key flex min-h-14 shrink-0 items-center justify-center gap-2 rounded-[14px] px-4 text-sm font-bold"
            : "paper-key flex min-h-14 flex-1 items-center justify-center gap-2 rounded-[14px] px-4 text-sm font-bold"
        }
      >
        {copied ? (
          <Check className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Link2 className="h-4 w-4" aria-hidden="true" />
        )}
        {copied ? "Copied" : "Copy join link"}
      </button>

      {isHost && (
        <button
          type="button"
          className="ink-key min-h-14 min-w-0 flex-1 rounded-[14px] px-3 text-[17px] font-bold"
          disabled={!canStart || pending}
          onClick={startGame}
        >
          {pending
            ? "Starting…"
            : canStart
              ? "Start game"
              : "Waiting for another player"}
        </button>
      )}
    </StickyAction>
  );
}
