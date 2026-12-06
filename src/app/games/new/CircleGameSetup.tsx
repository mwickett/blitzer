"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, Plus } from "lucide-react";
import {
  createGame,
  saveUserAccentColor,
  saveUserPreferredDeck,
} from "@/server/mutations/games";
import { ACCENT_COLORS, assignColorsToPlayers } from "@/lib/scoring/colors";
import { resolveColorCascade } from "@/lib/scoring/colorCascade";
import { isDeckId, type DeckId } from "@/lib/scoring/decks";
import { playerMarkLabels } from "@/lib/scoring/playerMarks";
import { GAME_RULES } from "@/lib/validation/gameRules";
import { cn } from "@/lib/utils";
import { ColorPicker } from "@/components/scoring/ColorPicker";
import { DeckPicker } from "@/components/scoring/DeckPicker";
import { PlayerMark } from "@/components/scoring/PlayerMark";
import { StickyAction } from "@/components/scoring/StickyAction";
import type { NewGameRoster } from "@/server/queries/newGameRoster";
import { GameKindToggle, TargetPicker, isValidThreshold } from "./setupParts";

interface Seat {
  id: string;
  name: string;
  kind: "member" | "guest" | "newGuest";
  isCurrentUser: boolean;
  defaultColor: string | null;
  defaultDeck: DeckId | null;
  avatarUrl: string | null;
}

