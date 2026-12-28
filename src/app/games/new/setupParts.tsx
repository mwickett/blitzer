"use client";

import Link from "next/link";
import { useState } from "react";
import { cn } from "@/lib/utils";

export const THRESHOLD_PRESETS = [50, 75, 100] as const;
export const MIN_THRESHOLD = 25;
export const MAX_THRESHOLD = 200;

export const isValidThreshold = (value: number) =>
  Number.isInteger(value) && value >= MIN_THRESHOLD && value <= MAX_THRESHOLD;

/** Circle game or pickup lobby: two links, so each has its own address. */
export function GameKindToggle({
  kind,
  hasCircle,
}: {
  kind: "circle" | "pickup";
  hasCircle: boolean;
}) {
  const options = [
    { kind: "circle" as const, label: "Circle", href: "/games/new?type=circle" },
    { kind: "pickup" as const, label: "Pickup", href: "/games/new?type=pickup" },
  ];
  return (
    <nav
      aria-label="Kind of game"
      className="inline-flex shrink-0 rounded-full bg-well p-[3px] text-[13px] font-semibold"
    >
      {options.map((option) =>
        option.kind === "circle" && !hasCircle ? null : (
          <Link
            key={option.kind}
            href={option.href}
            replace
            aria-current={kind === option.kind ? "page" : undefined}
            className={cn(
              "press flex min-h-9 items-center rounded-full px-3.5",
              kind === option.kind
                ? "bg-white text-brandAccent shadow-[0_1px_0_#dccbb0]"
                : "text-textMuted",
            )}
          >
            {option.label}
          </Link>
        ),
      )}
    </nav>
  );
}

/** Under a guest whose name looks like the host's own. Never blocks. */
export function HostHint({
  action = "Remove this guest",
  onRemove,
}: {
  action?: string;
  onRemove: () => void;
}) {
  return (
    <p
      role="status"
      className="px-1 text-[13px] leading-snug text-textBody"
    >
      Is this you? You&rsquo;re already in the game.{" "}
      <button
        type="button"
        onClick={onRemove}
        className="min-h-11 font-semibold text-brandAccent underline underline-offset-4"
      >
        {action}
      </button>
    </p>
  );
}

/** The score that ends the game: three usual targets, or any other. */
export function TargetPicker({
  value,
  onChange,
  disabled,
}: {
  /** Held as text so a cleared field stays empty while it is being typed. */
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const number = Number(value);
  const isPreset = (THRESHOLD_PRESETS as readonly number[]).includes(number);
  const [custom, setCustom] = useState(!isPreset);
  const valid = /^\d+$/.test(value) && isValidThreshold(number);
  const chip = (selected: boolean) =>
    cn(
      "press flex h-11 min-w-[58px] items-center justify-center rounded-xl border-[1.5px] px-3 text-[15px] font-bold",
      selected
        ? "border-brandAccent bg-brandAccent text-brand"
        : "border-borderWarm bg-white text-brandAccent",
    );
  return (
    <fieldset disabled={disabled}>
      <legend className="eyebrow">Playing to</legend>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        {THRESHOLD_PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            aria-pressed={!custom && number === preset}
            onClick={() => {
              setCustom(false);
              onChange(String(preset));
            }}
            className={chip(!custom && number === preset)}
          >
            <span className="figure text-lg">{preset}</span>
          </button>
        ))}
        <button
          type="button"
          aria-pressed={custom}
          onClick={() => setCustom(true)}
          className={chip(custom)}
        >
          Other
        </button>
        {custom && (
          <input
            aria-label="Points to win"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={3}
            value={value}
            onChange={(event) =>
              onChange(event.target.value.replace(/\D/g, ""))
            }
            className="figure h-11 w-[72px] rounded-xl border-[1.5px] border-borderWarm bg-white text-center text-lg text-brandAccent outline-hidden focus:border-brandAccent"
          />
        )}
      </div>
      {custom && !valid && (
        <p className="mt-2 text-xs text-loss">
          Enter a whole number between {MIN_THRESHOLD} and {MAX_THRESHOLD}.
        </p>
      )}
    </fieldset>
  );
}
