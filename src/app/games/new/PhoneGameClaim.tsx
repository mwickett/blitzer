"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { savePhoneGameToAccount } from "@/server/mutations/phoneGames";
import {
  readPhoneGames,
  removePhoneGame,
  takePhoneGameSave,
  type PhoneGame,
} from "@/lib/phoneGames";
import { usePhoneGames } from "./usePhoneGames";

/** Names the host too: on a shared phone, that says whose game it is. */
function describe(game: PhoneGame) {
  const host = game.players.find((player) => player.isHost)?.name;
  const guests = game.players
    .filter((player) => !player.isHost)
    .map((player) => player.name);
  const others =
    guests.length > 2
      ? `${guests[0]} and ${guests.length - 1} others`
      : guests.join(" and ");
  return `${host}’s game with ${others}`;
}

function countRounds({ rounds }: PhoneGame) {
  if (rounds.length === 0) return "No rounds yet";
  return rounds.length === 1 ? "1 round" : `${rounds.length} rounds`;
}

/** Why a game wasn't saved. */
interface Problem {
  message: string;
  /** The account's answer won't change, so there is no point trying again. */
  final: boolean;
  /** The account already holds another version of this game. */
  hasSavedVersion?: boolean;
}

/**
 * For a signed-in player whose phone still holds games scored signed out.
 * The one "Save this game" was tapped on is saved without another question.
 * Any other is asked about, since someone else may have scored it here.
 */
