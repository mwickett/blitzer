"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ScoreEntryView } from "./ScoreEntryView";
import { BetweenRoundsView } from "./BetweenRoundsView";
import { CelebrationOverlay } from "./CelebrationOverlay";
import { GameOverView } from "./GameOverView";
import { RoundEditor } from "./RoundEditor";
import { roundEditButtonId } from "./RoundHistoryTable";
import { findPlayerScore } from "./utils";
import {
  isBlankDraft,
  newRoundDraft,
  useScoringDraft,
  type SaveRound,
} from "./useScoringDraft";
import {
  type EntryMode,
  type PlayerWithScore,
  type RoundData,
  type RoundScoreData,
} from "./types";
import { calcGameStats, type RoundResult } from "@/lib/scoring/gameStats";
import { type PredictionProfilesByPlayer } from "@/lib/scoring/probability";
import { calculateRoundScore } from "@/lib/validation/gameRules";
import { cloneGame } from "@/server/mutations/games";
import { saveScoreEntryMode } from "@/server/mutations/preferences";

function describeEntry(score: {
  cards: number | null;
  blitz: number | null;
  typed: number | null;
}) {
  if (score.typed !== null) return `${score.typed} pts`;
  return `${score.cards ?? "—"} / ${score.blitz ?? "—"}`;
}

function savedEntry(score: RoundScoreData | undefined) {
  return {
    cards: score?.totalCardsPlayed ?? null,
    blitz: score?.blitzPileRemaining ?? null,
    typed: score?.typedScore ?? null,
  };
}

interface ClosedPad {
  roundNumber: number;
  roundsPlayed: number;
  isFinished: boolean;
}

function savedElsewhere(
  pad: { roundNumber: number; isFinished?: boolean },
  where: string,
) {
  return pad.isFinished
    ? `The game was finished ${where}.`
    : `Round ${pad.roundNumber} was saved ${where}.`;
}

function totalScore(player: PlayerWithScore, rounds: RoundData[]) {
  return rounds.reduce((total, round) => {
    const score = findPlayerScore(player, round.scores);
    return total + (score ? calculateRoundScore(score) : 0);
  }, 0);
}

/** A game kept on this phone, with nothing of it on the server. */
export interface PhoneGame {
  saveRound: SaveRound;
  /** Leaves the first round, before anything is scored, for the setup. */
  onChangePlayers: () => void;
  /** Shown under the scoreboard between rounds. */
  saveOffer: ReactNode;
  /** The finished game's pinned buttons, in place of rematch and share. */
  gameOverActions: ReactNode;
  /** Why leaving or replacing the game didn't work. */
  error?: string;
}

interface ScoringShellProps {
  gameId: string;
  currentRoundNumber: number;
  players: PlayerWithScore[];
  winThreshold: number;
  isFinished: boolean;
  winnerId?: string;
  endedAt?: string;
  rounds: RoundData[];
  predictionProfiles?: PredictionProfilesByPlayer;
  canEdit?: boolean;
  canRematch?: boolean;
  sharedScoring?: boolean;
  /** Between-rounds spoken recap; the page enables it for flagged players. */
  recapEnabled?: boolean;
  /** The signed-in player's saved entry preference ("Do math" is "total"). */
  entryMode?: EntryMode;
  /** The finished game's share button, which the result screen pins. */
  share?: ReactNode;
  /** Page sections a finished game leads with: records, badges, the story. */
  spotlight?: ReactNode;
  /** Page sections kept above the pinned action: tag, note, photos. */
  extras?: ReactNode;
  phoneGame?: PhoneGame;
}

export function ScoringShell(props: ScoringShellProps) {
  return <ScoringSession key={props.gameId} {...props} />;
}

