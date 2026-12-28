import transformGameData, { type ScoredGame } from "@/lib/gameLogic";
import { ACCENT_COLORS, assignColorsToPlayers } from "@/lib/scoring/colors";
import { playerMarkLabels } from "@/lib/scoring/playerMarks";
import type { PlayerWithScore, RoundData } from "@/components/scoring/types";
import type { SaveRound } from "@/components/scoring/useScoringDraft";

/**
 * Games scored without an account. They live in this browser's storage and
 * nowhere else until the host signs up, when `claimPhoneGame` copies them to
 * the server under the same id.
 */

export interface PhonePlayer {
  id: string;
  name: string;
  isHost: boolean;
}

export type PhoneRound = RoundData & { savedAt: string };

export interface PhoneGame {
  id: string;
  startedAt: string;
  endedAt?: string;
  winThreshold: number;
  players: PhonePlayer[];
  /** Every player is scored by `guestId`; nobody has a user id yet. */
  rounds: PhoneRound[];
}

export interface PhoneGames {
  version: 1;
  /** The game on the table; the others wait to be saved to an account. */
  activeId: string | null;
  games: PhoneGame[];
}

const STORAGE_KEY = "blitzer:phone-games";
/** A long night of unsaved games, and a bound on what storage holds. */
const MAX_GAMES = 20;
const NONE: PhoneGames = { version: 1, activeId: null, games: [] };

const STORAGE_REFUSED =
  "This browser won't let Blitzer keep a game. Make a free account to keep score.";

let cachedText: string | null = null;
let cached: PhoneGames = NONE;
const listeners = new Set<() => void>();

function isPhoneGames(value: unknown): value is PhoneGames {
  const data = value as PhoneGames | null;
  return (
    data?.version === 1 &&
    Array.isArray(data.games) &&
    data.games.every(
      (game) =>
        typeof game?.id === "string" &&
        typeof game.winThreshold === "number" &&
        Array.isArray(game.players) &&
        Array.isArray(game.rounds) &&
        game.rounds.every((round) => Array.isArray(round?.scores)),
    )
  );
}

/** The stored games. The same object until storage changes. */
export function readPhoneGames(): PhoneGames {
  let text: string | null = null;
  try {
    text = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage is blocked, so nothing can have been kept.
  }
  if (text === cachedText) return cached;
  cachedText = text;
  cached = NONE;
  try {
    const parsed: unknown = text ? JSON.parse(text) : null;
    if (isPhoneGames(parsed)) cached = parsed;
  } catch {
    // Unreadable text is the same as no games.
  }
  return cached;
}

export const serverPhoneGames = () => NONE;

export function subscribePhoneGames(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** @throws {Error} with a message for the player, when storage refuses. */
function write(next: PhoneGames) {
  try {
    if (next.games.length)
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    throw new Error(STORAGE_REFUSED);
  }
  for (const listener of listeners) listener();
}

/** @throws {Error} with a message for the player, when storage refuses. */
export function startPhoneGame(input: {
  winThreshold: number;
  /** The host first. */
  names: string[];
}): PhoneGame {
  const game: PhoneGame = {
    id: crypto.randomUUID(),
    startedAt: new Date().toISOString(),
    winThreshold: input.winThreshold,
    players: input.names.map((name, index) => ({
      id: crypto.randomUUID(),
      name: name.trim(),
      isHost: index === 0,
    })),
    rounds: [],
  };
  const { games } = readPhoneGames();
  write({
    version: 1,
    activeId: game.id,
    games: [...games, game].slice(-MAX_GAMES),
  });
  return game;
}

export function removePhoneGame(id: string) {
  const { games, activeId } = readPhoneGames();
  write({
    version: 1,
    activeId: activeId === id ? null : activeId,
    games: games.filter((game) => game.id !== id),
  });
}

/** Clears the table for another game; this one stays to be saved. */
export function setAsidePhoneGame() {
  write({ ...readPhoneGames(), activeId: null });
}

function scoredGame(game: PhoneGame): ScoredGame {
  return {
    isFinished: !!game.endedAt,
    winThreshold: game.winThreshold,
    players: game.players.map((player) => ({
      id: player.id,
      userId: null,
      guestId: player.id,
      accentColor: null,
      user: null,
      guestUser: { name: player.name },
    })),
    rounds: game.rounds.map((round, index) => ({
      round: index + 1,
      scores: round.scores.map((score) => ({
        userId: null,
        guestId: score.guestId ?? null,
        blitzPileRemaining: score.blitzPileRemaining,
        totalCardsPlayed: score.totalCardsPlayed,
        typedScore: score.typedScore ?? null,
      })),
    })),
  };
}

/** What the scoring screens need, worked out as the game page does it. */
export function phoneGameView(game: PhoneGame): {
  players: PlayerWithScore[];
  winnerId: string | undefined;
} {
  const standings = transformGameData(scoredGame(game));
  const colors = assignColorsToPlayers(
    game.players.map((player) => ({ id: player.id, resolvedColor: null })),
  );
  const marks = playerMarkLabels(standings.map((player) => player.username));
  return {
    players: standings.map((player, index) => ({
      id: player.id,
      guestId: player.id,
      name: player.username,
      isGuest: true,
      color: colors[player.id] ?? ACCENT_COLORS[0].value,
      mark: marks[index],
      score: player.total,
    })),
    winnerId: standings.find((player) => player.isWinner)?.id,
  };
}

const refused = (reason: string, message: string) => ({
  ok: false as const,
  reason,
  message,
});

/**
 * Keeps a round on the phone under the rules `writeRound` applies on the
 * server. Reads storage afresh, so a second tab can't overwrite the first.
 */
export const savePhoneRound: SaveRound = async (
  gameId,
  { round, roundNumber, scores },
) => {
  const stored = readPhoneGames();
  const game = stored.games.find((candidate) => candidate.id === gameId);
  if (!game)
    return refused("game_missing", "This game is no longer on this phone.");

  const kept = scores.map((score) => ({
    guestId: score.guestId,
    blitzPileRemaining: score.blitzPileRemaining ?? null,
    totalCardsPlayed: score.totalCardsPlayed ?? null,
    typedScore: score.typedScore ?? null,
  }));
  let saved: PhoneRound;
  let rounds: PhoneRound[];
  if (round) {
    const current = game.rounds.find((candidate) => candidate.id === round.id);
    if (!current || current.revision !== round.revision)
      return refused(
        "round_conflict",
        "This round changed while you were editing. Review the latest scores before saving again.",
      );
    saved = { ...current, revision: current.revision + 1, scores: kept };
    rounds = game.rounds.map((candidate) =>
      candidate.id === saved.id ? saved : candidate,
    );
  } else {
    if (game.endedAt || roundNumber !== game.rounds.length + 1)
      return refused(
        "round_conflict",
        `Round ${roundNumber} was already recorded in another tab.`,
      );
    saved = {
      id: crypto.randomUUID(),
      revision: 0,
      savedAt: new Date().toISOString(),
      scores: kept,
    };
    rounds = [...game.rounds, saved];
  }

  const next: PhoneGame = { ...game, rounds };
  next.endedAt = phoneGameView(next).winnerId
    ? (game.endedAt ?? new Date().toISOString())
    : undefined;
  write({
    ...stored,
    games: stored.games.map((candidate) =>
      candidate.id === gameId ? next : candidate,
    ),
  });
  return { ok: true, round: saved };
};