export function PhoneGameClaim({
  saveToken,
  children,
}: {
  /** From the address, when the player is back from "Save this game". */
  saveToken?: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const { games } = usePhoneGames();
  const [savingId, setSavingId] = useState<string | null>(null);
  /** Shows only "Saving your game…", through to the game's own page. */
  const [leaving, setLeaving] = useState(!!saveToken);
  const [saved, setSaved] = useState<{ id: string; title: string }[]>([]);
  const [problems, setProblems] = useState<Record<string, Problem>>({});
  const [undeletedId, setUndeletedId] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [later, setLater] = useState(false);
  const running = useRef(false);
  const mounted = useRef(false);

  const report = (id: string, problem: Problem) =>
    setProblems((current) => ({ ...current, [id]: problem }));

  const save = useCallback(
    async (game: PhoneGame, wasAskedFor = false) => {
      if (running.current) return;
      running.current = true;
      setSavingId(game.id);
      setLeaving(wasAskedFor);
      setConfirmingId(null);
      setUndeletedId(null);
      try {
        const result = await savePhoneGameToAccount(game);
        if (!result.ok) {
          report(game.id, {
            message: result.message,
            final: true,
            hasSavedVersion: result.reason === "saved_differently",
          });
          setLeaving(false);
          return;
        }
        const saved = { id: result.gameId, title: describe(game) };
        const isLast = readPhoneGames().games.every(({ id }) => id === game.id);
        // Someone who has gone to another page meanwhile stays there.
        const opens = (wasAskedFor || isLast) && mounted.current;
        if (opens) setLeaving(true);
        let isCurrent = true;
        try {
          isCurrent = removePhoneGame(game.id, game);
        } catch {
          // It is in the account; saving the leftover again finds that copy.
        }
        if (!isCurrent) {
          report(game.id, {
            message:
              "This game changed on this phone while it was being saved. The saved one doesn’t have the change.",
            final: true,
            hasSavedVersion: true,
          });
          setLeaving(false);
        } else if (opens) router.replace(`/games/${saved.id}`);
        else
          setSaved((current) => [
            ...current.filter(({ id }) => id !== saved.id),
            saved,
          ]);
      } catch {
        report(game.id, {
          message: "Couldn’t save just now. This game is still on this phone.",
          final: false,
        });
        setLeaving(false);
      } finally {
        running.current = false;
        setSavingId(null);
      }
    },
    [router],
  );

  useEffect(() => {
    mounted.current = true;
    if (saveToken) {
      const askedFor = takePhoneGameSave(saveToken);
      queueMicrotask(() => {
        if (askedFor) void save(askedFor, true);
        // A second run of this effect finds the save under way.
        else if (!running.current) setLeaving(false);
      });
    }
    return () => {
      mounted.current = false;
    };
  }, [save, saveToken]);

  if (leaving) {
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
    // Analytics records no names from a game that is only on the phone.
    <div className="ph-no-capture view-enter mx-auto w-full max-w-md px-4 py-10">
      <h1 className="font-display text-[28px] font-bold leading-[1.1] tracking-[-0.02em] text-brandAccent">
        {games.length === 1
          ? "There’s a game on this phone"
          : "There are games on this phone"}
      </h1>
      <p className="mt-3 text-base leading-snug text-textBody">
        Save {games.length === 1 ? "it" : "the ones you hosted"} to your
        account? The host&rsquo;s scores become yours.
      </p>
      {saved.map((game) => (
        <p key={game.id} role="status" className="mt-3 text-sm text-textBody">
          Saved {game.title}.{" "}
          <Link
            href={`/games/${game.id}`}
            className="font-semibold text-brandAccent underline underline-offset-4"
          >
            Open it
          </Link>
        </p>
      ))}
      {/* Newest first: the one just played is the likeliest to be wanted. */}
      <ul className="mt-6 overflow-hidden rounded-2xl border-[1.5px] border-borderWarm bg-white">
        {[...games].reverse().map((game) => {
          const problem = problems[game.id];
          return (
            <li
              key={game.id}
              className="border-t border-borderSoft p-4 first:border-t-0"
            >
              <p
                id={`phone-game-${game.id}`}
                className="text-base font-bold leading-tight text-brandAccent [overflow-wrap:anywhere]"
              >
                {describe(game)}
              </p>
              <p className="mt-0.5 text-sm text-textMuted">
                {countRounds(game)}
              </p>
              {problem && (
                <p role="alert" className="mt-2 text-sm text-loss">
                  {problem.message}
                </p>
              )}
              {undeletedId === game.id && (
                <p role="alert" className="mt-2 text-sm text-loss">
                  This browser wouldn&rsquo;t delete the game.
                </p>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
                {!problem?.final && (
                  <button
                    type="button"
                    disabled={savingId !== null}
                    aria-describedby={`phone-game-${game.id}`}
                    onClick={() => save(game)}
                    className="ink-key flex min-h-11 flex-1 items-center justify-center rounded-xl px-4 text-[15px] font-bold"
                  >
                    {savingId === game.id
                      ? "Saving…"
                      : problem
                        ? "Try again"
                        : "Save to my account"}
                  </button>
                )}
                {problem?.hasSavedVersion && (
                  <Link
                    href={`/games/${game.id}`}
                    className="flex min-h-11 items-center text-sm font-semibold text-brandAccent underline underline-offset-4"
                  >
                    Open the saved one
                  </Link>
                )}
                <button
                  type="button"
                  disabled={savingId !== null}
                  aria-describedby={`phone-game-${game.id}`}
                  onClick={() => {
                    if (confirmingId !== game.id)
                      return setConfirmingId(game.id);
                    try {
                      removePhoneGame(game.id);
                      setUndeletedId(null);
                    } catch {
                      setUndeletedId(game.id);
                    }
                    setConfirmingId(null);
                  }}
                  className="min-h-11 text-sm font-semibold text-textMuted underline underline-offset-4"
                >
                  {confirmingId === game.id
                    ? "Tap again to delete for good"
                    : "Delete"}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        disabled={savingId !== null}
        onClick={() => setLater(true)}
        className="paper-key mt-4 flex min-h-14 w-full items-center justify-center rounded-[14px] px-4 text-[17px] font-bold"
      >
        Not now
      </button>
    </div>
  );
}
