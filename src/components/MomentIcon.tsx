import {
  Bomb,
  Camera,
  CloudRain,
  Flame,
  Handshake,
  HeartCrack,
  Rocket,
  Shuffle,
  Smile,
  Spade,
  Sparkles,
  Swords,
  Target,
  Tornado,
  TrainFront,
  TrendingDown,
  TrendingUp,
  Trophy,
  Undo2,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Highlights, named moments and badges name their picture with an emoji,
 * which emails and plain-text recaps still use. On screen the same moment
 * is a drawn icon stamped on a small disc, so it matches the rest of the
 * app on every phone.
 */
const ICONS: Record<string, LucideIcon> = {
  "🌪️": Tornado,
  "↩️": Undo2,
  "🧨": Bomb,
  "🕳️": TrendingDown,
  "🚂": TrainFront,
  "🔄": TrendingUp,
  "🔀": Shuffle,
  "📸": Camera,
  "🎯": Target,
  "⚡": Zap,
  "🏆": Trophy,
  "🃏": Spade,
  "✨": Sparkles,
  "💔": HeartCrack,
  "🔥": Flame,
  "🌧️": CloudRain,
  "🎢": TrendingUp,
  "😈": Swords,
  "😇": Smile,
  "😅": Camera,
  "🚀": Rocket,
  "🤝": Handshake,
};

const SIZES = {
  sm: ["h-7 w-7", "h-3.5 w-3.5"],
  md: ["h-9 w-9", "h-[18px] w-[18px]"],
  lg: ["h-12 w-12", "h-6 w-6"],
} as const;

export function MomentIcon({
  icon,
  size = "md",
  tone = "ink",
  className,
}: {
  icon: string;
  size?: keyof typeof SIZES;
  /** "ink" for something earned or that happened, "muted" for not yet. */
  tone?: "ink" | "muted" | "cream";
  className?: string;
}) {
  const Icon = ICONS[icon];
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full",
        SIZES[size][0],
        tone === "ink" && "bg-brandAccent text-brand",
        tone === "muted" && "bg-well text-[#b39c7d]",
        tone === "cream" && "bg-well text-brandAccent",
        className,
      )}
    >
      {Icon ? (
        <Icon className={SIZES[size][1]} strokeWidth={2.25} />
      ) : (
        <span className="text-sm leading-none">{icon}</span>
      )}
    </span>
  );
}
