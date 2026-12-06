import { cn } from "@/lib/utils";

const SIZES = {
  sm: "h-[30px] w-[22px] rounded-[5px]",
  md: "h-[42px] w-[30px] rounded-md",
  lg: "h-[60px] w-[44px] rounded-lg",
} as const;

/** One letter fills the card; two letters ("Mi", "MW") step down to fit. */
const TEXT = {
  sm: ["text-sm", "text-[10px] tracking-[-0.04em]"],
  md: ["text-[19px]", "text-[13px] tracking-[-0.04em]"],
  lg: ["text-[26px]", "text-[19px] tracking-[-0.04em]"],
} as const;

/**
 * A player's marker: a small playing card in their colour carrying their
 * initial, or `label` when the game needs two letters to tell players apart
 * (see playerMarkLabels). With `imageUrl` the card shows their photo
 * instead. It is decoration next to the visible name, so it stays out of
 * the accessibility tree.
 */
export function PlayerMark({
  name,
  color,
  label,
  imageUrl,
  size = "md",
  className,
}: {
  name: string;
  color: string;
  label?: string;
  imageUrl?: string | null;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const text = label || (Array.from(name.trim())[0]?.toUpperCase() ?? "");
  const long = Array.from(text).length > 1;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 -rotate-[4deg] items-center justify-center overflow-hidden font-display font-bold leading-none text-[#fff7ea] shadow-[0_1px_0_rgb(41_8_6/0.25)]",
        SIZES[size],
        TEXT[size][long ? 1 : 0],
        className,
      )}
      style={{ backgroundColor: color }}
    >
      {imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl} alt="" className="h-full w-full object-cover" />
      ) : (
        text
      )}
    </span>
  );
}
