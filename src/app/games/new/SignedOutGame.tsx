"use client";

import { useState } from "react";
import { SignUpButton } from "@clerk/nextjs";
import { usePostHog } from "posthog-js/react";
import { ScoringShell } from "@/components/scoring/ScoringShell";
import type { EntryMode } from "@/components/scoring/types";
import type { SaveRound } from "@/components/scoring/useScoringDraft";
import {
  phoneGameView,
  removePhoneGame,
  requestPhoneGameSave,
  savePhoneRound,
  setAsidePhoneGame,
  startPhoneGame,
  type PhoneGame,
} from "@/lib/phoneGames";
import { PhoneGameSetup, type PhoneTable } from "./PhoneGameSetup";
import { usePhoneGames } from "./usePhoneGames";

function useTrack() {
  const posthog = usePostHog();
  return (event: string, properties: Record<string, unknown>) => {
    try {
      posthog?.capture(event, properties);
    } catch {
      // Optional analytics must not get in the way of a game.
    }
  };
}

/** A whole game without an account: names, scoring, then the offer to save. */
export function SignedOutGame() {
  const track = useTrack();
  const { games, activeId } = usePhoneGames();
  const [table, setTable] = useState<PhoneTable | undefined>();
  const active = games.find((game) => game.id === activeId);

  // A table keeps entering rounds the way it entered the last one.
  const lastRound = (active?.rounds.length ? [active] : games)
    .flatMap((game) => game.rounds)
    .at(-1);
  const entryMode = lastRound?.scores.some((score) => score.typedScore != null)
    ? "total"
    : "cards";

  const start = (next: PhoneTable) => {
    startPhoneGame(next);
    track("signed_out_game_started", {
      player_count: next.names.length,
      win_threshold: next.winThreshold,
    });
  };

  if (active) {
    return (
      <PhoneGamePlay
        key={active.id}
        game={active}
        entryMode={entryMode}
        onLeave={(leave) => {
          setTable(tableOf(active));
          leave();
        }}
        onPlayAgain={() => start(tableOf(active))}
      />
    );
  }
  return (
    <PhoneGameSetup initial={table} onStart={start}>
      {games.length > 0 && (
        <p className="mt-6 px-4 text-center text-sm text-textMuted">
          {games.length === 1
            ? "Your last game is still on this phone. "
            : `Your last ${games.length} games are still on this phone. `}
          <SaveButton
            placement="setup"
            games={games}
            className="font-semibold text-brandAccent underline underline-offset-4"
          >
            {games.length === 1 ? "Save it" : "Save them"}
          </SaveButton>
        </p>
      )}
    </PhoneGameSetup>
  );
}

function tableOf(game: PhoneGame): PhoneTable {
  return {
    names: game.players.map((player) => player.name),
    winThreshold: game.winThreshold,
  };
}

function SaveButton({
  placement,
  games,
  className,
  children,
}: {
  placement: "between_rounds" | "game_over" | "setup";
  /** One game is saved on return; with several, the player picks there. */
  games: PhoneGame[];
  className: string;
  children: React.ReactNode;
}) {
  const track = useTrack();
  const [token] = useState(() => crypto.randomUUID());
  // Where PhoneGameClaim takes over, once there is an account.
  const returnTo =
    games.length === 1 ? `/games/new?save=${token}` : "/games/new";
  return (
    <SignUpButton forceRedirectUrl={returnTo} signInForceRedirectUrl={returnTo}>
      <button
        type="button"
        className={className}
        onClick={() => {
          if (games.length === 1) requestPhoneGameSave(games[0].id, token);
          track("signed_out_save_tapped", {
            placement,
            round_count: games[games.length - 1].rounds.length,
          });
        }}
      >
        {children}
      </button>
    </SignUpButton>
  );
}

