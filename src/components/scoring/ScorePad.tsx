"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CornerDownLeft,
  Delete,
  Flag,
  Minus,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  calculateRoundScore,
  validateGameRules,
  ValidationError,
} from "@/lib/validation/gameRules";
import { EntryModeToggle } from "./EntryModeToggle";
import { PlayerMark } from "./PlayerMark";
import {
  fieldLimit,
  padFields,
  pressPadKey,
  startCursor,
  type PadCursor,
  type PadFieldName,
  type PadKey,
} from "./padKeys";
import { type EntryMode, type PlayerEntry } from "./types";
import { type ScoringDraft } from "./useScoringDraft";

interface ScorePadProps {
  draft: ScoringDraft;
  title: string;
  /** A small label over the title, such as "Editing". */
  kicker?: string;
  subtitle?: string;
  /** With a target, each row previews the total this round would give. */
  winThreshold?: number;
  saveLabel: string;
  savingLabel: string;
  isSaving: boolean;
  blocked: boolean;
  /** A reopened round nobody has changed yet: nothing to save. */
  unchanged?: boolean;
  onUpdate: (
    playerId: string,
    field: keyof PlayerEntry,
    value: number | null,
  ) => void;
  /** A key was pressed, whether or not it changed a box. */
  onTouch?: () => void;
  onModeChange: (mode: EntryMode) => void;
  onSubmit: () => void;
  /** Closes the pad and drops the draft. Without it the pad links away. */
  onCancel?: () => void;
  cancelLabel?: string;
  exitHref?: string;
  /** Errors and conflict review, shown above the rows. */
  notice?: ReactNode;
}

const FIELD_LABELS: Record<PadFieldName, string> = {
  blitzRemaining: "Blitz left",
  cardsPlayed: "Cards played",
  total: "Round score",
};

const signed = (value: number) => (value > 0 ? `+${value}` : `${value}`);

/** The rule a full card round still breaks, in the words the server uses. */
function ruleIssue(draft: ScoringDraft): string | null {
  if (draft.mode !== "cards") return null;
  try {
    validateGameRules(
      draft.players.map((player) => ({
        blitzPileRemaining: draft.entries[player.id].blitzRemaining ?? 0,
        totalCardsPlayed: draft.entries[player.id].cardsPlayed ?? 0,
      })),
    );
    return null;
  } catch (error) {
    if (error instanceof ValidationError) return error.message;
    throw error;
  }
}

const KEY =
  "flex items-center justify-center rounded-xl border border-[#dccbb0] bg-white font-display text-[26px] font-semibold leading-none lining-nums text-brandAccent shadow-[0_2px_0_#dccbb0] transition-[translate,box-shadow,background-color] duration-75 select-none active:translate-y-[2px] active:bg-[#fbf3e4] active:shadow-none disabled:opacity-50";

/**
 * Round entry as a score pad: every player's boxes in one sheet, and a
 * number pad docked under the thumb in place of the phone's keyboard, which
 * covered most of the table and the save button. The boxes stay real text
 * fields (`inputMode="none"` keeps the system keyboard away), so a hardware
 * keyboard, a screen reader and the pad all type into the same place.
 */
