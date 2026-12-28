"use client";

import { useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { SignInButton } from "@clerk/nextjs";
import { Plus, X } from "lucide-react";
import { usePostHog } from "posthog-js/react";
import { StickyAction } from "@/components/scoring/StickyAction";
import { PlayerMark } from "@/components/scoring/PlayerMark";
import { ACCENT_COLORS } from "@/lib/scoring/colors";
import { playerMarkLabels } from "@/lib/scoring/playerMarks";
import { looksLikeHost } from "@/lib/similarName";
import { GAME_RULES } from "@/lib/validation/gameRules";
import { HostHint, TargetPicker, isValidThreshold } from "./setupParts";

export interface PhoneTable {
  /** The host first. */
  names: string[];
  winThreshold: number;
}

interface Seat {
  id: number;
  name: string;
}

/** Setup for a game scored without an account: just names and a target. */
export function PhoneGameSetup({
  initial,
  onStart,
  children,
}: {
  initial?: PhoneTable;
  /** @throws {Error} with a message for the player. */
  onStart: (table: PhoneTable) => void;
  /** Shown under the table. */
  children?: ReactNode;
}) {
  const posthog = usePostHog();
  const [seats, setSeats] = useState<Seat[]>(() =>
    (initial?.names ?? ["", ""]).map((name, id) => ({ id, name })),
  );
  const [nextId, setNextId] = useState(seats.length);
  const [threshold, setThreshold] = useState(
    String(initial?.winThreshold ?? GAME_RULES.POINTS_TO_WIN),
  );
  const [error, setError] = useState("");
  const [warned] = useState(() => new Set<number>());

  const hostName = seats[0].name;
  const marks = playerMarkLabels(seats.map((seat) => seat.name));
  const thresholdValid =
    /^\d+$/.test(threshold) && isValidThreshold(Number(threshold));
  const everyoneNamed = seats.every((seat) => seat.name.trim());
  const isFull = seats.length >= GAME_RULES.MAX_PLAYERS;

  const addButton = useRef<HTMLButtonElement>(null);
  // The button tapped goes with its row, so focus moves to one that stays.
  const remove = (id: number) => {
    flushSync(() =>
      setSeats((current) => current.filter((seat) => seat.id !== id)),
    );
    addButton.current?.focus();
  };
  const inputs = useRef(new Map<number, HTMLInputElement>());
  const clearName = (id: number) => {
    setSeats((current) =>
      current.map((seat) => (seat.id === id ? { ...seat, name: "" } : seat)),
    );
    inputs.current.get(id)?.focus();
  };

  const addSeat = () => {
    setSeats((current) => [...current, { id: nextId, name: "" }]);
    setNextId(nextId + 1);
  };

  const countWarning = (seat: Seat) => {
    if (warned.has(seat.id) || !looksLikeHost(seat.name, [hostName])) return;
    warned.add(seat.id);
    try {
      posthog?.capture("similar_guest_name_warned");
    } catch {
      // Optional analytics must not interrupt setup.
    }
  };

  const start = () => {
    setError("");
    try {
      onStart({
        names: seats.map((seat) => seat.name.trim()),
        winThreshold: Number(threshold),
      });
      window.scrollTo(0, 0);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Unable to start the game.",
      );
    }
  };

  return (
    <div className="view-enter mx-auto flex w-full max-w-[560px] flex-1 flex-col pt-4">
      <h1 className="px-4 font-display text-[30px] font-bold leading-none tracking-[-0.02em] text-brandAccent">
        New game
      </h1>
      <p className="mt-3 px-4 text-sm leading-snug text-textBody">
        Score the whole table from this phone. You don&rsquo;t need an account.
      </p>

      <fieldset className="mt-6 min-w-0 px-4">
        <legend className="eyebrow flex w-full items-center justify-between">
          <span>Who&rsquo;s playing</span>
          <span aria-live="polite">
            {seats.length} of {GAME_RULES.MAX_PLAYERS} seats
          </span>
        </legend>
        {/* Analytics records no names from a game that is only on the phone. */}
        <ul className="ph-no-capture mt-2.5 overflow-hidden rounded-2xl border-[1.5px] border-borderWarm bg-white">
          {seats.map((seat, index) => {
            const isHost = index === 0;
            return (
              <li
                key={seat.id}
                className="border-t border-borderSoft px-3.5 py-2 first:border-t-0"
              >
                <div className="flex items-center gap-2">
                  <PlayerMark
                    name={seat.name}
                    label={marks[index] || (isHost ? "" : "?")}
                    color={ACCENT_COLORS[index % ACCENT_COLORS.length].value}
                  />
                  <input
                    ref={(input) => {
                      if (input) inputs.current.set(seat.id, input);
                      else inputs.current.delete(seat.id);
                    }}
                    aria-label={
                      isHost ? "Your name" : `Player ${index + 1} name`
                    }
                    placeholder={isHost ? "Your name" : `Player ${index + 1}`}
                    maxLength={50}
                    autoCapitalize="words"
                    autoComplete="off"
                    value={seat.name}
                    onBlur={() => !isHost && countWarning(seat)}
                    onChange={(event) => {
                      const name = event.target.value;
                      setSeats((current) =>
                        current.map((item) =>
                          item.id === seat.id ? { ...item, name } : item,
                        ),
                      );
                    }}
                    className="h-11 min-w-0 flex-1 bg-transparent px-1 text-base font-semibold text-brandAccent outline-hidden placeholder:font-normal placeholder:text-textMuted"
                  />
                  {isHost ? (
                    <span className="shrink-0 px-2 text-xs font-semibold text-textMuted">
                      You
                    </span>
                  ) : (
                    seats.length > 2 && (
                      <button
                        type="button"
                        aria-label={`Remove player ${index + 1}`}
                        onClick={() => remove(seat.id)}
                        className="press flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-textMuted active:bg-well"
                      >
                        <X aria-hidden className="h-4 w-4" />
                      </button>
                    )
                  )}
                </div>
                {!isHost && looksLikeHost(seat.name, [hostName]) && (
                  <HostHint
                    // The table keeps two seats, so the last guest is
                    // cleared for another name instead of removed.
                    action={
                      seats.length > 2
                        ? "Remove this player"
                        : "Enter someone else"
                    }
                    onRemove={() =>
                      seats.length > 2 ? remove(seat.id) : clearName(seat.id)
                    }
                  />
                )}
              </li>
            );
          })}
          <li className="border-t border-borderSoft">
            <button
              ref={addButton}
              type="button"
              disabled={isFull}
              onClick={addSeat}
              className="flex min-h-[52px] w-full items-center gap-2.5 px-3.5 text-left text-base font-semibold text-brandAccent active:bg-well disabled:opacity-40"
            >
              <Plus aria-hidden className="h-4 w-4 text-textMuted" />
              Add player
            </button>
          </li>
        </ul>
      </fieldset>

      <div className="mt-6 px-4">
        <TargetPicker value={threshold} onChange={setThreshold} />
      </div>

      {children}

      <p className="mt-6 px-4 text-center text-sm text-textMuted">
        Have an account?{" "}
        <SignInButton
          forceRedirectUrl="/games/new"
          signUpForceRedirectUrl="/games/new"
        >
          <button
            type="button"
            className="font-semibold underline underline-offset-4"
          >
            Sign in
          </button>
        </SignInButton>
        {" · "}
        <Link
          href="/join"
          className="font-semibold underline underline-offset-4"
        >
          Join with a code
        </Link>
      </p>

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
          disabled={!everyoneNamed || !thresholdValid}
          onClick={start}
          className="ink-key flex min-h-14 w-full items-center justify-center rounded-[14px] px-4 text-[17px] font-bold"
        >
          {everyoneNamed
            ? `Start game · ${seats.length} players`
            : "Name everyone to start"}
        </button>
      </StickyAction>
    </div>
  );
}
