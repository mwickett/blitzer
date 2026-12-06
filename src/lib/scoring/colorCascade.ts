import { ACCENT_COLORS } from "./colors";

/**
 * Update a player's color and cascade-bump any displaced player.
 * Returns a new color map (does not mutate the input).
 *
 * The palette has a colour per seat, so colours stay unique: the displaced
 * player takes a free colour, or swaps to the chosen player's old colour
 * when every colour is in use.
 */
export function resolveColorCascade(
  currentColors: Record<string, string>,
  playerId: string,
  newColor: string
): Record<string, string> {
  const next = { ...currentColors };

  // Find who (if anyone) currently holds the new color
  const displacedEntry = Object.entries(next).find(
    ([id, c]) => id !== playerId && c === newColor
  );

  // Remember the outgoing color before overwriting
  const oldColor = next[playerId];

  // Assign the new color
  next[playerId] = newColor;

  // Bump the displaced player to the first available accent color.
  // If every colour is taken, swap to the one the current player freed.
  if (displacedEntry) {
    const usedColors = new Set(Object.values(next));
    const available = ACCENT_COLORS.find((c) => !usedColors.has(c.value));
    next[displacedEntry[0]] = available ? available.value : oldColor;
  }

  return next;
}