function tempGuestId() {
  try {
    return `guest-${crypto.randomUUID()}`;
  } catch {
    return `guest-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
  }
}

const UNSEATED = "#d9c8ae";

/**
 * A Circle game on one screen. The last table is already seated, so a
 * repeat night is one tap; anyone else in the Circle, a guest who has
 * played before, or a new guest is one more. Everyone gets a colour
 * without asking, and the colours and decks can still be changed.
 */
export default function CircleGameSetup({ members, guests, lastTable }: NewGameRoster) {
  const router = useRouter();
  const [newGuests, setNewGuests] = useState<{ id: string; name: string }[]>([]);
  const me = members.find((member) => member.isCurrentUser);

  const seats = useMemo<Seat[]>(() => {
    // You first, then the people you played with last, then everyone else.
    const last = new Set(lastTable?.memberIds ?? []);
    const rank = (member: (typeof members)[number]) =>
      member.isCurrentUser ? 0 : last.has(member.id) ? 1 : 2;
    return [
      ...[...members]
        .sort((a, b) => rank(a) - rank(b))
        .map((member) => ({
          id: member.id,
          name: member.username,
          kind: "member" as const,
          isCurrentUser: member.isCurrentUser,
          defaultColor: member.accentColor,
          defaultDeck: isDeckId(member.preferredDeck)
            ? member.preferredDeck
            : null,
          avatarUrl: member.avatarUrl,
        })),
      ...[...guests, ...newGuests].map((guest, index) => ({
        id: guest.id,
        name: guest.name,
        kind: index < guests.length ? ("guest" as const) : ("newGuest" as const),
        isCurrentUser: false,
        defaultColor: null,
        defaultDeck: null,
        avatarUrl: null,
      })),
    ];
  }, [members, guests, newGuests, lastTable]);

  const [selected, setSelected] = useState<string[]>(() =>
    lastTable
      ? [...lastTable.memberIds, ...lastTable.guestIds]
      : me
        ? [me.id]
        : [],
  );
  const [threshold, setThreshold] = useState(
    String(lastTable?.winThreshold ?? GAME_RULES.POINTS_TO_WIN),
  );
  const [pickedColors, setPickedColors] = useState<Record<string, string>>({});
  const [pickedDecks, setPickedDecks] = useState<Record<string, DeckId | null>>({});
  // The colour you chose for yourself, as opposed to one you were moved to
  // when someone else took yours.
  const [ownColorPick, setOwnColorPick] = useState<string | null>(null);
  const [stylesOpen, setStylesOpen] = useState(false);
  const [saveAsDefault, setSaveAsDefault] = useState(true);
  const [guestName, setGuestName] = useState("");
  const [guestError, setGuestError] = useState("");
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitting = useRef(false);

  const table = selected.flatMap((id) => {
    const seat = seats.find((candidate) => candidate.id === id);
    return seat ? [seat] : [];
  });
  const isFull = table.length >= GAME_RULES.MAX_PLAYERS;
  const colors = assignColorsToPlayers(
    table.map((seat) => ({
      id: seat.id,
      resolvedColor: pickedColors[seat.id] ?? seat.defaultColor,
    })),
  );
  const labels = playerMarkLabels(table.map((seat) => seat.name));
  const marks = Object.fromEntries(
    table.map((seat, index) => [seat.id, labels[index]]),
  );
  const deckFor = (seat: Seat) =>
    seat.id in pickedDecks ? pickedDecks[seat.id] : seat.defaultDeck;
  const thresholdNumber = Number(threshold);
  const ready =
    table.length >= 2 &&
    table.length <= GAME_RULES.MAX_PLAYERS &&
    /^\d+$/.test(threshold) &&
    isValidThreshold(thresholdNumber);

  const toggle = (id: string) => {
    setError(null);
    setSelected((current) =>
      current.includes(id)
        ? current.filter((other) => other !== id)
        : current.length >= GAME_RULES.MAX_PLAYERS
          ? current
          : [...current, id],
    );
  };

  const addGuest = () => {
    const name = guestName.trim();
    if (!name || name.length > 50) {
      setGuestError("Enter a name of 1 to 50 characters.");
      return;
    }
    if (isFull) {
      setGuestError(`A game seats up to ${GAME_RULES.MAX_PLAYERS} players.`);
      return;
    }
    // Typing the name of someone already listed seats that person.
    const known = seats.find(
      (seat) => seat.name.trim().toLowerCase() === name.toLowerCase(),
    );
    if (known) {
      if (!selected.includes(known.id)) toggle(known.id);
    } else {
      const guest = { id: tempGuestId(), name };
      setNewGuests((current) => [...current, guest]);
      setSelected((current) => [...current, guest.id]);
    }
    setGuestName("");
    setGuestError("");
  };

  const start = async () => {
    if (submitting.current || !ready) return;
    submitting.current = true;
    setIsPending(true);
    setError(null);
    try {
      const result = await createGame(
        table.map((seat) => ({
          id: seat.id,
          username: seat.name,
          ...(seat.kind === "member" ? {} : { isGuest: true }),
          ...(seat.kind === "guest" ? { returningGuest: true } : {}),
          accentColor: colors[seat.id],
          deck: deckFor(seat),
        })),
        thresholdNumber,
      );
      if (!result.ok) throw new Error(result.message);
      if (!("gameId" in result) || !result.gameId) {
        throw new Error("Unable to create the game. Please try again.");
      }
      // Fire-and-forget: saving a default must not block the game opening
      // or cause a retry that makes a second game. Only a colour or deck the
      // player chose for themselves here becomes their default.
      if (me && saveAsDefault) {
        if (ownColorPick === colors[me.id] && selected.includes(me.id)) {
          saveUserAccentColor(colors[me.id]).catch((cause) =>
            console.error("Failed to save default color:", cause),
          );
        }
        if (me.id in pickedDecks) {
          saveUserPreferredDeck(pickedDecks[me.id]).catch((cause) =>
            console.error("Failed to save default deck:", cause),
          );
        }
      }
      // Creation succeeded. Stay disabled until the game replaces this screen.
      router.replace(`/games/${result.gameId}`);
    } catch (cause) {
      submitting.current = false;
      setIsPending(false);
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to create the game. Please try again.",
      );
    }
  };

  return (
    <div className="view-enter mx-auto flex w-full max-w-[560px] flex-1 flex-col pt-4">
      <div className="flex items-center justify-between gap-3 px-4">
        <h1 className="font-display text-[30px] font-bold leading-none tracking-[-0.02em] text-brandAccent">
          New game
        </h1>
        <GameKindToggle kind="circle" hasCircle />
      </div>

      <fieldset disabled={isPending} className="mt-5 min-w-0 px-4">
        <legend className="eyebrow flex w-full items-center justify-between">
          <span>Who&rsquo;s playing</span>
          <span aria-live="polite">
            {table.length} of {GAME_RULES.MAX_PLAYERS} seats
          </span>
        </legend>
        <ul className="mt-2.5 overflow-hidden rounded-2xl border-[1.5px] border-borderWarm bg-white">
          {seats.map((seat) => {
            const seated = selected.includes(seat.id);
            return (
              <li
                key={seat.id}
                className="border-t border-borderSoft first:border-t-0"
              >
                <button
                  type="button"
                  aria-pressed={seated}
                  disabled={!seated && isFull}
                  onClick={() => toggle(seat.id)}
                  className="flex min-h-[58px] w-full items-center gap-3 px-3.5 py-2 text-left active:bg-well disabled:opacity-40"
                >
                  <PlayerMark
                    name={seat.name}
                    color={seated ? colors[seat.id] : UNSEATED}
                    label={seated ? marks[seat.id] : undefined}
                    className={cn(!seated && "rotate-0 shadow-none")}
                  />
                  <span className="min-w-0 flex-1">
                    <span
                      className={cn(
                        "block text-base leading-tight [overflow-wrap:anywhere]",
                        seated
                          ? "font-bold text-brandAccent"
                          : "font-medium text-textMuted",
                      )}
                    >
                      {seat.name}
                    </span>
                    {(seat.isCurrentUser || seat.kind !== "member") && (
                      <span className="block text-xs leading-tight text-textMuted">
                        {seat.isCurrentUser ? "You" : "Guest"}
                      </span>
                    )}
                  </span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-[1.5px]",
                      seated
                        ? "border-brandAccent bg-brandAccent text-brand"
                        : "border-[#d9c8ae] bg-white text-transparent",
                    )}
                  >
                    <Check className="h-4 w-4" strokeWidth={3} />
                  </span>
                </button>
              </li>
            );
          })}
          <li className="border-t border-borderSoft first:border-t-0">
            <form
              className="flex items-center gap-2 px-3.5 py-2"
              onSubmit={(event) => {
                event.preventDefault();
                addGuest();
              }}
            >
              <span
                aria-hidden="true"
                className="flex h-[42px] w-[30px] shrink-0 items-center justify-center rounded-md border-[1.5px] border-dashed border-[#d9c8ae] text-textMuted"
              >
                <Plus className="h-4 w-4" />
              </span>
              <input
                aria-label="Guest name"
                value={guestName}
                onChange={(event) => {
                  setGuestName(event.target.value);
                  if (event.target.value.trim()) setGuestError("");
                }}
                placeholder="Add a guest"
                maxLength={50}
                autoCapitalize="words"
                autoComplete="off"
                enterKeyHint="done"
                className="h-11 min-w-0 flex-1 bg-transparent px-1 text-base text-brandAccent outline-hidden placeholder:text-textMuted"
              />
              {guestName.trim() && (
                <button
                  type="submit"
                  className="paper-key h-10 shrink-0 rounded-xl px-4 text-sm font-bold"
                >
                  Add
                </button>
              )}
            </form>
            {guestError && (
              <p role="alert" className="px-3.5 pb-2.5 text-xs text-loss">
                {guestError}
              </p>
            )}
          </li>
        </ul>
        {isFull && (
          <p className="mt-2 text-xs text-textMuted">
            The table is full at {GAME_RULES.MAX_PLAYERS}. Tap someone to free
            a seat.
          </p>
        )}
      </fieldset>

      <div className="mt-6 px-4">
        <TargetPicker
          value={threshold}
          onChange={setThreshold}
          disabled={isPending}
        />
      </div>

      {table.length > 0 && (
        <section className="mt-6 px-4">
          <button
            type="button"
            aria-expanded={stylesOpen}
            aria-controls="colours-and-decks"
            onClick={() => setStylesOpen((open) => !open)}
            className="flex min-h-11 w-full items-center gap-3 text-left"
          >
            <span className="eyebrow flex-1">Colours and decks</span>
            {!stylesOpen && (
              <span aria-hidden="true" className="flex gap-1">
                {table.map((seat) => (
                  <span
                    key={seat.id}
                    className="h-4 w-3 rounded-[3px]"
                    style={{ backgroundColor: colors[seat.id] }}
                  />
                ))}
              </span>
            )}
            <ChevronDown
              aria-hidden
              className={cn(
                "h-4 w-4 text-textMuted transition-transform duration-200",
                stylesOpen && "rotate-180",
              )}
            />
          </button>
          {stylesOpen && (
            <fieldset
              id="colours-and-decks"
              disabled={isPending}
              className="mt-1 overflow-hidden rounded-2xl border-[1.5px] border-borderWarm bg-white"
            >
              <legend className="sr-only">Colours and decks</legend>
              {table.map((seat) => (
                <div
                  key={seat.id}
                  className="border-t border-borderSoft px-3.5 py-3 first:border-t-0"
                >
                  <div className="mb-2.5 flex items-center gap-2.5">
                    <PlayerMark
                      name={seat.name}
                      color={colors[seat.id] ?? ACCENT_COLORS[0].value}
                      label={marks[seat.id]}
                      size="sm"
                    />
                    <span className="text-[15px] font-bold text-brandAccent">
                      {seat.name}
                    </span>
                  </div>
                  <ColorPicker
                    value={colors[seat.id] ?? null}
                    onChange={(color) => {
                      setPickedColors(
                        resolveColorCascade(colors, seat.id, color),
                      );
                      if (seat.isCurrentUser) setOwnColorPick(color);
                    }}
                    usedColors={table
                      .filter((other) => other.id !== seat.id)
                      .map((other) => colors[other.id])}
                    allowTakenColors
                  />
                  <div className="mt-2.5">
                    <DeckPicker
                      playerName={seat.name}
                      value={deckFor(seat) ?? null}
                      onChange={(deck) =>
                        setPickedDecks((current) => ({
                          ...current,
                          [seat.id]: deck,
                        }))
                      }
                    />
                  </div>
                  {seat.isCurrentUser && (
                    <label className="mt-2.5 flex min-h-9 items-center gap-2">
                      <input
                        type="checkbox"
                        checked={saveAsDefault}
                        onChange={(event) =>
                          setSaveAsDefault(event.target.checked)
                        }
                        className="h-4 w-4 rounded accent-[#290806]"
                      />
                      <span className="text-xs text-textMuted">
                        Keep my changes as my usual colour and deck
                      </span>
                    </label>
                  )}
                </div>
              ))}
            </fieldset>
          )}
        </section>
      )}

      {/* The action stays at the foot of the screen on a short page. */}
      <div className="min-h-6 flex-1" />
      <StickyAction
        className="mt-0"
        notice={
          error && (
            <p role="alert" className="mb-2 text-sm text-loss">
              {error}
            </p>
          )
        }
      >
        <button
          type="button"
          onClick={start}
          disabled={!ready || isPending}
          className="ink-key flex min-h-14 w-full items-center justify-center rounded-[14px] px-4 text-[17px] font-bold"
        >
          {isPending
            ? "Starting…"
            : table.length < 2
              ? "Pick at least 2 players"
              : `Start game · ${table.length} players`}
        </button>
      </StickyAction>
    </div>
  );
}