export function ScorePad({
  draft,
  title,
  kicker,
  subtitle,
  winThreshold,
  saveLabel,
  savingLabel,
  isSaving,
  blocked,
  unchanged = false,
  onUpdate,
  onTouch,
  onModeChange,
  onSubmit,
  onCancel,
  cancelLabel = "Discard draft",
  exitHref = "/games",
  notice,
}: ScorePadProps) {
  const id = useId();
  const { players, entries, mode } = draft;
  const fields = useMemo(
    () =>
      padFields(
        players.map((player) => player.id),
        mode,
      ),
    [players, mode],
  );
  const [cursor, setCursor] = useState<PadCursor>(() =>
    startCursor(fields, entries),
  );
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const saveButton = useRef<HTMLButtonElement>(null);
  const form = useRef<HTMLFormElement>(null);

  // A saved round opens with no box selected, so nothing is overwritten by
  // accident. Bring the focus into the pad anyway: it covers the page, and
  // the keyboard and screen reader should be where the eyes are.
  const [startsEmptyHanded] = useState(cursor.index === null);
  useEffect(() => {
    if (startsEmptyHanded) form.current?.focus({ preventScroll: true });
  }, [startsEmptyHanded]);

  // Switching between cards and totals changes the boxes under the cursor.
  const [cursorMode, setCursorMode] = useState(mode);
  if (cursorMode !== mode) {
    setCursorMode(mode);
    setCursor(startCursor(fields, entries));
  }

  const boxesLeft = fields.filter(
    (at) => entries[at.playerId][at.field] === null,
  ).length;
  const complete = boxesLeft === 0;
  const issue = complete ? ruleIssue(draft) : null;
  const canSave = complete && !issue && !isSaving && !blocked && !unchanged;

  // Keep the real focus on the active box: it carries the caret, the
  // hardware keyboard and the screen reader's place.
  useEffect(() => {
    if (isSaving) return;
    if (cursor.index === null) {
      if (inputs.current.includes(document.activeElement as HTMLInputElement)) {
        saveButton.current?.focus({ preventScroll: true });
      }
      return;
    }
    const input = inputs.current[cursor.index];
    if (!input) return;
    if (document.activeElement !== input) input.focus({ preventScroll: true });
    input.scrollIntoView?.({ block: "nearest" });
  }, [cursor.index, isSaving, mode]);

  const press = useCallback(
    (key: PadKey) => {
      if (isSaving) return;
      onTouch?.();
      const result = pressPadKey(fields, entries, cursor, key);
      for (const change of result.changes) {
        onUpdate(change.playerId, change.field, change.value);
      }
      setCursor(result.cursor);
    },
    [cursor, entries, fields, isSaving, onTouch, onUpdate],
  );

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (/^\d$/.test(event.key)) {
      event.preventDefault();
      press({ type: "digit", digit: Number(event.key) });
    } else if (event.key === "Backspace" || event.key === "Delete") {
      event.preventDefault();
      press({ type: "backspace" });
    } else if (event.key === "-") {
      event.preventDefault();
      press({ type: "sign" });
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (canSave) onSubmit();
      else press({ type: "next" });
    }
  };

  // Typing arrives through the keys above. This covers what does not: a
  // paste, or a browser filling the box in for the player.
  const handleChange = (index: number, raw: string) => {
    const at = fields[index];
    const negative = at.field === "total" && raw.trim().startsWith("-");
    const digits = raw.replace(/^\s*-/, "").trim();
    if (!/^\d*$/.test(digits)) return;
    const limit = fieldLimit(at.field, negative);
    const magnitude = digits === "" ? null : Math.min(limit, Number(digits));
    onUpdate(
      at.playerId,
      at.field,
      magnitude === null ? null : (negative ? -magnitude : magnitude) || 0,
    );
    setCursor({ index, typing: false, minus: false });
  };

  const padButton = (key: PadKey) => ({
    type: "button" as const,
    disabled: isSaving,
    // Keep the focus (and its caret) in the box being typed into.
    onPointerDown: (event: { preventDefault: () => void }) =>
      event.preventDefault(),
    onClick: () => press(key),
  });

  const activeField = cursor.index === null ? null : fields[cursor.index];
  const showTotals = winThreshold !== undefined;
  // A small table gets taller rows; a full one stays tight so that every
  // player is on screen above the pad.
  const rowSpace =
    players.length <= 4
      ? "py-2.5"
      : players.length === 5
        ? "py-[7px] [@media(min-height:740px)]:py-2.5"
        : players.length === 6
          ? "py-[7px]"
          : "py-1";

  return (
    <form
      ref={form}
      tabIndex={-1}
      aria-labelledby={`${id}-title`}
      data-scoring-screen
      className="view-enter fixed inset-0 z-[60] flex flex-col bg-brand pt-[env(safe-area-inset-top)] outline-hidden"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSave) onSubmit();
      }}
    >
      <div className="mx-auto flex w-full max-w-[560px] items-center gap-1 px-2 pt-2 pb-1">
        {onCancel ? (
          <button
            type="button"
            aria-label={cancelLabel}
            disabled={isSaving}
            onClick={onCancel}
            className="press flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-textMuted active:bg-well disabled:opacity-50"
          >
            <X aria-hidden className="h-5 w-5" />
          </button>
        ) : (
          <Link
            href={exitHref}
            aria-label="Back to games"
            className="press flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-textMuted active:bg-well"
          >
            <ArrowLeft aria-hidden className="h-5 w-5" />
          </Link>
        )}
        <div className="min-w-0 flex-1">
          <h2
            id={`${id}-title`}
            className="whitespace-nowrap font-display text-[22px] font-bold leading-[1.1] tracking-[-0.02em] text-brandAccent min-[370px]:text-[26px]"
          >
            {kicker && (
              <span className="eyebrow mb-0.5 block font-sans tracking-[0.08em] text-loss">
                {kicker}{" "}
              </span>
            )}
            {title}
          </h2>
          {subtitle && (
            <p className="truncate text-xs text-textMuted">{subtitle}</p>
          )}
        </div>
        <EntryModeToggle mode={mode} onChange={onModeChange} />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto w-full max-w-[560px] px-3 pb-3">
          {notice}
          <fieldset disabled={isSaving} className="min-w-0">
            <legend className="sr-only">
              Round {draft.roundNumber} scores
            </legend>
            <div
              aria-hidden="true"
              className="flex items-end justify-end gap-2 px-3 pt-1 pb-1.5 text-[11px] font-semibold leading-none text-textMuted"
            >
              {mode === "total" ? (
                <span className="w-[84px] text-center">Round score</span>
              ) : (
                <>
                  <span className="w-[52px] text-center">Blitz left</span>
                  <span className="w-[52px] text-center">Cards</span>
                  <span className="w-10 text-right">Round</span>
                </>
              )}
            </div>
            <ol className="rounded-2xl border-[1.5px] border-borderWarm bg-white">
              {players.map((player, row) => {
                const entry = entries[player.id];
                const playerFields = fields
                  .map((at, index) => ({ at, index }))
                  .filter(({ at }) => at.playerId === player.id);
                const roundScore =
                  mode === "total"
                    ? entry.total
                    : entry.blitzRemaining !== null &&
                        entry.cardsPlayed !== null
                      ? calculateRoundScore({
                          blitzPileRemaining: entry.blitzRemaining,
                          totalCardsPlayed: entry.cardsPlayed,
                        })
                      : null;
                const isActive = activeField?.playerId === player.id;
                const nextTotal =
                  roundScore === null ? null : player.score + roundScore;
                return (
                  <li
                    key={player.id}
                    data-active={isActive || undefined}
                    className={cn(
                      "flex items-center gap-2 border-t border-borderSoft px-3 first:rounded-t-[14px] first:border-t-0 last:rounded-b-[14px]",
                      rowSpace,
                      isActive && "bg-[#fdf3df]",
                    )}
                  >
                    {/* Tapping the name starts that player's row. Not a
                        label: each box already has its own. */}
                    <div
                      onClick={() =>
                        inputs.current[playerFields[0].index]?.focus({
                          preventScroll: true,
                        })
                      }
                      className="flex min-w-0 flex-1 items-center gap-2.5"
                    >
                      <PlayerMark
                        name={player.name}
                        color={player.color}
                        label={player.mark}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-base font-bold leading-tight text-brandAccent [overflow-wrap:anywhere]">
                          {player.name}
                        </span>
                        {showTotals && (
                          <span className="flex items-center gap-1 text-xs leading-tight text-textMuted tabular-nums">
                            <span
                              className={cn(
                                player.score < 0 && "text-loss",
                              )}
                            >
                              {player.score}
                            </span>
                            {nextTotal !== null && (
                              <>
                                <span aria-hidden="true">→</span>
                                <span className="sr-only">then</span>
                                <span
                                  className={cn(
                                    "font-bold",
                                    nextTotal < 0
                                      ? "text-loss"
                                      : "text-brandAccent",
                                  )}
                                >
                                  {nextTotal}
                                </span>
                                {nextTotal >= winThreshold && (
                                  <Flag
                                    role="img"
                                    aria-label={`reaches ${winThreshold}`}
                                    className="h-3 w-3 fill-brandAccent text-brandAccent"
                                  />
                                )}
                              </>
                            )}
                          </span>
                        )}
                      </span>
                    </div>

                    {playerFields.map(({ at, index }) => {
                      const value = entry[at.field];
                      const active = cursor.index === index;
                      const pendingMinus = active && cursor.minus;
                      const blitzed =
                        at.field === "blitzRemaining" && value === 0;
                      return (
                        <span key={at.field} className="relative shrink-0">
                          <label htmlFor={`${id}-${index}`} className="sr-only">
                            {player.name} {FIELD_LABELS[at.field]}
                          </label>
                          <input
                            ref={(element) => {
                              inputs.current[index] = element;
                            }}
                            id={`${id}-${index}`}
                            type="text"
                            inputMode="none"
                            autoComplete="off"
                            enterKeyHint={complete ? "done" : "next"}
                            value={
                              value === null
                                ? pendingMinus
                                  ? "−"
                                  : ""
                                : String(value).replace("-", "−")
                            }
                            data-active={active || undefined}
                            onFocus={() => {
                              if (cursor.index !== index) {
                                setCursor({
                                  index,
                                  typing: false,
                                  minus: false,
                                });
                              }
                            }}
                            onKeyDown={handleKeyDown}
                            onChange={(event) =>
                              handleChange(
                                index,
                                event.target.value.replace("−", "-"),
                              )
                            }
                            className={cn(
                              "h-11 rounded-[10px] border-[1.5px] text-center font-display text-[22px] font-bold leading-none lining-nums tabular-nums caret-brandAccent outline-hidden transition-[border-color,box-shadow,background-color] duration-100",
                              at.field === "total" ? "w-[84px]" : "w-[52px]",
                              blitzed
                                ? "border-[#d9a441] bg-[#fdf0c8] pb-2 text-[#7a4a06]"
                                : value === null
                                  ? "border-borderWarm bg-brand text-brandAccent"
                                  : "border-borderWarm bg-white text-brandAccent",
                              typeof value === "number" &&
                                value < 0 &&
                                "text-loss",
                              // The box being typed into is the only one
                              // with a dark ring, so it always wins the eye.
                              active &&
                                "border-2 border-brandAccent shadow-[0_0_0_4px_rgb(41_8_6/0.18)]",
                            )}
                          />
                          {blitzed && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-x-0 bottom-[3px] text-center text-[8px] font-bold uppercase leading-none tracking-[0.08em] text-[#9a5b0b]"
                            >
                              Blitz
                            </span>
                          )}
                        </span>
                      );
                    })}

                    {mode === "cards" && (
                      <span
                        className={cn(
                          "w-10 shrink-0 text-right font-display text-lg font-bold leading-none lining-nums tabular-nums",
                          roundScore === null
                            ? "text-[#cdb99c]"
                            : roundScore < 0
                              ? "text-loss"
                              : "text-gain",
                        )}
                        aria-label={
                          roundScore === null
                            ? undefined
                            : `${player.name} scores ${roundScore} this round`
                        }
                      >
                        {roundScore === null
                          ? "·"
                          : signed(roundScore).replace("-", "−")}
                      </span>
                    )}
                    <span className="sr-only">
                      {row + 1} of {players.length}
                    </span>
                  </li>
                );
              })}
            </ol>
          </fieldset>
        </div>
      </div>

      <div className="border-t border-borderWarm bg-well pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto w-full max-w-[560px] px-2 pt-2">
          {(issue || isSaving || (startsEmptyHanded && cursor.index === null)) && (
            <p
              role="status"
              className={cn(
                "px-1 pb-2 text-center text-[13px] font-medium leading-tight",
                issue ? "text-loss" : "text-textMuted",
              )}
            >
              {isSaving
                ? "Saving round…"
                : (issue ?? "Tap a box to change a score")}
            </p>
          )}
          <div
            role="group"
            aria-label="Number pad"
            className="grid grid-cols-4 grid-rows-4 gap-1.5 [--key:48px] [@media(min-height:740px)]:[--key:52px]"
          >
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => (
              <button
                key={digit}
                {...padButton({ type: "digit", digit })}
                className={cn(KEY, "h-[var(--key)]")}
                style={{
                  gridColumn: ((digit - 1) % 3) + 1,
                  gridRow: Math.floor((digit - 1) / 3) + 1,
                }}
              >
                {digit}
              </button>
            ))}
            <button
              {...padButton({ type: "digit", digit: 0 })}
              className={cn(KEY, "col-span-3 col-start-1 row-start-4 h-[var(--key)]")}
            >
              0
            </button>
            <button
              {...padButton({ type: "backspace" })}
              aria-label="Delete"
              className={cn(KEY, "col-start-4 row-start-1 h-[var(--key)] text-textMuted")}
            >
              <Delete aria-hidden className="h-6 w-6" />
            </button>
            {mode === "total" && (
              <button
                {...padButton({ type: "sign" })}
                aria-label="Minus"
                aria-pressed={cursor.minus}
                className={cn(
                  KEY,
                  "col-start-4 row-start-2 h-[var(--key)]",
                  cursor.minus && "border-loss bg-[#fef2f2] text-loss",
                )}
              >
                <Minus aria-hidden className="h-7 w-7" strokeWidth={2.5} />
              </button>
            )}
            <button
              {...padButton({ type: "next" })}
              disabled={isSaving || cursor.index === null}
              aria-label="Next box"
              className={cn(
                KEY,
                "col-start-4 row-end-5 flex-col gap-1 border-[1.5px] border-brandAccent font-sans text-[13px] font-bold text-brandAccent shadow-[0_2px_0_#290806] disabled:border-[#dccbb0] disabled:shadow-[0_2px_0_#dccbb0]",
                mode === "total" ? "row-start-3" : "row-start-2",
              )}
            >
              <CornerDownLeft aria-hidden className="h-5 w-5" />
              Next
            </button>
          </div>
          <button
            ref={saveButton}
            type="submit"
            disabled={!canSave}
            className={cn(
              "press mt-2 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[14px] px-4 text-[17px] font-bold",
              canSave
                ? "bg-brandAccent text-brand shadow-[0_2px_0_#000] active:translate-y-[2px] active:shadow-none"
                : "bg-[#eadbc2] text-[#9a8468]",
            )}
          >
            {isSaving ? savingLabel : saveLabel}
            {!complete && !isSaving && (
              <span className="text-sm font-semibold">
                · {boxesLeft} {boxesLeft === 1 ? "box" : "boxes"} to go
              </span>
            )}
          </button>
        </div>
      </div>
    </form>
  );
}
