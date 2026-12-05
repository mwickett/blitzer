import type { BadgeGame } from "@/lib/scoring/badges";

/**
 * One finished game seen from one player's seat. Every stat in lib/stats
 * starts from these lines, so the numbers agree wherever they are shown.
 */
export interface PlayerGameLine {
  gameId: string;
  /** ISO timestamp. */
  finishedAt: string;
  seats: number;
  /** 1 for the winner; ties for second place share the better place. */
  place: number;
  /** null when the game finished without a recorded winner. */
  won: boolean | null;
  total: number;
  /** Final total minus the best opponent's. Positive means ahead of everyone. */
  margin: number;
  /** Largest deficit to the leading opponent after any round, 0 if never behind. */
  maxDeficit: number;
  deltas: number[];
  /** Blitz pile left per round; null for typed round totals. */
  blitzPiles: (number | null)[];
}

const finalTotal = (game: BadgeGame, id: string) =>
  game.scoresByRound[id]?.at(-1) ?? 0;

/** The player's finished games, newest first. Games without their seat are skipped. */
export function toPlayerGameLines(
  games: BadgeGame[],
  playerId: string,
): PlayerGameLine[] {
  const lines: PlayerGameLine[] = [];
  for (const game of games) {
    if (!game.players.some((p) => p.id === playerId)) continue;
    const total = finalTotal(game, playerId);
    const others = game.players.filter((p) => p.id !== playerId);
    const bestOther = others.length
      ? Math.max(...others.map((p) => finalTotal(game, p.id)))
      : total;

    let place = 1 + others.filter((p) => finalTotal(game, p.id) > total).length;
    // The recorded winner breaks ties at the top.
    if (game.winnerId && game.winnerId !== playerId && place === 1) place = 2;

    const mine = game.scoresByRound[playerId] ?? [];
    let maxDeficit = 0;
    mine.forEach((score, round) => {
      const leader = Math.max(
        ...others.map((p) => game.scoresByRound[p.id]?.[round] ?? 0),
      );
      maxDeficit = Math.max(maxDeficit, leader - score);
    });

    lines.push({
      gameId: game.gameId,
      finishedAt: game.finishedAt,
      seats: game.players.length,
      place,
      won: game.winnerId === null ? null : game.winnerId === playerId,
      total,
      margin: total - bestOther,
      maxDeficit,
      deltas: game.deltasByRound[playerId] ?? [],
      blitzPiles: game.blitzByRound[playerId] ?? [],
    });
  }
  return lines.sort(
    (a, b) =>
      b.finishedAt.localeCompare(a.finishedAt) || b.gameId.localeCompare(a.gameId),
  );
}

/** "1 game", "2 games". */
export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function percent(fraction: number): string {
  return `${Math.round(fraction * 100)} percent`;
}

export function ordinal(place: number): string {
  const mod100 = place % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${place}th`;
  return `${place}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[place % 10] ?? "th"}`;
}
