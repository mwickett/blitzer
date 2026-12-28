"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { savePhoneGameToAccount } from "@/server/mutations/phoneGames";
import { removePhoneGame, type PhoneGame } from "@/lib/phoneGames";
import { usePhoneGames } from "./usePhoneGames";

const noSubscription = () => () => {};

function describe(games: PhoneGame[]) {
  if (games.length > 1) return `${games.length} games`;
  const names = games[0].players
    .filter((player) => !player.isHost)
    .map((player) => player.name);
  const others =
    names.length > 2
      ? `${names[0]} and ${names.length - 1} others`
      : names.join(" and ");
  return `your game with ${others}`;
}

/**
 * For a signed-in player whose phone still holds games scored signed out.
 * Coming back from "Save this game" they are saved without another question.
 * Otherwise it asks first, since someone else may have signed in here.
 */
export function PhoneGameClaim({
  saveNow,
  children,
}: {
  saveNow: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const { games } = usePhoneGames();
  const hydrated = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState("");
  const [later, setLater] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const running = useRef(false);

  const save = useCallback(async () => {
    if (running.current || games.length === 0) return;
    running.current = true;
    setStatus("saving");
    setError("");
    const savedIds: string[] = [];
    try {
      let refusal = "";
      let opened = "";
      // Oldest first, so the one just played is the page that opens.
      for (const game of games) {
        const result = await savePhoneGameToAccount(game);
        if (result.ok) {
          opened = result.gameId;
          savedIds.push(game.id);
        } else refusal = result.message;
      }
      setError(refusal);
      setStatus(refusal ? "idle" : "saved");
      if (!refusal) router.replace(`/games/${opened}`);
    } catch {
      setError("Couldn't save just now. Your game is still on this phone.");
      setStatus("idle");
    } finally {
      // Last, so this screen doesn't lose its games while it is saving them.
      for (const id of savedIds) removePhoneGame(id);
      running.current = false;
    }
  }, [games, router]);

  const started = useRef(false);
  useEffect(() => {
    if (!saveNow || !hydrated || started.current || games.length === 0) return;
    started.current = true;
    void save();
  }, [saveNow, hydrated, games.length, save]);

  const waiting =
    status !== "idle" ||
    (saveNow && (!hydrated || (games.length > 0 && !error)));
  if (waiting) {
    return (
      <p
        role="status"
        className="px-4 py-24 text-center font-display text-xl font-bold text-brandAccent"
      >
        Saving your game…
      </p>
    );
  }
  if (games.length === 0 || later) return children;

  return (
    <div className="view-enter mx-auto w-full max-w-md px-4 py-10">
      <h1 className="font-display text-[28px] font-bold leading-[1.1] tracking-[-0.02em] text-brandAccent">
        {games.length === 1
          ? "There's a game on this phone"
          : "There are games on this phone"}
      </h1>
      <p className="mt-3 text-base leading-snug text-textBody">
        Save {describe(games)} to your account? The host&rsquo;s scores become
        yours.
      </p>
      {error && (
        <p role="alert" className="mt-3 text-sm text-loss">
          {error}
        </p>
      )}
      <div className="mt-6 grid gap-2">
        <button
          type="button"
          onClick={save}
          className="ink-key flex min-h-14 items-center justify-center rounded-[14px] px-4 text-[17px] font-bold"
        >
          {error ? "Try again" : "Save to my account"}
        </button>
        <button
          type="button"
          onClick={() => setLater(true)}
          className="paper-key flex min-h-14 items-center justify-center rounded-[14px] px-4 text-[17px] font-bold"
        >
          Not now
        </button>
        <button
          type="button"
          onClick={() => {
            if (!confirmDelete) return setConfirmDelete(true);
            for (const game of games) removePhoneGame(game.id);
          }}
          className="min-h-11 text-sm font-semibold text-textMuted underline underline-offset-4"
        >
          {confirmDelete
            ? "Tap again to delete for good"
            : games.length === 1
              ? "Delete it from this phone"
              : "Delete them from this phone"}
        </button>
      </div>
    </div>
  );
}
