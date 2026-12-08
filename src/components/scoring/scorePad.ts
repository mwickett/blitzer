import { GAME_RULES } from "@/lib/validation/gameRules";
import { type EntryMode, type PlayerEntry } from "./types";

/**
 * Key handling for the score pad. Typing works like calling scores out
 * loud: each box takes its digits and the cursor moves on by itself as soon
 * as the number can't get any longer, so a round is entered without tapping
 * a single box. Pure, so the rules are tested apart from the screen.
 */

export type PadFieldName = keyof PlayerEntry;

export interface PadField {
  playerId: string;
  field: PadFieldName;
}

export interface PadCursor {
  /** Index into the pad's fields; null once every box is filled. */
  index: number | null;
  /** True while the active box holds a number that is still being typed. */
  typing: boolean;
  /** A minus pressed before any digit, in round totals. */
  minus: boolean;
}

export type PadKey =
  | { type: "digit"; digit: number }
  | { type: "backspace" }
  | { type: "next" }
  | { type: "sign" };

export type PadEntries = Record<string, PlayerEntry>;

export interface PadChange extends PadField {
  value: number | null;
}

export interface PadResult {
  cursor: PadCursor;
  changes: PadChange[];
}

export const EMPTY_CURSOR: PadCursor = { index: null, typing: false, minus: false };

/** The boxes in typing order: each player's Blitz pile, then their cards. */
export function padFields(
  playerIds: readonly string[],
  mode: EntryMode,
): PadField[] {
  return playerIds.flatMap((playerId): PadField[] =>
    mode === "total"
      ? [{ playerId, field: "total" }]
      : [
          { playerId, field: "blitzRemaining" },
          { playerId, field: "cardsPlayed" },
        ],
  );
}

/** The largest number a box takes, ignoring its sign. */
export function fieldLimit(field: PadFieldName, negative = false): number {
  if (field === "blitzRemaining") return GAME_RULES.MAX_BLITZ_PILE;
  if (field === "cardsPlayed") return GAME_RULES.MAX_CARDS_PLAYED;
  return negative ? -GAME_RULES.MIN_ROUND_SCORE : GAME_RULES.MAX_ROUND_SCORE;
}

const read = (entries: PadEntries, at: PadField) =>
  entries[at.playerId]?.[at.field] ?? null;

function firstEmpty(
  fields: readonly PadField[],
  entries: PadEntries,
  after: number,
): number | null {
  for (let step = 1; step <= fields.length; step++) {
    const index = (after + step) % fields.length;
    if (read(entries, fields[index]) === null) return index;
  }
  return null;
}

/** Where the cursor starts: the first empty box, or nowhere on a full round. */
export function startCursor(
  fields: readonly PadField[],
  entries: PadEntries,
): PadCursor {
  return { ...EMPTY_CURSOR, index: firstEmpty(fields, entries, -1) };
}

function withChanges(entries: PadEntries, changes: PadChange[]): PadEntries {
  if (changes.length === 0) return entries;
  const next = { ...entries };
  for (const change of changes) {
    next[change.playerId] = {
      ...next[change.playerId],
      [change.field]: change.value,
    };
  }
  return next;
}

/** Drops the last digit of a number, keeping its sign; null when none is left. */
function trimmed(value: number): number | null {
  const magnitude = Math.floor(Math.abs(value) / 10);
  if (magnitude === 0) return null;
  return value < 0 ? -magnitude : magnitude;
}

/**
 * Applies one key press and says where the cursor goes next.
 *
 * A digit starts a new number in a box that was only tapped, and extends
 * the number being typed. The cursor leaves a box once another digit could
 * not fit: after "7" in cards (70 is too many), after "21", after a "0".
 * A digit that does not fit ("4" then "5" in cards) is taken as the start of
 * the next box, which is how people call scores out: "four, five left…".
 */
export function pressPadKey(
  fields: readonly PadField[],
  entries: PadEntries,
  cursor: PadCursor,
  key: PadKey,
): PadResult {
  const changes: PadChange[] = [];
  const leave = (from: number): PadCursor => ({
    ...EMPTY_CURSOR,
    index: firstEmpty(fields, withChanges(entries, changes), from),
  });

  if (key.type === "backspace") {
    // With every box filled, backspace reopens the last one.
    const reopening = cursor.index === null;
    let index = cursor.index ?? fields.length - 1;
    let value = fields[index] ? read(entries, fields[index]) : null;
    let midNumber = cursor.typing || reopening;
    if (!reopening && value === null) {
      if (cursor.minus) return { cursor: { ...cursor, minus: false }, changes };
      // An empty box hands the press to the one before it.
      index -= 1;
      value = fields[index] ? read(entries, fields[index]) : null;
      midNumber = true;
    }
    const at = fields[index];
    if (!at) return { cursor, changes };
    if (value === null) return { cursor: { ...EMPTY_CURSOR, index }, changes };
    // A box that was only tapped clears in one press; a number being typed
    // loses its last digit.
    const next = midNumber ? trimmed(value) : null;
    changes.push({ ...at, value: next });
    return {
      cursor: {
        index,
        typing: next !== null,
        minus: next === null && midNumber && value < 0,
      },
      changes,
    };
  }

  if (cursor.index === null) return { cursor, changes };
  const at = fields[cursor.index];
  if (!at) return { cursor, changes };
  const value = read(entries, at);

  if (key.type === "next") {
    const after = leave(cursor.index);
    // On a full round (fixing a saved one) Next walks box by box instead,
    // so each score can be checked in turn; past the last box it lets go.
    if (after.index === null && cursor.index + 1 < fields.length) {
      return { cursor: { ...EMPTY_CURSOR, index: cursor.index + 1 }, changes };
    }
    return { cursor: after, changes };
  }

  if (key.type === "sign") {
    if (at.field !== "total") return { cursor, changes };
    if (!value) return { cursor: { ...cursor, minus: !cursor.minus }, changes };
    const flipped = -value;
    const limit = fieldLimit("total", flipped < 0);
    changes.push({
      ...at,
      value: Math.sign(flipped) * Math.min(Math.abs(flipped), limit),
    });
    return { cursor, changes };
  }

  const digit = key.digit;
  const extending = cursor.typing && value !== null;
  const negative =
    at.field === "total" && (extending ? value < 0 : cursor.minus);
  const limit = fieldLimit(at.field, negative);
  const magnitude = extending ? Math.abs(value) * 10 + digit : digit;

  if (extending && magnitude > limit) {
    // The number in this box is finished; the digit belongs to the next box.
    const nextIndex = cursor.index + 1;
    const next = fields[nextIndex];
    if (!next || read(entries, next) !== null) {
      return { cursor: leave(cursor.index), changes };
    }
    return pressPadKey(
      fields,
      entries,
      { index: nextIndex, typing: false, minus: false },
      key,
    );
  }

  // `|| 0` keeps a typed "-0" from being stored as negative zero.
  changes.push({ ...at, value: (negative ? -magnitude : magnitude) || 0 });
  const canGrow = magnitude > 0 && magnitude < 10 && magnitude * 10 <= limit;
  if (canGrow) {
    return { cursor: { index: cursor.index, typing: true, minus: false }, changes };
  }
  return { cursor: leave(cursor.index), changes };
}
