import {
  EMPTY_CURSOR,
  fieldLimit,
  padFields,
  pressPadKey,
  startCursor,
  type PadCursor,
  type PadEntries,
  type PadKey,
} from "@/components/scoring/scorePad";
import { type EntryMode } from "@/components/scoring/types";

const blank = () => ({ blitzRemaining: null, cardsPlayed: null, total: null });

/** Types a string of keys: digits, "<" backspace, ">" next, "-" sign. */
function type(
  keys: string,
  mode: EntryMode = "cards",
  start?: { entries?: PadEntries; cursor?: PadCursor },
) {
  const fields = padFields(["a", "b"], mode);
  let entries: PadEntries = start?.entries ?? { a: blank(), b: blank() };
  let cursor = start?.cursor ?? startCursor(fields, entries);
  for (const char of keys) {
    const key: PadKey =
      char === "<"
        ? { type: "backspace" }
        : char === ">"
          ? { type: "next" }
          : char === "-"
            ? { type: "sign" }
            : { type: "digit", digit: Number(char) };
    const result = pressPadKey(fields, entries, cursor, key);
    cursor = result.cursor;
    for (const change of result.changes) {
      entries = {
        ...entries,
        [change.playerId]: {
          ...entries[change.playerId],
          [change.field]: change.value,
        },
      };
    }
  }
  return { entries, cursor, fields };
}

const cards = (entries: PadEntries) => [
  entries.a.blitzRemaining,
  entries.a.cardsPlayed,
  entries.b.blitzRemaining,
  entries.b.cardsPlayed,
];

describe("score pad fields", () => {
  it("orders boxes player by player, Blitz pile before cards", () => {
    expect(padFields(["a", "b"], "cards")).toEqual([
      { playerId: "a", field: "blitzRemaining" },
      { playerId: "a", field: "cardsPlayed" },
      { playerId: "b", field: "blitzRemaining" },
      { playerId: "b", field: "cardsPlayed" },
    ]);
    expect(padFields(["a", "b"], "total")).toEqual([
      { playerId: "a", field: "total" },
      { playerId: "b", field: "total" },
    ]);
  });

  it("takes its limits from the game rules", () => {
    expect(fieldLimit("blitzRemaining")).toBe(10);
    expect(fieldLimit("cardsPlayed")).toBe(40);
    expect(fieldLimit("total")).toBe(40);
    expect(fieldLimit("total", true)).toBe(20);
  });

  it("starts on the first empty box, or nowhere when the round is full", () => {
    const fields = padFields(["a", "b"], "cards");
    const full = { blitzRemaining: 0, cardsPlayed: 12, total: null };
    expect(startCursor(fields, { a: full, b: blank() }).index).toBe(2);
    expect(startCursor(fields, { a: full, b: full })).toEqual(EMPTY_CURSOR);
  });
});

describe("typing a round without tapping a box", () => {
  it("enters two players from a plain run of digits", () => {
    const { entries, cursor } = type("021" + "314");
    expect(cards(entries)).toEqual([0, 21, 3, 14]);
    expect(cursor.index).toBeNull();
  });

  it("moves on after a cards digit that cannot be a ten", () => {
    // 7 cannot start 70, so the 2 after it is the next player's Blitz pile.
    const { entries, cursor } = type("0" + "7" + "2");
    expect(cards(entries)).toEqual([0, 7, 2, null]);
    expect(cursor).toEqual({ index: 3, typing: false, minus: false });
  });

  it("waits for a second digit where one could still follow", () => {
    const { entries, cursor } = type("0" + "2");
    expect(cards(entries)).toEqual([0, 2, null, null]);
    expect(cursor).toEqual({ index: 1, typing: true, minus: false });
  });

  it("uses Next to finish a short number", () => {
    const { entries, cursor } = type("0" + "2>" + "5");
    expect(cards(entries)).toEqual([0, 2, 5, null]);
    expect(cursor.index).toBe(3);
  });

  it("reads 1 then 0 as a full Blitz pile of ten", () => {
    const { entries, cursor } = type("10" + "6");
    expect(cards(entries)).toEqual([10, 6, null, null]);
    expect(cursor.index).toBe(2);
  });

  it("reads 1 then another digit as one left and the start of cards", () => {
    const { entries, cursor } = type("1" + "23");
    expect(cards(entries)).toEqual([1, 23, null, null]);
    expect(cursor.index).toBe(2);
  });

  it("gives a digit that would pass 40 cards to the next box", () => {
    const { entries } = type("0" + "4" + "5");
    expect(cards(entries)).toEqual([0, 4, 5, null]);
  });

  it("accepts exactly 40 cards", () => {
    const { entries, cursor } = type("0" + "40");
    expect(cards(entries)).toEqual([0, 40, null, null]);
    expect(cursor.index).toBe(2);
  });

  it("finishes zero cards at once", () => {
    const { entries, cursor } = type("9" + "0");
    expect(cards(entries)).toEqual([9, 0, null, null]);
    expect(cursor.index).toBe(2);
  });

  it("ignores digits once every box is filled", () => {
    const { entries, cursor } = type("021" + "314" + "9");
    expect(cards(entries)).toEqual([0, 21, 3, 14]);
    expect(cursor.index).toBeNull();
  });
});

