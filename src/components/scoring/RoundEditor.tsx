"use client";

import { type ReactNode } from "react";
import { ScorePad } from "./ScorePad";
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
      title={`Edit round ${draft.roundNumber}`}
      subtitle={`Totals from round ${draft.roundNumber} on are worked out again`}
      saveLabel="Save changes"
      savingLabel="Saving changes…"
      isSaving={isSaving}
      blocked={blocked}
      onUpdate={onUpdate}
      onModeChange={onModeChange}
      onSubmit={onSave}
      onCancel={onCancel}
      cancelLabel="Cancel"
      notice={notice}
    />
  );
}
