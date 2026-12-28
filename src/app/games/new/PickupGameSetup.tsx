"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useUser } from "@clerk/nextjs";
import { Plus, X } from "lucide-react";
import { usePostHog } from "posthog-js/react";
import { createPickupGame } from "@/server/mutations/lobbies";
import { MAX_PICKUP_PLAYERS } from "@/lib/lobbies";
import { ACCENT_COLORS } from "@/lib/scoring/colors";
import { looksLikeHost } from "@/lib/similarName";
import { PlayerMark } from "@/components/scoring/PlayerMark";
import { StickyAction } from "@/components/scoring/StickyAction";
import type { PickupHost } from "@/server/queries/preferences";
import { GameKindToggle, TargetPicker, isValidThreshold } from "./setupParts";

interface GuestDraft {
  id: string;
  name: string;
}

function createGuestDraft(): GuestDraft {
  return { id: crypto.randomUUID(), name: "" };
}

export function PickupGameSetup({
  hasCircle = false,
  host = null,
}: {
  hasCircle?: boolean;
  host?: PickupHost | null;
}) {
  const router = useRouter();
  const posthog = usePostHog();
  const { user } = useUser();
  const hostName = host?.username ?? user?.username ?? "You";
  const hostNames = [
    host?.username,
    user?.username,
    user?.firstName,
    user?.fullName,
  ];
  const [warnedGuests] = useState(() => new Set<string>());
  const [isPending, startTransition] = useTransition();
  // Held as text so clearing the field shows an empty input rather than the 0
  // that Number("") would produce.
  const [threshold, setThreshold] = useState("75");
  const [guests, setGuests] = useState<GuestDraft[]>([]);
  const [error, setError] = useState("");

  const parsedThreshold = Number(threshold);
  const thresholdValid =
    /^\d+$/.test(threshold) && isValidThreshold(parsedThreshold);
  const hasBlankGuest = guests.some((guest) => !guest.name.trim());
  // The host takes one of the seats.
  const seatsLeft = MAX_PICKUP_PLAYERS - 1 - guests.length;

  const removeGuest = (id: string) =>
    setGuests((currentGuests) =>
      currentGuests.filter((item) => item.id !== id),
    );

  // Counted once per row, when the host has finished typing the name.
  const countWarning = (guest: GuestDraft) => {
    if (warnedGuests.has(guest.id) || !looksLikeHost(guest.name, hostNames))
      return;
    warnedGuests.add(guest.id);
    try {
      posthog?.capture("similar_guest_name_warned");
    } catch {
      // Optional analytics must not interrupt setup.
    }
  };

  const createLobby = () =>
    startTransition(async () => {
      setError("");
      try {
        const result = await createPickupGame({
          winThreshold: parsedThreshold,
          guestNames: guests.map((guest) => guest.name),
        });
        if (!result.ok) {
          setError(result.message);
          return;
        }
        router.push(`/games/${result.gameId}/lobby`);
      } catch (cause) {
        setError(
          cause instanceof Error ? cause.message : "Unable to create the lobby",
        );
      }
    });

  return (
    <div className="view-enter mx-auto flex w-full max-w-[560px] flex-1 flex-col pt-4">
      <div className="flex items-center justify-between gap-3 px-4">
        <h1 className="font-display text-[30px] font-bold leading-none tracking-[-0.02em] text-brandAccent">
          New game
        </h1>
        <GameKindToggle kind="pickup" hasCircle={hasCircle} />
      </div>
      <p className="mt-3 px-4 text-sm leading-snug text-textBody">
        A pickup game opens a lobby. Players with a Blitzer account scan its
        code to sit down, with no shared Circle needed.
      </p>

      <div className="mt-6 px-4">
        <TargetPicker
          value={threshold}
          onChange={setThreshold}
          disabled={isPending}
        />
      </div>

      <fieldset disabled={isPending} className="mt-6 min-w-0 px-4">
        <legend className="eyebrow flex w-full items-center justify-between">
          <span>Who&rsquo;s playing</span>
          <span>
            Room for {seatsLeft} more {seatsLeft === 1 ? "seat" : "seats"}
          </span>
        </legend>
        <p className="mt-2 text-xs leading-snug text-textMuted">
          You&rsquo;re already in. Add guests who won&rsquo;t join with their
          own account; everyone else can scan in.
        </p>
        <ul className="mt-2.5 overflow-hidden rounded-2xl border-[1.5px] border-borderWarm bg-white">
          <li className="flex min-h-[58px] items-center gap-3 px-3.5 py-2">
            <PlayerMark
              name={hostName}
              color={host?.accentColor ?? ACCENT_COLORS[0].value}
            />
            <span className="min-w-0 flex-1">
              <span className="block text-base font-bold leading-tight text-brandAccent [overflow-wrap:anywhere]">
                {hostName}
              </span>
              {hostName !== "You" && (
                <span className="block text-xs leading-tight text-textMuted">
                  You
                </span>
              )}
            </span>
          </li>
          {guests.map((guest, index) => (
            <li
              key={guest.id}
              className="border-t border-borderSoft px-3.5 py-2"
            >
              <div className="flex items-center gap-2">
                <input
                  aria-label={`Guest ${index + 1} name`}
                  placeholder="Guest name"
                  maxLength={50}
                  autoCapitalize="words"
                  autoComplete="off"
                  value={guest.name}
                  onBlur={() => countWarning(guest)}
                  onChange={(event) =>
                    setGuests((currentGuests) =>
                      currentGuests.map((item) =>
                        item.id === guest.id
                          ? { ...item, name: event.target.value }
                          : item,
                      ),
                    )
                  }
                  className="h-11 min-w-0 flex-1 bg-transparent px-1 text-base font-semibold text-brandAccent outline-hidden placeholder:font-normal placeholder:text-textMuted"
                />
                <button
                  type="button"
                  aria-label="Remove guest"
                  onClick={() => removeGuest(guest.id)}
                  className="press flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-textMuted active:bg-well"
                >
                  <X aria-hidden className="h-4 w-4" />
                </button>
              </div>
              {looksLikeHost(guest.name, hostNames) && (
                <p
                  role="status"
                  className="px-1 pb-1.5 text-[13px] leading-snug text-textBody"
                >
                  Is this you? You&rsquo;re already in the game.{" "}
                  <button
                    type="button"
                    onClick={() => removeGuest(guest.id)}
                    className="font-semibold text-brandAccent underline underline-offset-4"
                  >
                    Remove this guest
                  </button>
                </p>
              )}
            </li>
          ))}
          <li className="border-t border-borderSoft">
            <button
              type="button"
              disabled={seatsLeft <= 0}
              onClick={() =>
                setGuests((currentGuests) => [
                  ...currentGuests,
                  createGuestDraft(),
                ])
              }
              className="flex min-h-[52px] w-full items-center gap-2.5 px-3.5 text-left text-base font-semibold text-brandAccent active:bg-well disabled:opacity-40"
            >
              <Plus aria-hidden className="h-4 w-4 text-textMuted" />
              Add guest
            </button>
          </li>
        </ul>
        {hasBlankGuest && (
          <p className="mt-2 text-xs text-loss">
            Name every guest, or remove the empty rows.
          </p>
        )}
      </fieldset>

      <p className="mt-6 px-4 text-center text-sm text-textMuted">
        <Link
          href="/join"
          className="font-semibold underline underline-offset-4"
        >
          Have a lobby code? Join a game
        </Link>
      </p>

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
          className="ink-key flex min-h-14 w-full items-center justify-center rounded-[14px] px-4 text-[17px] font-bold"
          disabled={isPending || !thresholdValid || hasBlankGuest}
          onClick={createLobby}
        >
          {isPending ? "Creating lobby…" : "Create lobby"}
        </button>
      </StickyAction>
    </div>
  );
}
