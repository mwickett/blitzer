import { cn } from "@/lib/utils";

const SIZES = {
  sm: "h-[30px] w-[22px] rounded-[5px] text-sm",
  md: "h-[42px] w-[30px] rounded-md text-[19px]",
  lg: "h-[60px] w-[44px] rounded-lg text-[26px]",
} as const;

/**
 * A player's marker: a small playing card in their colour carrying their
 * initial. It is decoration next to the visible name, so it stays out of the
 * accessibility tree.
 */
export function PlayerMark({
  name,
  color,
  size = "md",
  className,
}: {
  name: string;
  color: string;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const initial = Array.from(name.trim())[0]?.toUpperCase() ?? "";
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 -rotate-[4deg] items-center justify-center font-display font-bold leading-none text-[#fff7ea] shadow-[0_1px_0_rgb(41_8_6/0.25)]",
        SIZES[size],
        className,
      )}
      style={{ backgroundColor: color }}
    >
      {initial}
    </span>
  );
}
