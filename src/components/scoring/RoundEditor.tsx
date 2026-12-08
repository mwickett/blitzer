"use client";

import { type ReactNode } from "react";
import { calculateRoundScore } from "@/lib/validation/gameRules";
import { ScorePad } from "./ScorePad";
import { findPlayerScore } from "./utils";
import { type EntryMode, type PlayerEntry } from "./types";
import { type ScoringDraft } from "./useScoringDraft";

interface RoundEditorProps {
  draft: ScoringDraft;
  isSaving: boolean;
  blocked: boolean;
  onUpdate: (
    playerId: string,
    field: keyof PlayerEntry,
    value: number | null,
  ) => void;
  onModeChange: (mode: EntryMode) => void;
  onSave: () => void;
  onCancel: () => void;
  notice?: ReactNode;
}

/** True while the draft still says what the saved round says. */
export function matchesSavedRound(draft: ScoringDraft): boolean {
  const round = draft.round;
  if (!round) return false;
  const savedMode = round.scores.some((score) => score.typedScore != null)
    ? "total"
    : "cards";
  if (draft.mode !== savedMode) return false;
  return draft.players.every((player) => {
    const saved = findPlayerScore(player, round.scores);
    const entry = draft.entries[player.id];
    if (!saved || !entry) return false;
    return draft.mode === "total"
      ? entry.total === calculateRoundScore(saved)
      : entry.blitzRemaining === saved.blitzPileRemaining &&
          entry.cardsPlayed === saved.totalCardsPlayed;
  });
}

/** A saved round reopened on the score pad. Tap a box, type over it, save. */
export function RoundEditor({
  draft,
  isSaving,
  blocked,
  onUpdate,
  onModeChange,
  onSave,
  onCancel,
  notice,
}: RoundEditorProps) {
  return (
    <ScorePad
      draft={draft}
      kicker="Editing"
      title={`Round ${draft.roundNumber}`}
      subtitle="Later totals update"
      saveLabel="Save changes"
      savingLabel="Saving changes…"
      isSaving={isSaving}
      blocked={blocked}
      unchanged={matchesSavedRound(draft)}
      onUpdate={onUpdate}
      onModeChange={onModeChange}
      onSubmit={onSave}
      onCancel={onCancel}
      cancelLabel="Cancel"
      notice={notice}
    />
  );
}