describe("fixing what was typed", () => {
  it("steps back into the last box and drops its last digit", () => {
    const { entries, cursor } = type("021" + "<");
    expect(cards(entries)).toEqual([0, 2, null, null]);
    expect(cursor).toEqual({ index: 1, typing: true, minus: false });
    expect(cards(type("021" + "<" + "3").entries)).toEqual([0, 23, null, null]);
  });

  it("keeps stepping back through earlier boxes", () => {
    const { entries, cursor } = type("021" + "<<<");
    expect(cards(entries)).toEqual([null, null, null, null]);
    expect(cursor.index).toBe(0);
  });

  it("does nothing at the very first box", () => {
    const { entries, cursor } = type("<");
    expect(cards(entries)).toEqual([null, null, null, null]);
    expect(cursor.index).toBe(0);
  });

  it("reopens the final box when the round is full", () => {
    const { entries, cursor } = type("021" + "314" + "<");
    expect(cards(entries)).toEqual([0, 21, 3, 1]);
    expect(cursor).toEqual({ index: 3, typing: true, minus: false });
  });

  it("replaces a tapped box and returns to what is still empty", () => {
    const start = type("021" + "3");
    // Tap player a's cards (21), type 18.
    const tapped = { index: 1, typing: false, minus: false };
    const { entries, cursor } = type("18", "cards", {
      entries: start.entries,
      cursor: tapped,
    });
    expect(cards(entries)).toEqual([0, 18, 3, null]);
    expect(cursor.index).toBe(3);
  });

  it("clears a tapped box in one press", () => {
    const start = type("021" + "314");
    const { entries, cursor } = type("<", "cards", {
      entries: start.entries,
      cursor: { index: 1, typing: false, minus: false },
    });
    expect(cards(entries)).toEqual([0, null, 3, 14]);
    expect(cursor).toEqual({ index: 1, typing: false, minus: false });
  });

  it("drops a digit that has nowhere to go while fixing a full round", () => {
    const start = type("021" + "314");
    const { entries, cursor } = type("15", "cards", {
      entries: start.entries,
      cursor: { index: 0, typing: false, minus: false },
    });
    expect(cards(entries)).toEqual([1, 21, 3, 14]);
    expect(cursor.index).toBeNull();
  });

  it("walks box by box on a full round, then lets go after the last", () => {
    const full = type("021" + "314").entries;
    const from = (index: number) =>
      type(">", "cards", {
        entries: full,
        cursor: { index, typing: false, minus: false },
      }).cursor.index;
    expect(from(0)).toBe(1);
    expect(from(2)).toBe(3);
    expect(from(3)).toBeNull();
  });

  it("skips to the next empty box, wrapping round", () => {
    const { cursor } = type("0>" + "3>");
    // Both cards boxes are still empty; Next from the last one wraps.
    expect(cursor.index).toBe(1);
  });
});

describe("round totals", () => {
  const totals = (entries: PadEntries) => [entries.a.total, entries.b.total];

  it("enters two-digit totals back to back", () => {
    const { entries, cursor } = type("21" + "14", "total");
    expect(totals(entries)).toEqual([21, 14]);
    expect(cursor.index).toBeNull();
  });

  it("writes a minus before the number, as on paper", () => {
    const { entries, cursor } = type("-7" + "12", "total");
    expect(totals(entries)).toEqual([-7, 12]);
    expect(cursor.index).toBeNull();
  });

  it("stops negatives at twenty", () => {
    expect(totals(type("-20", "total").entries)).toEqual([-20, null]);
    // 21 below zero is not a score: the 1 starts the next player's total.
    expect(totals(type("-21", "total").entries)).toEqual([-2, 1]);
    expect(totals(type("-3", "total").entries)).toEqual([-3, null]);
    expect(type("-3", "total").cursor.index).toBe(1);
  });

  it("flips the sign of a tapped total and keeps it in range", () => {
    const start = type("35" + "12", "total");
    const { entries } = type("-", "total", {
      entries: start.entries,
      cursor: { index: 0, typing: false, minus: false },
    });
    expect(totals(entries)).toEqual([-20, 12]);
  });

  it("never stores a negative zero", () => {
    const { entries } = type("-0", "total");
    expect(Object.is(entries.a.total, 0)).toBe(true);
  });

  it("keeps the minus when the only digit is deleted", () => {
    const { entries, cursor } = type("-1<", "total");
    expect(totals(entries)).toEqual([null, null]);
    expect(cursor).toEqual({ index: 0, typing: false, minus: true });
    expect(type("-1<<", "total").cursor.minus).toBe(false);
  });

  it("has no sign on card boxes", () => {
    const { entries, cursor } = type("-5", "cards");
    expect(cards(entries)).toEqual([5, null, null, null]);
    expect(cursor.minus).toBe(false);
  });
});
