"use client";

import { useEffect, useRef, useState } from "react";
import { usePostHog } from "posthog-js/react";
import {
  createRoundForGame,
  updateRoundScores,
} from "@/server/mutations/rounds";
import type { SubmittedScore } from "@/lib/validation/submissions";
import { calculateRoundScore } from "@/lib/validation/gameRules";
import { findPlayerScore } from "./utils";
import {
  getEntryStatus,
  type EntryMode,
  type PlayerEntry,
  type PlayerWithScore,
  type RoundData,
} from "./types";

export interface ScoringDraft {
  roundNumber: number;
  players: PlayerWithScore[];
  entries: Record<string, PlayerEntry>;
  mode: EntryMode;
  /** Someone has pressed a key on this pad, even if its boxes are empty now. */
  touched?: boolean;
  /** Absent for a new round; edits retain the snapshot they were opened from. */
  round?: RoundData;
}

export interface RoundSubmission {
  roundNumber: number;
  /** The saved round being corrected; absent for a new one. */
  round?: RoundData;
  scores: SubmittedScore[];
}

/** Stores a round and answers with it as stored, or says why it can't. */
export type SaveRound = (
  gameId: string,
  submission: RoundSubmission,
) => Promise<
  | { ok: true; round: RoundData }
  | { ok: false; reason: string; message: string }
>;

const saveRoundToServer: SaveRound = (gameId, { round, roundNumber, scores }) =>
  round
    ? updateRoundScores(gameId, round.id, scores, round.revision)
    : createRoundForGame(gameId, roundNumber, scores);

export function newRoundDraft(
  players: PlayerWithScore[],
  roundNumber: number,
  mode: EntryMode = "cards",
): ScoringDraft {
  return {
    players,
    roundNumber,
    mode,
    entries: Object.fromEntries(
      players.map((player) => [
        player.id,
        { blitzRemaining: null, cardsPlayed: null, total: null },
      ]),
    ),
  };
}

/** Whether every box on screen is empty. */
export function isBlankDraft(draft: ScoringDraft) {
  return Object.values(draft.entries).every(
    (entry) => getEntryStatus(entry, draft.mode) === "empty",
  );
}

/** Refusals with no newer round to compare the draft against. */
const PLAIN_REFUSALS = new Set([
  "invalid_input",
  "game_missing",
  "too_many_rounds",
]);

// The submission schema (and zod) loads after the page is usable; it is
// fetched as soon as a scoring screen mounts, well before the first save.
const loadSubmissionSchema = () =>
  import("@/lib/validation/submissions").then(
    (module) => module.submittedScoresSchema,
  );

