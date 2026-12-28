"use client";

import { useState } from "react";
import { SignUpButton } from "@clerk/nextjs";
import { usePostHog } from "posthog-js/react";
import { ScoringShell } from "@/components/scoring/ScoringShell";
import type { SaveRound } from "@/components/scoring/useScoringDraft";
import {
  phoneGameView,
  removePhoneGame,
  savePhoneRound,
  setAsidePhoneGame,
  startPhoneGame,
  type PhoneGame,
} from "@/lib/phoneGames";
import { PhoneGameSetup, type PhoneTable } from "./PhoneGameSetup";
import { usePhoneGames } from "./usePhoneGames";

/** Where signing up from a phone game comes back to; the page saves it. */
const SAVE_URL = "/games/new?save=1";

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
        game={active}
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
            game={games[games.length - 1]}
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
  game,
  className,
  children,
}: {
  placement: "between_rounds" | "game_over" | "setup";
  game: PhoneGame;
  className: string;
  children: React.ReactNode;
}) {
  const track = useTrack();
  return (
    <SignUpButton forceRedirectUrl={SAVE_URL} signInForceRedirectUrl={SAVE_URL}>
      <button
        type="button"
        className={className}
        onClick={() =>
          track("signed_out_save_tapped", {
            placement,
            round_count: game.rounds.length,
          })
        }
      >
        {children}
      </button>
    </SignUpButton>
  );
}

function PhoneGamePlay({
  game,
  onLeave,
  onPlayAgain,
}: {
  game: PhoneGame;
  /** Back to the setup with this table filled in, once `leave` has run. */
  onLeave: (leave: () => void) => void;
  onPlayAgain: () => void;
}) {
  const track = useTrack();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { players, winnerId } = phoneGameView(game);

  const saveRound: SaveRound = async (gameId, submission) => {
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
      {confirmDelete ? (
        <p>
          Delete this game for good?{" "}
          <button
            type="button"
            onClick={() => onLeave(() => removePhoneGame(game.id))}
            className="min-h-11 px-2 font-semibold text-loss underline underline-offset-4"
          >
            Delete
          </button>
          <button
            type="button"
            onClick={() => setConfirmDelete(false)}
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
              onClick={() => onLeave(setAsidePhoneGame)}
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
    <section className="mx-auto w-full max-w-3xl pt-4 pb-6">
      <ScoringShell
        gameId={game.id}
        currentRoundNumber={game.rounds.length + 1}
        players={players}
        winThreshold={game.winThreshold}
        isFinished={!!winnerId}
        winnerId={winnerId}
        endedAt={game.endedAt}
        rounds={game.rounds}
        extras={extras}
        spotlight={
          <SaveCard title="Keep this one">
            Make a free account and this game counts in your stats. For now it&rsquo;s only on this phone.
          </SaveCard>
        }
        phoneGame={{
          saveRound,
          onChangePlayers: () => onLeave(() => removePhoneGame(game.id)),
          saveOffer: (
            <SaveCard title="This game is only on this phone">
              Make a free account to keep it. You&rsquo;ll carry on from round{" "}
              {game.rounds.length + 1}.
              <SaveButton
                placement="between_rounds"
                game={game}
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
                game={game}
                className="ink-key flex min-h-14 min-w-0 flex-1 items-center justify-center rounded-[14px] px-4 text-[17px] font-bold"
              >
                Save this game
              </SaveButton>
              <button
                type="button"
                onClick={onPlayAgain}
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
