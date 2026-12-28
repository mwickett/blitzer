"use client";

import { type ReactNode } from "react";
import { ScorePad } from "./ScorePad";
import { type EntryMode, type PlayerEntry } from "./types";
import { type ScoringDraft } from "./useScoringDraft";

interface ScoreEntryViewProps {
  draft: ScoringDraft;
  winThreshold: number;
  isSaving: boolean;
  blocked: boolean;
  onUpdate: (
    playerId: string,
    field: keyof PlayerEntry,
    value: number | null,
  ) => void;
  onTouch: () => void;
  onModeChange: (mode: EntryMode) => void;
  onSubmit: () => void;
  onCancel?: () => void;
  cancelLabel?: string;
  notice?: ReactNode;
}

/** A new round on the score pad, with each player's running total. */
export function ScoreEntryView({
  draft,
  winThreshold,
  isSaving,
  blocked,
  onUpdate,
  onTouch,
  onModeChange,
  onSubmit,
  onCancel,
  cancelLabel,
  notice,
}: ScoreEntryViewProps) {
  return (
    <ScorePad
      draft={draft}
      title={`Round ${draft.roundNumber}`}
      subtitle={`First to ${winThreshold} wins`}
      winThreshold={winThreshold}
      saveLabel="Save round"
      savingLabel="Saving round…"
      isSaving={isSaving}
      blocked={blocked}
      onUpdate={onUpdate}
      onTouch={onTouch}
      onModeChange={onModeChange}
      onSubmit={onSubmit}
      onCancel={onCancel}
      cancelLabel={cancelLabel}
      notice={notice}
    />
  );
}