function ScoringSession({
  gameId,
  currentRoundNumber,
  players,
  winThreshold,
  isFinished,
  winnerId,
  endedAt,
  rounds,
  predictionProfiles,
  canEdit = true,
  canRematch = true,
  sharedScoring = false,
  recapEnabled = false,
  entryMode = "cards",
  share,
  spotlight,
  extras,
  phoneGame,
}: ScoringShellProps) {
  const router = useRouter();
  const [preferredMode, setPreferredMode] = useState(entryMode);
  const [savedRound, setSavedRound] = useState<RoundData | null>(null);
  const initialDraft = () =>
    canEdit && !isFinished && rounds.length === 0
      ? newRoundDraft(players, currentRoundNumber, preferredMode)
      : null;
  // The save action sends the refreshed page back with its response.
  const session = useScoringDraft(
    gameId,
    initialDraft,
    setSavedRound,
    phoneGame?.saveRound,
  );
  const { isSaving, hasConflict } = session;
  // A new round's pad is out of date once its round is saved elsewhere, or a
  // correction ends the game. An untouched pad closes by itself; one that
  // somebody has started typing on stays, so nothing entered here is lost.
  const newRound =
    session.draft && !session.draft.round ? session.draft : null;
  const outdated =
    !!newRound &&
    !isSaving &&
    (isFinished || rounds.length >= newRound.roundNumber);
  const [closedPad, setClosedPad] = useState<ClosedPad | null>(null);
  if (newRound && outdated && !newRound.touched) {
    session.dismiss();
    setClosedPad({
      roundNumber: newRound.roundNumber,
      roundsPlayed: rounds.length,
      isFinished,
    });
  }
  const draft = useMemo(() => {
    if (!newRound) return session.draft;
    if (outdated && !newRound.touched) return null;
    // An earlier round can be corrected while this pad is open, so its totals
    // come from the rounds before it, not from when it was opened.
    const before = rounds.slice(0, newRound.roundNumber - 1);
    return {
      ...newRound,
      players: newRound.players.map((player) => ({
        ...player,
        score: totalScore(player, before),
      })),
    };
  }, [session.draft, newRound, outdated, rounds]);
  // Shown until the game moves on from what closed the pad.
  const closedNotice =
    closedPad &&
    !draft &&
    closedPad.roundsPlayed === rounds.length &&
    closedPad.isFinished === isFinished
      ? closedPad
      : null;
  const closedNoticeRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    // The focus was in the pad; without this it drops to the page body.
    if (closedPad) closedNoticeRef.current?.focus();
  }, [closedPad]);
  const returnFocusTo = useRef<string | null>(null);

  // The action returns real persisted scores. Wait for the page snapshot too,
  // so neither another edit nor the next round uses stale completion state.
  const awaitingRefresh =
    !!savedRound &&
    !rounds.some(
      (round) =>
        round.id === savedRound.id && round.revision >= savedRound.revision,
    );
  const effectiveRounds = useMemo(() => {
    if (!savedRound || !awaitingRefresh) return rounds;
    return rounds.some((round) => round.id === savedRound.id)
      ? rounds.map((round) => (round.id === savedRound.id ? savedRound : round))
      : [...rounds, savedRound];
  }, [rounds, savedRound, awaitingRefresh]);
  const effectivePlayers = useMemo(
    () =>
      !awaitingRefresh
        ? players
        : players.map((player) => ({
            ...player,
            score: totalScore(player, effectiveRounds),
          })),
    [players, effectiveRounds, awaitingRefresh],
  );

  // Normally the refreshed page arrives with the save itself. If it hasn't
  // shortly after, ask for it, as the save used to do every time.
  useEffect(() => {
    if (!awaitingRefresh) return;
    const timer = window.setTimeout(() => router.refresh(), 1_500);
    return () => window.clearTimeout(timer);
  }, [awaitingRefresh, router]);

  const shouldPoll =
    sharedScoring &&
    canEdit &&
    !isFinished &&
    (!draft || (!draft.round && !hasConflict && isBlankDraft(draft))) &&
    !isSaving &&
    !awaitingRefresh;
  useEffect(() => {
    if (!shouldPoll) return;
    const refreshVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = window.setInterval(refreshVisible, 5_000);
    document.addEventListener("visibilitychange", refreshVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshVisible);
    };
  }, [router, shouldPoll]);

  useEffect(() => {
    if (!draft && !isSaving && !awaitingRefresh && returnFocusTo.current) {
      document.getElementById(returnFocusTo.current)?.focus();
      returnFocusTo.current = null;
    }
  }, [draft, isSaving, awaitingRefresh]);

  const [seenCompletions, setSeenCompletions] = useState(
    () =>
      new Set<string>(
        isFinished &&
          endedAt &&
          Date.now() - new Date(endedAt).getTime() >= 30_000
          ? [endedAt]
          : [],
      ),
  );
  const completionKey = isFinished ? endedAt : undefined;
  const winner = winnerId
    ? effectivePlayers.find((player) => player.id === winnerId)
    : undefined;
  const showCelebration =
    !!completionKey &&
    !seenCompletions.has(completionKey) &&
    !draft &&
    !awaitingRefresh;
  const gameStats = useMemo(() => {
    const results: RoundResult[] = effectiveRounds.map((round) => {
      const deltas: Record<string, number> = {};
      const blitzCounts: Record<string, number> = {};
      for (const score of round.scores) {
        const id = score.userId ?? score.guestId ?? "";
        deltas[id] = calculateRoundScore(score);
        // Typed totals have no Blitz pile, so they never count as a blitz.
        blitzCounts[id] = score.blitzPileRemaining === 0 ? 1 : 0;
      }
      return { deltas, blitzCounts };
    });
    return calcGameStats(
      results,
      Object.fromEntries(players.map((player) => [player.id, player.name])),
    );
  }, [effectiveRounds, players]);

  const changeMode = (mode: EntryMode) => {
    session.setMode(mode);
    setPreferredMode(mode);
    // The preference belongs to an account, which a phone game doesn't have.
    if (phoneGame) return;
    // The preference is a convenience; the draft switches even if it fails.
    saveScoreEntryMode(mode === "total" ? "TOTAL" : "CARDS").catch(() => {});
  };

  const handleEdit = (index: number) => {
    if (!canEdit || isSaving || awaitingRefresh || !rounds[index]) return;
    returnFocusTo.current = roundEditButtonId(rounds[index].id);
    session.edit(players, rounds[index], index + 1);
  };
  const latestRound = draft?.round
    ? rounds.find((round) => round.id === draft.round!.id)
    : draft
      ? rounds[draft.roundNumber - 1]
      : undefined;
  const canReconcile =
    hasConflict &&
    latestRound &&
    (!draft?.round || latestRound.revision > draft.round.revision);
  const editEnabled = canEdit ? handleEdit : undefined;
  const showEntry = draft && !draft.round;

  if (!canEdit && !draft && !isFinished && rounds.length === 0) {
    return (
      <p className="px-4 py-16 text-center text-sm">
        This game hasn&rsquo;t started yet.
      </p>
    );
  }

  const elsewhere = phoneGame ? "in another tab" : "on another phone";
  const notice = (
    <>
      {awaitingRefresh && (
        <div role="status" className="mx-4 my-3 rounded-lg border p-3 text-sm">
          Scores saved. Waiting for the updated game…{" "}
          <button
            type="button"
            className="underline"
            onClick={() => router.refresh()}
          >
            Refresh scores
          </button>
        </div>
      )}
      {closedNotice && (
        <p
          ref={closedNoticeRef}
          role="status"
          tabIndex={-1}
          className="mx-4 my-3 rounded-lg border p-3 text-sm outline-hidden"
        >
          {savedElsewhere(closedNotice, elsewhere)}
        </p>
      )}
      {draft && (isFinished || (outdated && !hasConflict)) && (
        <p role="status" className="mx-1 my-3 text-sm">
          {isFinished
            ? "This game is complete."
            : savedElsewhere(draft, elsewhere)}{" "}
          {!isBlankDraft(draft) && "Your unsaved scores are still here. "}
          {!draft.round && (
            <button
              type="button"
              className="underline"
              onClick={session.cancel}
            >
              {isFinished ? "See the result" : "See the saved scores"}
            </button>
          )}
        </p>
      )}
      {session.error && (
        <p
          role="alert"
          className={`my-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 ${draft ? "" : "mx-4"}`}
        >
          {session.error}
        </p>
      )}

      {/* From "Change players", which only the first round offers. */}
      {draft && rounds.length === 0 && phoneGame?.error && (
        <p
          role="alert"
          className="my-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {phoneGame.error}
        </p>
      )}

      {/* A phone game has nothing to refresh, only a newer round to compare. */}
      {hasConflict && draft && (!phoneGame || canReconcile) && (
        <section
          className="my-3 space-y-3 rounded-lg border bg-white p-3"
          aria-label="Review score conflict"
        >
          <p className="text-sm">
            {phoneGame
              ? "Your draft is still here."
              : "Your draft is still here. Refresh to compare it with the saved round."}
          </p>
          {!phoneGame && (
            <button
              type="button"
              onClick={() => router.refresh()}
              className="underline"
            >
              Refresh current scores
            </button>
          )}
          {canReconcile && (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <caption className="text-left font-semibold">
                    {draft.mode === "total"
                      ? `Round ${draft.roundNumber}: round totals`
                      : `Round ${draft.roundNumber}: cards played / blitz left`}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Player</th>
                      <th scope="col">Your draft</th>
                      <th scope="col">Saved scores</th>
                    </tr>
                  </thead>
                  <tbody>
                    {draft.players.map((player) => {
                      const saved = findPlayerScore(player, latestRound.scores);
                      const entry = draft.entries[player.id];
                      return (
                        <tr key={player.id}>
                          <th
                            scope="row"
                            className="wrap-break-word p-2 text-left"
                          >
                            {player.name}
                          </th>
                          <td className="p-2 text-center">
                            {describeEntry(
                              draft.mode === "total"
                                ? {
                                    cards: null,
                                    blitz: null,
                                    typed: entry.total ?? null,
                                  }
                                : {
                                    cards: entry.cardsPlayed,
                                    blitz: entry.blitzRemaining,
                                    typed: null,
                                  },
                            )}
                          </td>
                          <td className="p-2 text-center">
                            {describeEntry(savedEntry(saved))}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <button
                type="button"
                className="mr-3 underline"
                onClick={() => session.reconcile(latestRound)}
              >
                Edit saved round using my draft
              </button>
              <button
                type="button"
                className="underline"
                onClick={session.cancel}
              >
                Use saved round
              </button>
            </>
          )}
        </section>
      )}
    </>
  );

  return (
    <>
      {showCelebration && winner && completionKey && (
        <CelebrationOverlay
          key={completionKey}
          winnerName={winner.name}
          winnerScore={winner.score}
          winnerColor={winner.color}
          onComplete={() =>
            setSeenCompletions((seen) => new Set([...seen, completionKey]))
          }
        />
      )}

      {/* An open round covers the page, so its messages ride inside it. */}
      {!draft && notice}

      {draft?.round && (
        <RoundEditor
          key={draft.round.id}
          draft={draft}
          isSaving={isSaving}
          blocked={hasConflict || !canEdit}
          onUpdate={session.update}
          onModeChange={changeMode}
          onSave={session.submit}
          onCancel={session.cancel}
          notice={notice}
        />
      )}
      {showEntry && (
        <ScoreEntryView
          draft={draft}
          winThreshold={winThreshold}
          isSaving={isSaving}
          blocked={hasConflict || !canEdit}
          onUpdate={session.update}
          onTouch={session.touch}
          onModeChange={changeMode}
          onSubmit={session.submit}
          onCancel={
            rounds.length || isFinished
              ? session.cancel
              : phoneGame?.onChangePlayers
          }
          cancelLabel={
            phoneGame && !rounds.length ? "Change players" : undefined
          }
          notice={notice}
        />
      )}

      {/* A saved round opens over the page; the page behind it sits out. */}
      {!showEntry && (
        <div inert={draft?.round ? true : undefined}>
          {isFinished && winner ? (
            <fieldset
              className="min-w-0"
              disabled={isSaving || awaitingRefresh}
            >
              <GameOverView
                gameId={gameId}
                winner={winner}
                players={effectivePlayers}
                stats={gameStats}
                rounds={effectiveRounds}
                winThreshold={winThreshold}
                onEditRound={editEnabled}
                canEdit={canEdit && !draft}
                canRematch={canRematch}
                share={share}
                spotlight={spotlight}
                extras={extras}
                phoneActions={phoneGame?.gameOverActions}
                phoneError={phoneGame?.error}
                onRematch={async () => {
                  const id = await cloneGame(gameId);
                  router.push(`/games/${id}`);
                }}
                onBackToGames={() => router.push("/games")}
              />
            </fieldset>
          ) : (
            <BetweenRoundsView
              extras={extras}
              saveOffer={phoneGame?.saveOffer}
              recapGameId={recapEnabled ? gameId : undefined}
              players={effectivePlayers}
              rounds={effectiveRounds}
              winThreshold={winThreshold}
              nextRoundNumber={
                awaitingRefresh
                  ? effectiveRounds.length + 1
                  : currentRoundNumber
              }
              canEdit={canEdit}
              onEditRound={editEnabled}
              showNextRound={!draft}
              disabled={isSaving || awaitingRefresh}
              onEnterScores={() => {
                if (!awaitingRefresh && !isSaving)
                  session.open(
                    newRoundDraft(players, currentRoundNumber, preferredMode),
                  );
              }}
              predictionProfiles={predictionProfiles}
            />
          )}
        </div>
      )}
    </>
  );
}
