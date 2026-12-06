import { type ReactNode, type Ref } from "react";
import { cn } from "@/lib/utils";
import { PlayerMark } from "../PlayerMark";
import { type PlayerWithScore } from "../types";

/** The frame every chart shares, so a row of them lines up at one height. */
export function ChartCard({
  title,
  subtitle,
  children,
  className,
  ref,
}: {
  title: string;
  subtitle?: ReactNode;
  children?: ReactNode;
  className?: string;
  ref?: Ref<HTMLDivElement>;
}) {
  return (
    <div
      ref={ref}
      className={cn(
        "flex h-full flex-col rounded-2xl border-[1.5px] border-borderWarm bg-white p-4",
        className,
      )}
    >
      <div className="font-display text-lg font-bold leading-tight text-brandAccent">
        {title}
      </div>
      {subtitle ? (
        <div className="mt-0.5 text-[13px] leading-snug text-textMuted">
          {subtitle}
        </div>
      ) : null}
      {children ? <div className="mt-3 flex flex-1 flex-col">{children}</div> : null}
    </div>
  );
}

/**
 * A chart row's label: the player's card, which fits where a long name
 * would be cut off. The name follows for screen readers.
 */
export function ChartRowLabel({ player }: { player: PlayerWithScore }) {
  return (
    <>
      <PlayerMark
        name={player.name}
        color={player.color}
        label={player.mark}
        size="sm"
      />
      <span className="sr-only">{player.name}</span>
    </>
  );
}

/** "R1 R2 R3" above a grid of per-round cells. */
export function RoundColumns({ count }: { count: number }) {
  return (
    <div className="mb-1.5 flex items-center gap-2">
      <div className="w-[22px] shrink-0" aria-hidden="true" />
      <div className="flex flex-1 gap-1">
        {Array.from({ length: count }, (_, i) => (
          <div
            key={i}
            className="flex-1 text-center text-[11px] font-bold text-textMuted"
          >
            R{i + 1}
          </div>
        ))}
      </div>
    </div>
  );
}
