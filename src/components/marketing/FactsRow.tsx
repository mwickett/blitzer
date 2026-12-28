import { cn } from "@/lib/utils";
import { GAME_RULES } from "@/lib/validation/gameRules";

/**
 * Each fact must stay true of the product: the player cap comes from
 * GAME_RULES, guests are added by the host, recorded rounds stay editable
 * after a game ends, and every finished game
 * saved to an account has a public link.
 */
export const FACTS = [
  "Free",
  `Up to ${GAME_RULES.MAX_PLAYERS} players`,
  "Guests welcome",
  "Fix any score",
  "Share saved games with a link",
];

export function FactsRow({ className }: { className?: string }) {
  return (
    <ul
      className={cn(
        "flex flex-wrap gap-x-2 gap-y-1 text-sm font-semibold text-textMuted",
        className,
      )}
    >
      {FACTS.map((fact) => (
        <li
          key={fact}
          className="after:ml-2 after:content-['·'] last:after:content-none"
        >
          {fact}
        </li>
      ))}
    </ul>
  );
}
