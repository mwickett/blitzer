import { type RoundScoreValues, type ScoreValidation } from "./schema";

// The round rules below are proved with LemmaScript, which reads plain
// constants rather than fields of GAME_RULES.
const MIN_CARDS_FOR_BLITZ = 4;
// Each player's deck. Cards still in the Blitz pile were never played, so
// Blitz left plus cards played can't exceed it.
const DECK_SIZE = 40;

// Game constants
export const GAME_RULES = {
  MIN_CARDS_FOR_BLITZ,
  POINTS_TO_WIN: 75,
  BLITZ_PENALTY_MULTIPLIER: 2,
  MAX_BLITZ_PILE: 10,
  MAX_CARDS_PLAYED: 40,
  DECK_SIZE,
  // Bounds for a round total typed in "Do math" mode, derived from the
  // breakdown limits: a full Blitz pile and no cards played, or 40 cards.
  MIN_ROUND_SCORE: -20,
  MAX_ROUND_SCORE: 40,
  // Dutch Blitz expansion packs seat eight. Past six the accent palette
  // repeats (see assignColorsToPlayers), which is accepted rather than a
  // reason to cap lower. Applies to every game, pickup or Circle.
  MAX_PLAYERS: 8,
} as const;

// Game error messages
export const ERROR_MESSAGES = {
  NO_BLITZ: "At least one player must blitz (have 0 cards remaining)",
  INVALID_BLITZ: "Players who blitz must play at least 4 cards",
  TOO_MANY_CARDS: "Blitz left plus cards played can't be more than 40",
} as const;

export type RoundRuleViolation = keyof typeof ERROR_MESSAGES;

/** One player's card round, as the round rules see it. */
export interface CardCount {
  blitzPileRemaining: number;
  totalCardsPlayed: number;
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

/**
 * The first round rule a card round breaks, or null when it's possible.
 * Proved in gameRules.dfy (LemmaScript): null exactly when someone blitzed,
 * every blitzer played at least 4 cards, and nobody used more than 40 cards.
 */
//@ verify
//@ ensures \result === null <==> (exists(i: nat, i < scores.length && scores[i].blitzPileRemaining === 0) && forall(i: nat, i < scores.length && scores[i].blitzPileRemaining === 0 ==> scores[i].totalCardsPlayed >= 4) && forall(i: nat, i < scores.length ==> scores[i].blitzPileRemaining + scores[i].totalCardsPlayed <= 40))
export function findRoundRuleViolation(
  scores: CardCount[],
): RoundRuleViolation | null {
  if (!scores.some((score) => score.blitzPileRemaining === 0)) {
    return "NO_BLITZ";
  }
  if (
    scores.some(
      (score) =>
        score.blitzPileRemaining === 0 &&
        score.totalCardsPlayed < MIN_CARDS_FOR_BLITZ,
    )
  ) {
    return "INVALID_BLITZ";
  }
  if (
    scores.some(
      (score) =>
        score.blitzPileRemaining + score.totalCardsPlayed > DECK_SIZE,
    )
  ) {
    return "TOO_MANY_CARDS";
  }
  return null;
}

export function validateGameRules(scores: CardCount[]) {
  const violation = findRoundRuleViolation(scores);
  if (violation) throw new ValidationError(ERROR_MESSAGES[violation]);
  return true;
}

/** True when the round was entered as cards played plus Blitz pile left. */
export function hasBreakdown<T extends RoundScoreValues>(
  score: T,
): score is T & ScoreValidation {
  return score.blitzPileRemaining != null && score.totalCardsPlayed != null;
}

// Calculate score for a round: the typed total, or the breakdown formula.
export function calculateRoundScore(score: RoundScoreValues): number {
  if (score.typedScore != null) return score.typedScore;
  return (
    -((score.blitzPileRemaining ?? 0) * GAME_RULES.BLITZ_PENALTY_MULTIPLIER) +
    (score.totalCardsPlayed ?? 0)
  );
}

// Canonical SQL expression for a single-round score. Server queries
// interpolate this with Prisma.raw() instead of re-inlining the formula;
// it is derived from GAME_RULES so the SQL and TS forms cannot drift.
// (Plain string on purpose — this module is also imported client-side.)
// Typed totals ("Do math" mode) have a null breakdown, so COALESCE prefers
// them. Breakdown-only stats (blitzes, cards played) skip those rows because
// SQL comparisons and aggregates ignore nulls.
export const ROUND_SCORE_SQL = `COALESCE("typed_score", "totalCardsPlayed" - ("blitzPileRemaining" * ${GAME_RULES.BLITZ_PENALTY_MULTIPLIER}))`;

// Check if score meets winning threshold
export function isWinningScore(total: number, threshold: number = GAME_RULES.POINTS_TO_WIN): boolean {
  return total >= threshold;
}
