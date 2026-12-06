"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Tag } from "lucide-react";
import { saveGameTag } from "@/server/mutations/games";
import { GAME_TAG_MAX_LENGTH } from "@/lib/validation/limits";

/** An optional short label for the game, such as "stoned" or "cottage". */
export default function GameTag({
  gameId,
  tag,
  canEdit,
  suggestions,
}: {
  gameId: string;
  tag: string | null;
  canEdit: boolean;
  suggestions: string[];
}) {
  const router = useRouter();
  const listId = useId();
  // Shows a just-saved tag until the refreshed page catches up; a newer tag
  // from the server (another player's edit) wins.
  const [pending, setPending] = useState<{
    value: string | null;
    base: string | null;
  } | null>(null);
  const saved = pending && pending.base === tag ? pending.value : tag;
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!saved && !canEdit) return null;

  const save = async (value: string) => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const result = await saveGameTag(gameId, value);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setPending({ value: result.tag, base: tag });
      setDraft(null);
      router.refresh();
    } catch {
      setError("The tag could not be saved. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  if (draft !== null) {
    return (
      <form
        className="px-4 py-3 text-sm"
        onSubmit={(event) => {
          event.preventDefault();
          void save(draft);
        }}
      >
        <label
          htmlFor={`${listId}-tag`}
          className="eyebrow flex min-h-8 items-center gap-2"
        >
          <Tag aria-hidden="true" className="h-4 w-4" />
          Tag
        </label>
        <div className="flex gap-2">
          <input
            id={`${listId}-tag`}
            value={draft}
            list={listId}
            maxLength={GAME_TAG_MAX_LENGTH}
            autoFocus
            disabled={saving}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="stoned, sober, cottage…"
            autoCapitalize="none"
            autoComplete="off"
            enterKeyHint="done"
            className="h-11 min-w-0 flex-1 rounded-xl border-[1.5px] border-borderWarm bg-white px-3 text-base text-brandAccent placeholder:text-[#b39c7d] focus-visible:border-brandAccent focus-visible:outline-hidden"
          />
          <button
            type="submit"
            disabled={saving}
            className="ink-key min-h-11 shrink-0 rounded-xl px-4 font-bold"
          >
            {saving ? "Saving…" : "Save tag"}
          </button>
        </div>
        <datalist id={listId}>
          {suggestions.map((suggestion) => (
            <option key={suggestion} value={suggestion} />
          ))}
        </datalist>
        <div className="mt-1 flex justify-end gap-1">
          {saved ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => void save("")}
              className="press min-h-11 rounded-xl px-3 font-semibold text-loss"
            >
              Remove tag
            </button>
          ) : null}
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              setDraft(null);
              setError(null);
            }}
            className="press min-h-11 rounded-xl px-3 font-semibold text-textBody"
          >
            Cancel
          </button>
        </div>
        {error ? (
          <p role="alert" className="w-full font-semibold text-loss">
            {error}
          </p>
        ) : null}
      </form>
    );
  }

  return (
    <div className="flex min-h-14 items-center justify-between gap-2 px-4 py-1.5 text-sm">
      <span className="flex min-w-0 items-center gap-2">
        <span className="eyebrow flex items-center gap-2">
          <Tag aria-hidden="true" className="h-4 w-4" />
          Tag
        </span>
        {saved ? (
          <Link
            href={`/games?tag=${encodeURIComponent(saved)}`}
            aria-label={`Tag: ${saved}. See all games tagged ${saved}`}
            className="press ml-1 truncate rounded-full bg-well px-3 py-1.5 font-semibold text-brandAccent"
          >
            {saved}
          </Link>
        ) : null}
      </span>
      {canEdit ? (
        <button
          type="button"
          onClick={() => setDraft(saved ?? "")}
          className="press min-h-11 shrink-0 rounded-lg px-2 font-semibold text-brandAccent underline decoration-borderWarm decoration-2 underline-offset-4"
        >
          {saved ? "Change tag" : "Add a tag"}
        </button>
      ) : null}
    </div>
  );
}
