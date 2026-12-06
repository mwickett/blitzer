"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { NotebookPen } from "lucide-react";
import { saveGameNote } from "@/server/mutations/games";
import { GAME_NOTE_MAX_LENGTH } from "@/lib/validation/limits";

/** A short free-text note about the game, editable by its players. */
export default function GameNote({
  gameId,
  note,
  canEdit,
}: {
  gameId: string;
  note: string | null;
  canEdit: boolean;
}) {
  const router = useRouter();
  // Shows a just-saved note until the refreshed page catches up; any newer
  // note from the server (another player's edit) wins.
  const [pending, setPending] = useState<{
    value: string | null;
    base: string | null;
  } | null>(null);
  const saved = pending && pending.base === note ? pending.value : note;
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!saved && !canEdit) return null;

  const save = async () => {
    if (draft === null || saving) return;
    setSaving(true);
    setError(null);
    try {
      const result = await saveGameNote(gameId, draft);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setPending({ value: result.note, base: note });
      setDraft(null);
      router.refresh();
    } catch {
      setError("The note could not be saved. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-labelledby="game-note-heading" className="px-4 pt-1.5 pb-3">
      <div className="flex min-h-11 items-center justify-between gap-2">
        <h2
          id="game-note-heading"
          className="eyebrow flex items-center gap-2"
        >
          <NotebookPen aria-hidden="true" className="h-4 w-4" />
          Game note
        </h2>
        {canEdit && draft === null ? (
          <button
            type="button"
            onClick={() => setDraft(saved ?? "")}
            className="press min-h-11 rounded-lg px-2 text-sm font-semibold text-brandAccent underline decoration-borderWarm decoration-2 underline-offset-4"
          >
            {saved ? "Edit note" : "Add a note"}
          </button>
        ) : null}
      </div>
      {draft !== null ? (
        <form
          className="space-y-2 pb-1"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <label htmlFor="game-note" className="sr-only">
            Game note
          </label>
          <textarea
            id="game-note"
            value={draft}
            maxLength={GAME_NOTE_MAX_LENGTH}
            rows={3}
            autoFocus
            disabled={saving}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Grandma blitzed three rounds in a row…"
            className="w-full rounded-xl border-[1.5px] border-borderWarm bg-white p-3 text-base text-brandAccent placeholder:text-[#b39c7d] focus-visible:border-brandAccent focus-visible:outline-hidden sm:text-sm"
          />
          <div className="flex items-center justify-between gap-2 text-xs text-textMuted">
            <span aria-live="polite">
              {draft.length}/{GAME_NOTE_MAX_LENGTH}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setDraft(null);
                  setError(null);
                }}
                className="press min-h-11 rounded-xl px-3 text-sm font-semibold text-textBody"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="ink-key min-h-11 rounded-xl px-4 text-sm font-bold"
              >
                {saving ? "Saving…" : "Save note"}
              </button>
            </div>
          </div>
          {error ? (
            <p role="alert" className="text-sm font-semibold text-loss">
              {error}
            </p>
          ) : null}
        </form>
      ) : saved ? (
        <p className="whitespace-pre-line pb-1 text-[15px] leading-relaxed text-brandAccent">
          {saved}
        </p>
      ) : (
        <p className="pb-1 text-sm text-textMuted">
          Jot down anything worth remembering about this game.
        </p>
      )}
    </section>
  );
}