function PhoneGamePlay({
  game,
  entryMode,
  onLeave,
  onPlayAgain,
}: {
  game: PhoneGame;
  entryMode: EntryMode;
  /** Back to the setup with this table filled in, once `leave` has run. */
  onLeave: (leave: () => void) => void;
  onPlayAgain: () => void;
}) {
  const track = useTrack();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");
  /** `refusal` replaces what storage says about not keeping a game. */
  const attempt = (action: () => void, refusal?: string) => {
    setError("");
    try {
      action();
    } catch (cause) {
      setError(
        refusal ??
          (cause instanceof Error ? cause.message : "That didn't work."),
      );
    }
  };
  const { players, winnerId } = phoneGameView(game);

  const saveRound: SaveRound = async (gameId, submission) => {
    setError("");
    const result = await savePhoneRound(gameId, submission);
    if (result.ok && !submission.round) {
      track("signed_out_round_recorded", {
        round_number: submission.roundNumber,
        player_count: game.players.length,
        entry_mode: submission.scores.some((score) => score.typedScore != null)
          ? "total"
          : "cards",
      });
    }
    if (result.ok && !winnerId) {
      const finished = phoneGameView({
        ...game,
        rounds: submission.round
          ? game.rounds.map((round) =>
              round.id === result.round.id
                ? { ...round, ...result.round }
                : round,
            )
          : [...game.rounds, { ...result.round, savedAt: "" }],
      }).winnerId;
      if (finished) {
        track("signed_out_game_finished", {
          round_count: submission.round
            ? game.rounds.length
            : submission.roundNumber,
          player_count: game.players.length,
        });
      }
    }
    return result;
  };

  const extras = (
    <div className="px-4 pt-6 text-center text-sm text-textMuted">
      {/* A finished game shows it above its pinned buttons instead. */}
      {error && !winnerId && (
        <p role="alert" className="mb-2 text-loss">
          {error}
        </p>
      )}
      {confirmDelete ? (
        <p>
          Delete this game for good?{" "}
          <button
            type="button"
            onClick={() =>
              attempt(
                () => onLeave(() => removePhoneGame(game.id)),
                "This browser wouldn't delete the game.",
              )
            }
            className="min-h-11 px-2 font-semibold text-loss underline underline-offset-4"
          >
            Delete
          </button>
          <button
            type="button"
            onClick={() => {
              setConfirmDelete(false);
              setError("");
            }}
            className="min-h-11 px-2 font-semibold text-brandAccent underline underline-offset-4"
          >
            Keep it
          </button>
        </p>
      ) : (
        <>
          {winnerId && (
            <button
              type="button"
              onClick={() =>
                attempt(
                  () => onLeave(setAsidePhoneGame),
                  "This browser wouldn't start another game.",
                )
              }
              className="min-h-11 px-3 font-semibold underline underline-offset-4"
            >
              New game, different players
            </button>
          )}
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="min-h-11 px-3 font-semibold underline underline-offset-4"
          >
            Delete this game
          </button>
        </>
      )}
    </div>
  );

  return (
    // Names and scores are on every part of this, labels included, so analytics
    // records none of it: the game is only on the phone until it is saved.
    <section className="ph-no-capture mx-auto w-full max-w-3xl pt-4 pb-6">
      <ScoringShell
        gameId={game.id}
        currentRoundNumber={game.rounds.length + 1}
        players={players}
        winThreshold={game.winThreshold}
        isFinished={!!winnerId}
        winnerId={winnerId}
        endedAt={game.endedAt}
        rounds={game.rounds}
        entryMode={entryMode}
        extras={extras}
        spotlight={
          <SaveCard title="Keep this one">
            Make a free account and this game counts in your stats. For now it&rsquo;s only on this phone.
          </SaveCard>
        }
        phoneGame={{
          saveRound,
          error,
          onChangePlayers: () =>
            attempt(
              () => onLeave(() => removePhoneGame(game.id)),
              "This browser wouldn't change the players.",
            ),
          saveOffer: (
            <SaveCard title="This game is only on this phone">
              Make a free account to keep it. You&rsquo;ll carry on from round{" "}
              {game.rounds.length + 1}.
              <SaveButton
                placement="between_rounds"
                games={[game]}
                className="paper-key mt-3 flex min-h-11 w-full items-center justify-center rounded-xl px-4 text-[15px] font-bold"
              >
                Save this game
              </SaveButton>
            </SaveCard>
          ),
          gameOverActions: (
            <>
              <SaveButton
                placement="game_over"
                games={[game]}
                className="ink-key flex min-h-14 min-w-0 flex-1 items-center justify-center rounded-[14px] px-4 text-[17px] font-bold"
              >
                Save this game
              </SaveButton>
              <button
                type="button"
                onClick={() => attempt(onPlayAgain)}
                className="paper-key flex min-h-14 shrink-0 items-center justify-center rounded-[14px] px-4 text-[15px] font-bold"
              >
                Play again
              </button>
            </>
          ),
        }}
      />
    </section>
  );
}

function SaveCard({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mx-4 mt-4 rounded-2xl border-[1.5px] border-borderWarm bg-white p-4 text-sm leading-snug text-textBody">
      <h3 className="mb-1 text-base font-bold text-brandAccent">{title}</h3>
      {children}
    </section>
  );
}