export function useScoringDraft(
  gameId: string,
  initialDraft: () => ScoringDraft | null,
  onSaved: (round: RoundData) => void,
  saveRound: SaveRound = saveRoundToServer,
) {
  const [draft, setDraft] = useState(initialDraft);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasConflict, setHasConflict] = useState(false);
  const saving = useRef(false);
  // Measures entry effort, not round length: starts at the first value typed.
  const firstEntryAt = useRef<number | null>(null);
  const posthog = usePostHog();
  useEffect(() => {
    loadSubmissionSchema().catch(() => {
      // Retried on submit, where a failure is shown.
    });
  }, []);

  const track = (event: string, properties: Record<string, unknown>) => {
    try {
      posthog.capture(event, properties);
    } catch {
      // Optional telemetry must never change scoring behavior.
    }
  };

  const open = (next: ScoringDraft) => {
    if (saving.current) return;
    // A second tap on an open round must not adopt a refreshed revision while
    // keeping the old values. Reconciliation is an explicit separate action.
    if (draft?.round && draft.round.id === next.round?.id) return;
    setDraft(next);
    setError(null);
    setHasConflict(false);
    firstEntryAt.current = null;
  };
  // A saved round reopens the way it was entered; switching modes keeps the
  // total filled in, but a typed round has no breakdown to show.
  const edit = (
    players: PlayerWithScore[],
    round: RoundData,
    roundNumber: number,
  ) =>
    open({
      players,
      round,
      roundNumber,
      mode: round.scores.some((score) => score.typedScore != null)
        ? "total"
        : "cards",
      entries: Object.fromEntries(
        players.map((player) => {
          const score = findPlayerScore(player, round.scores);
          return [
            player.id,
            {
              blitzRemaining: score?.blitzPileRemaining ?? null,
              cardsPlayed: score?.totalCardsPlayed ?? null,
              total: score ? calculateRoundScore(score) : null,
            },
          ];
        }),
      ),
    });
  const update = (
    playerId: string,
    field: keyof PlayerEntry,
    value: number | null,
  ) => {
    if (saving.current) return;
    firstEntryAt.current ??= Date.now();
    setDraft(
      (current) =>
        current && {
          ...current,
          touched: true,
          entries: {
            ...current.entries,
            [playerId]: { ...current.entries[playerId], [field]: value },
          },
        },
    );
    if (!hasConflict) setError(null);
  };
  const touch = () =>
    setDraft((current) =>
      !current || current.touched ? current : { ...current, touched: true },
    );
  const setMode = (mode: EntryMode) => {
    if (saving.current) return;
    setDraft((current) => current && { ...current, mode });
    if (!hasConflict) setError(null);
  };
  const cancel = () => {
    if (saving.current) return;
    if (draft?.round) {
      track("scoring_round_edit_cancelled", {
        game_id: gameId,
        round_number: draft.roundNumber,
        had_conflict: hasConflict,
      });
    }
    firstEntryAt.current = null;
    setDraft(null);
    setError(null);
    setHasConflict(false);
  };
  /** Closes an untouched pad whose round is over; safe while rendering. */
  const dismiss = () => setDraft(null);
  const reconcile = (round: RoundData) => {
    if (saving.current || !draft) return;
    setDraft({ ...draft, round });
    setError(null);
    setHasConflict(false);
  };
  const submit = async () => {
    if (!draft || saving.current || hasConflict) return;
    const scores = draft.players.map((player) => {
      const entry = draft.entries[player.id];
      return {
        ...(player.isGuest
          ? { guestId: player.guestId }
          : { userId: player.userId }),
        ...(draft.mode === "total"
          ? { typedScore: entry.total }
          : {
              blitzPileRemaining: entry.blitzRemaining,
              totalCardsPlayed: entry.cardsPlayed,
            }),
      };
    });
    saving.current = true;
    setIsSaving(true);
    setError(null);
    try {
      const schema = await loadSubmissionSchema().catch(() => {
        throw new Error("Unable to save scores. Please try again.");
      });
      const parsed = schema.safeParse(scores);
      if (!parsed.success) {
        setError(parsed.error.issues[0].message);
        return;
      }
      const result = await saveRound(gameId, {
        roundNumber: draft.roundNumber,
        round: draft.round,
        scores: parsed.data,
      });
      if (!result.ok) {
        setError(result.message);
        const isConflict = !PLAIN_REFUSALS.has(result.reason);
        setHasConflict(isConflict);
        if (isConflict) {
          track("scoring_round_conflict", {
            game_id: gameId,
            round_number: draft.roundNumber,
            is_edit: Boolean(draft.round),
            reason: result.reason,
          });
        }
        return;
      }
      const entryDurationMs =
        firstEntryAt.current === null
          ? null
          : Date.now() - firstEntryAt.current;
      firstEntryAt.current = null;
      setDraft(null);
      onSaved(result.round);
      track(draft.round ? "scoring_round_edited" : "scoring_round_submitted", {
        game_id: gameId,
        round_number: draft.roundNumber,
        player_count: draft.players.length,
        entry_duration_ms: entryDurationMs,
        entry_mode: draft.mode,
      });
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to save scores. Please try again.",
      );
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
  };

  return {
    draft,
    isSaving,
    error,
    hasConflict,
    open,
    edit,
    update,
    touch,
    setMode,
    cancel,
    dismiss,
    reconcile,
    submit,
  };
}
