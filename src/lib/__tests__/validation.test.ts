import { describe, it, expect } from "@jest/globals";
import {
  validateGameRules,
  ValidationError,
  calculateRoundScore,
  isWinningScore,
  GAME_RULES,
  ROUND_SCORE_SQL,
} from "../validation/gameRules";
import { submittedScoresSchema } from "../validation/submissions";

// Test data helpers
const createValidScore = (
  blitzPileRemaining: number,
  totalCardsPlayed: number
) => ({
  userId: "test-user-1",
  username: "Test User",
  roundNumber: 1,
  blitzPileRemaining,
  totalCardsPlayed,
  touched: {
    totalCardsPlayed: true,
  },
});

const createValidScores = (
  scores: { blitzPile: number; cardsPlayed: number }[]
) =>
  scores.map((score, index) =>
    createValidScore(score.blitzPile, score.cardsPlayed)
  );

describe("Game Rules", () => {
  describe("Score Validation", () => {
    it("should require at least one player to blitz", () => {
      const noBlitzScores = createValidScores([
        { blitzPile: 1, cardsPlayed: 10 },
        { blitzPile: 2, cardsPlayed: 15 },
      ]);

      expect(() => validateGameRules(noBlitzScores)).toThrow(
        "At least one player must blitz"
      );
    });

    it("should require blitzed players to play minimum cards", () => {
      const invalidBlitzScores = createValidScores([
        { blitzPile: 0, cardsPlayed: 3 }, // Invalid: Blitzed but not enough cards
        { blitzPile: 5, cardsPlayed: 10 }, // Valid non-blitz score
      ]);

      expect(() => validateGameRules(invalidBlitzScores)).toThrow(
        "Players who blitz must play at least 4 cards"
      );
    });

    it("should allow valid game scenarios", () => {
      const validGameScores = createValidScores([
        { blitzPile: 0, cardsPlayed: 15 }, // Valid blitz with enough cards
        { blitzPile: 5, cardsPlayed: 10 }, // Valid non-blitz score
      ]);

      expect(() => validateGameRules(validGameScores)).not.toThrow();
    });

    it("should handle edge cases", () => {
      const edgeCaseScores = createValidScores([
        { blitzPile: 0, cardsPlayed: 4 }, // Minimum valid blitz
        { blitzPile: 0, cardsPlayed: 40 }, // Maximum cards played
        { blitzPile: 10, cardsPlayed: 0 }, // No cards played
      ]);

      expect(() => validateGameRules(edgeCaseScores)).not.toThrow();
    });

    it("rejects more cards than a 40-card deck holds", () => {
      const tooManyCards = createValidScores([
        { blitzPile: 0, cardsPlayed: 20 },
        { blitzPile: 10, cardsPlayed: 40 },
      ]);

      expect(() => validateGameRules(tooManyCards)).toThrow(
        "Blitz left plus cards played can't be more than 40"
      );
    });

    it("allows exactly 40 cards between the Blitz pile and cards played", () => {
      const fullDeck = createValidScores([
        { blitzPile: 0, cardsPlayed: 20 },
        { blitzPile: 10, cardsPlayed: 30 },
      ]);

      expect(() => validateGameRules(fullDeck)).not.toThrow();
    });

    it("rejects an impossible card round in submissions", () => {
      const cards = (userId: string, left: number, played: number) => ({
        userId,
        blitzPileRemaining: left,
        totalCardsPlayed: played,
      });
      const accepts = (scores: unknown) =>
        submittedScoresSchema.safeParse(scores).success;

      expect(accepts([cards("a", 0, 20), cards("b", 10, 40)])).toBe(false);
      expect(accepts([cards("a", 0, 20), cards("b", 10, 30)])).toBe(true);
    });
  });

  describe("Score Calculations", () => {
    it("should calculate round scores correctly", () => {
      // No penalty (blitzed)
      expect(
        calculateRoundScore({ blitzPileRemaining: 0, totalCardsPlayed: 10 })
      ).toBe(10);

      // With penalty
      expect(
        calculateRoundScore({ blitzPileRemaining: 5, totalCardsPlayed: 15 })
      ).toBe(5); // 15 - (5 * 2)

      // Edge case - no cards played
      expect(
        calculateRoundScore({ blitzPileRemaining: 10, totalCardsPlayed: 0 })
      ).toBe(-20);
    });

    it("should identify winning scores", () => {
      expect(isWinningScore(GAME_RULES.POINTS_TO_WIN - 1)).toBe(false);
      expect(isWinningScore(GAME_RULES.POINTS_TO_WIN)).toBe(true);
      expect(isWinningScore(GAME_RULES.POINTS_TO_WIN + 1)).toBe(true);
    });

    it("should use custom threshold when provided", () => {
      expect(isWinningScore(49, 50)).toBe(false);
      expect(isWinningScore(50, 50)).toBe(true);
    });

  });

  describe("Cumulative Scores", () => {
    it("should compute the cumulative score from summed totals", () => {
      expect(
        calculateRoundScore({
          totalCardsPlayed: 100,
          blitzPileRemaining: 20,
        })
      ).toBe(60); // 100 - (20 * 2)
    });

    it("should equal the sum of per-round scores (the formula is linear)", () => {
      const rounds = [
        { blitzPileRemaining: 0, totalCardsPlayed: 12 },
        { blitzPileRemaining: 3, totalCardsPlayed: 20 },
        { blitzPileRemaining: 10, totalCardsPlayed: 0 },
      ];

      const summedPerRound = rounds.reduce(
        (total, round) => total + calculateRoundScore(round),
        0
      );
      const totals = rounds.reduce(
        (acc, round) => ({
          totalCardsPlayed: acc.totalCardsPlayed + round.totalCardsPlayed,
          blitzPileRemaining:
            acc.blitzPileRemaining + round.blitzPileRemaining,
        }),
        { totalCardsPlayed: 0, blitzPileRemaining: 0 }
      );

      expect(calculateRoundScore(totals)).toBe(summedPerRound);
    });

    it("should score a perfect blitz run as total cards played", () => {
      expect(
        calculateRoundScore({ totalCardsPlayed: 42, blitzPileRemaining: 0 })
      ).toBe(42);
    });
  });

  describe("Canonical SQL fragment", () => {
    it("embeds the blitz penalty multiplier from GAME_RULES", () => {
      expect(ROUND_SCORE_SQL).toBe(
        `COALESCE("typed_score", "totalCardsPlayed" - ("blitzPileRemaining" * ${GAME_RULES.BLITZ_PENALTY_MULTIPLIER}))`
      );
    });
  });
});
