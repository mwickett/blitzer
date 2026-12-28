import transformGameData, { type ScoredGame } from "@/lib/gameLogic";
import { ACCENT_COLORS, assignColorsToPlayers } from "@/lib/scoring/colors";
import { playerMarkLabels } from "@/lib/scoring/playerMarks";
import { MAX_PHONE_ROUNDS } from "@/lib/validation/limits";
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

const isPoints = (value: unknown) => value == null || typeof value === "number";

/** Enough that the screens can draw it; the account save checks the rest. */
function isPhoneGame(value: unknown): value is PhoneGame {
  const game = value as PhoneGame | null;
  return (
    typeof game?.id === "string" &&
    typeof game.winThreshold === "number" &&
    Array.isArray(game.players) &&
    game.players.length >= 2 &&
    game.players.every(
      (player) =>
        typeof player?.id === "string" && typeof player.name === "string",
    ) &&
    Array.isArray(game.rounds) &&
    game.rounds.every(
      (round) =>
        typeof round?.id === "string" &&
        typeof round.revision === "number" &&
        Array.isArray(round.scores) &&
        round.scores.every(
          (score) =>
            typeof score?.guestId === "string" &&
            isPoints(score.blitzPileRemaining) &&
            isPoints(score.totalCardsPlayed) &&
            isPoints(score.typedScore),
        ),
    )
  );
}

/** Drops a game that can't be drawn, so it can't take the others with it. */
function parsePhoneGames(text: string): PhoneGames {
  const data = JSON.parse(text) as PhoneGames | null;
  if (data?.version !== 1 || !Array.isArray(data.games)) return NONE;
  return {
    version: 1,
    activeId: typeof data.activeId === "string" ? data.activeId : null,
    games: data.games.filter(isPhoneGame),
  };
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
    if (text) cached = parsePhoneGames(text);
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

/**
 * With `saved`, the copy that reached the account, the game goes only if it
 * is still that copy: another tab may have added a round while it was sent.
 * Answers false when that kept it.
 *
 * @throws {Error} with a message for the player, when storage refuses.
 */
export function removePhoneGame(id: string, saved?: PhoneGame): boolean {
  const { games, activeId } = readPhoneGames();
  const current = games.find((game) => game.id === id);
  if (saved && current && JSON.stringify(current) !== JSON.stringify(saved))
    return false;
  write({
    version: 1,
    activeId: activeId === id ? null : activeId,
    games: games.filter((game) => game.id !== id),
  });
  return true;
}

/** Clears the table for another game; this one stays to be saved. */
export function setAsidePhoneGame() {
  write({ ...readPhoneGames(), activeId: null });
}

const SAVE_REQUEST_KEY = "blitzer:save-phone-game";
/** Long enough to sign up. */
const SAVE_REQUEST_MS = 30 * 60_000;

/**
 * Remembers, in this tab, which game "Save this game" was tapped on, so only
 * that one is saved without asking after sign-up. `token` also travels in the
 * address sign-up returns to: whoever signs in by another way has no token,
 * and is asked.
 */
export function requestPhoneGameSave(id: string, token: string) {
  try {
    window.sessionStorage.setItem(
      SAVE_REQUEST_KEY,
      JSON.stringify({ id, token, at: Date.now() }),
    );
  } catch {
    // Without it, the player is asked about the game instead.
  }
}

/** The game `token` was made for, if it is still here. It answers only once. */
export function takePhoneGameSave(token: string): PhoneGame | undefined {
  try {
    const text = window.sessionStorage.getItem(SAVE_REQUEST_KEY);
    window.sessionStorage.removeItem(SAVE_REQUEST_KEY);
    const request = JSON.parse(text ?? "null") as {
      id: string;
      token: string;
      at: number;
    } | null;
    if (request?.token !== token) return;
    const age = Date.now() - request.at;
    if (!(age >= 0 && age < SAVE_REQUEST_MS)) return;
    return readPhoneGames().games.find((game) => game.id === request.id);
  } catch {
    return undefined;
  }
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
    if (game.endedAt)
      return refused("game_finished", "This game finished in another tab.");
    if (game.rounds.length >= MAX_PHONE_ROUNDS)
      return refused(
        "too_many_rounds",
        `A game on this phone holds ${MAX_PHONE_ROUNDS} rounds. Save it to an account to keep going.`,
      );
    if (roundNumber !== game.rounds.length + 1)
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
