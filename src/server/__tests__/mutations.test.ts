// Mock Resend before any imports that might use it
jest.mock("resend", () => ({
  Resend: jest.fn().mockImplementation(() => ({
    emails: {
      send: jest.fn().mockResolvedValue({ data: {}, error: null }),
    },
  })),
}));

import {
  createGame,
  cloneGame,
  saveGameNote,
  saveGameTag,
  saveUserAccentColor,
  saveUserPreferredDeck,
} from "../mutations/games";
import { createRoundForGame, updateRoundScores } from "../mutations/rounds";
import { requireAuthContext } from "../mutations/common";
import prisma from "../db/db";
import { auth } from "@clerk/nextjs/server";
import { sendGameCompleteEmail } from "../email";
import { after } from "next/server";
import { refresh } from "next/cache";
import { GAME_RULES } from "@/lib/validation/gameRules";

// Mock dependencies
jest.mock("../db/db", () => {
  const client = {
    game: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    round: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    score: {
      create: jest.fn(),
      createMany: jest.fn(),
      updateMany: jest.fn(),
    },
    user: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
    guestUser: {
      findUnique: jest.fn(),
      create: jest.fn(),
      count: jest.fn(),
    },
    gamePlayers: {
      create: jest.fn(),
      createMany: jest.fn(),
    },
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
  };
  // Set after the literal so `client` is not referenced inside its own
  // initializer. Supports both Prisma forms: an array of operations, and the
  // interactive callback form, whose `tx` is this same mock — so assertions on
  // prisma.round.create and prisma.score.createMany keep working inside a
  // transaction. jest.clearAllMocks() preserves implementations, so this
  // survives between tests.
  client.$transaction.mockImplementation((arg: unknown) =>
    typeof arg === "function"
      ? (arg as (tx: unknown) => unknown)(client)
      : Promise.all(arg as unknown[]),
  );
  return { __esModule: true, default: client };
});

// Mock types
type AuthResult = { userId: string | null };
type AuthFn = () => Promise<AuthResult>;

const mockGetOrganizationMembershipList = jest.fn();
jest.mock("@clerk/nextjs/server", () => ({
  auth: jest.fn() as jest.MockedFunction<AuthFn>,
  clerkClient: jest.fn().mockResolvedValue({
    organizations: {
      getOrganizationMembershipList: (...args: unknown[]) =>
        mockGetOrganizationMembershipList(...args),
    },
  }),
}));

// jest.setup.js routes captureServerEvent synchronously to client.capture
const mockCapture = jest.fn();
jest.mock("@/app/posthog", () => ({
  __esModule: true,
  default: () => ({
    capture: mockCapture,
  }),
}));

const mockFlagFor = jest.fn();
jest.mock("@/featureFlags", () => ({
  isFeatureEnabledForUser: (...args: unknown[]) => mockFlagFor(...args),
}));
const mockTellStory = jest.fn();
const mockTellPersonal = jest.fn();
jest.mock("../ai/gameStory", () => ({
  storySourceKey: ({ rounds }: { rounds: { id: string; revision: number }[] }) =>
    rounds.map((round) => `${round.id}:${round.revision}`).join(),
  tellGameStory: (...args: unknown[]) => mockTellStory(...args),
  tellPersonalGameStory: (...args: unknown[]) => mockTellPersonal(...args),
}));
const mockGetGameById = jest.fn();
jest.mock("../queries/games", () => ({
  getGameById: (...args: unknown[]) => mockGetGameById(...args),
}));

jest.mock("../email", () => ({
  sendGameCompleteEmail: jest.fn(),
  EMAIL_INTER_SEND_DELAY_MS: 0,
}));

/** Run every callback scheduled with `after`, in order, like Next would. */
async function flushAfter() {
  for (const [callback] of (after as jest.Mock).mock.calls) {
    await callback();
  }
}

jest.mock("next/navigation", () => ({
  redirect: jest.fn(),
}));

jest.mock("next/server", () => ({
  after: jest.fn(),
}));

jest.mock("next/cache", () => ({
  refresh: jest.fn(),
}));

describe("Game Mutations", () => {
  const mockUserId = "test-user-id";
  const mockGameId = "test-game-id";
  const mockOrgId = "org_test123";
  const validRoster = [
    { userId: "player1", guestId: null },
    { userId: "player2", guestId: null },
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    mockFlagFor.mockReset().mockResolvedValue(false);
    mockTellStory.mockReset();
    mockTellPersonal.mockReset();
    mockGetGameById.mockReset();
    (auth as unknown as jest.Mock).mockResolvedValue({
      userId: mockUserId,
      orgId: mockOrgId,
    });
    (prisma.round.findUnique as jest.Mock).mockResolvedValue({
      gameId: mockGameId,
    });
  });

  describe("score actions", () => {
    // Recipients are re-read just before sending; by default all are active.
    beforeEach(() => {
      (prisma.user.findMany as jest.Mock).mockImplementation(
        async ({ where }: { where: { id: { in: string[] } } }) =>
          where.id.in.map((id) => ({ id })),
      );
    });

    const scores = [
      { userId: "player1", totalCardsPlayed: 30, blitzPileRemaining: 0 },
      { userId: "player2", totalCardsPlayed: 20, blitzPileRemaining: 5 },
    ];
    const stored = (revision = 0) => ({
      id: "round-1",
      gameId: mockGameId,
      round: 1,
      revision,
      scores: scores.map((score) => ({ ...score, guestId: null })),
    });
    const game = () => ({
      id: mockGameId,
      kind: "CIRCLE",
      organizationId: mockOrgId,
      startedAt: new Date(),
      isFinished: false,
      winnerId: null,
      endedAt: null,
      winThreshold: 25,
      players: validRoster.map((player) => ({
        ...player,
        user: {
          id: player.userId,
          username: player.userId,
          clerk_user_id: player.userId,
        },
      })),
      rounds: [],
    });
    beforeEach(() => {
      (prisma.game.findUnique as jest.Mock).mockResolvedValue(game());
      (prisma.round.create as jest.Mock).mockResolvedValue(stored());
      (prisma.game.update as jest.Mock).mockResolvedValue({});
    });

    /** Rounds as the story and the email read them back. */
    const savedRounds = [{ id: "round-1", revision: 0 }];
    const finishedGame = {
      id: mockGameId,
      isFinished: true,
      winnerId: "player1",
      rounds: savedRounds,
    };
    /** The saved result the email callback finds when it re-reads the game. */
    const resultWhenSending = (saved: object) =>
      (prisma.game.findUnique as jest.Mock).mockResolvedValue({
        isFinished: true,
        winnerId: "player1",
        endedAt: new Date(),
        rounds: savedRounds,
        ...saved,
      });
    /** Finishes a game player one wins, between two players with email. */
    const finishGame = async () => {
      (prisma.game.findUnique as jest.Mock).mockResolvedValue({
        ...game(),
        players: game().players.map((player) => ({
          ...player,
          user: { ...player.user, email: `${player.userId}@example.com` },
        })),
      });
      (sendGameCompleteEmail as jest.Mock).mockResolvedValue({ success: true });
      await createRoundForGame(mockGameId, 1, scores);
    };

    it("sends nothing when a correction reopened the game before the emails", async () => {
      await finishGame();
      resultWhenSending({ isFinished: false, winnerId: null, endedAt: null });
      await flushAfter();

      expect(sendGameCompleteEmail).not.toHaveBeenCalled();
    });

    it("leaves the emails to the latest finish when a game finishes twice", async () => {
      await finishGame();
      resultWhenSending({ winnerId: "player2", endedAt: new Date(Date.now() + 1_000) });
      await flushAfter();

      expect(sendGameCompleteEmail).not.toHaveBeenCalled();
    });

    it("announces the corrected winner when the emails go out after the fix", async () => {
      await finishGame();
      resultWhenSending({ winnerId: "player2" });
      await flushAfter();

      for (const [player, isWinner] of [["player1", false], ["player2", true]])
        expect(sendGameCompleteEmail).toHaveBeenCalledWith(
          expect.objectContaining({
            email: `${player}@example.com`,
            winnerUsername: "player2",
            winnerId: "player2",
            endedAt: new Date(),
            isWinner,
          }),
        );
    });

    it.each([-1, 41, 0.5, NaN, Infinity, "10", null])(
      "rejects cards %p before a write",
      async (cards) => {
        const invalid = [{ ...scores[0], totalCardsPlayed: cards }, scores[1]];
        const result = await createRoundForGame(
          mockGameId,
          1,
          invalid as typeof scores,
        );
        expect(result).toMatchObject({ ok: false, reason: "invalid_input" });
        expect(prisma.$transaction).not.toHaveBeenCalled();
        expect(prisma.round.create).not.toHaveBeenCalled();
      },
    );

    it.each([0, -1, 0.5])("rejects round number %p", async (number) => {
      expect(
        await createRoundForGame(mockGameId, number, scores),
      ).toMatchObject({ ok: false, reason: "invalid_input" });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it("rejects missing blitz, duplicate, ambiguous, and foreign participants", async () => {
      for (const invalid of [
        scores.map((score) => ({ ...score, blitzPileRemaining: 1 })),
        [scores[0], scores[0]],
        [{ ...scores[0], guestId: "guest" }, scores[1]],
        [{ ...scores[0], userId: "outsider" }, scores[1]],
      ]) {
        expect(await createRoundForGame(mockGameId, 1, invalid)).toMatchObject({
          ok: false,
          reason: "invalid_input",
        });
      }
      expect(prisma.round.create).not.toHaveBeenCalled();
    });

    it("rejects skipped and genuinely new finished-game rounds", async () => {
      expect(await createRoundForGame(mockGameId, 2, scores)).toMatchObject({
        ok: false,
        reason: "stale_round",
      });
      (prisma.game.findUnique as jest.Mock).mockResolvedValue({
        ...game(),
        isFinished: true,
      });
      expect(await createRoundForGame(mockGameId, 1, scores)).toMatchObject({
        ok: false,
        reason: "game_finished",
      });
      expect(prisma.round.create).not.toHaveBeenCalled();
    });

    it("sends the refreshed page back only with a saved round", async () => {
      expect(await createRoundForGame(mockGameId, 2, scores)).toMatchObject({
        ok: false,
      });
      expect(refresh).not.toHaveBeenCalled();
      expect(await createRoundForGame(mockGameId, 1, scores)).toMatchObject({
        ok: true,
      });
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it("derives and commits completion before scheduling its email callback", async () => {
      const result = await createRoundForGame(mockGameId, 1, scores);
      expect(result).toMatchObject({
        ok: true,
        round: { id: "round-1", revision: 0 },
      });
      expect(prisma.game.update).toHaveBeenCalledWith({
        where: { id: mockGameId },
        data: {
          isFinished: true,
          winnerId: "player1",
          endedAt: expect.any(Date),
        },
      });
      expect(after).toHaveBeenCalledTimes(1);
      expect(
        (prisma.game.update as jest.Mock).mock.invocationCallOrder[0],
      ).toBeLessThan((after as jest.Mock).mock.invocationCallOrder[0]);
    });

    it("does not notify after a failed completion transaction", async () => {
      (prisma.game.update as jest.Mock).mockRejectedValueOnce(
        new Error("write failed"),
      );
      await expect(createRoundForGame(mockGameId, 1, scores)).rejects.toThrow(
        "write failed",
      );
      expect(after).not.toHaveBeenCalled();
    });

    it("does not email a player who deleted their account", async () => {
      (prisma.game.findUnique as jest.Mock).mockResolvedValue({
        ...game(),
        players: game().players.map((player, index) => ({
          ...player,
          user: {
            ...player.user,
            email: `${player.userId}@example.com`,
            deactivatedAt: index === 1 ? new Date() : null,
          },
        })),
      });
      (sendGameCompleteEmail as jest.Mock).mockResolvedValue({ success: true });

      await createRoundForGame(mockGameId, 1, scores);
      resultWhenSending({});
      await flushAfter();

      expect(sendGameCompleteEmail).toHaveBeenCalledTimes(1);
      expect(sendGameCompleteEmail).toHaveBeenCalledWith(
        expect.objectContaining({ email: "player1@example.com" }),
      );
    });

    it("refuses scores from an account that was deleted but is still signed in", async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce({
        deactivatedAt: new Date(),
      });
      await expect(createRoundForGame(mockGameId, 1, scores)).rejects.toThrow(
        "This account has been deleted.",
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it("does not email a player who deleted their account after the score saved", async () => {
      (prisma.game.findUnique as jest.Mock).mockResolvedValue({
        ...game(),
        players: game().players.map((player) => ({
          ...player,
          user: { ...player.user, email: `${player.userId}@example.com` },
        })),
      });
      (sendGameCompleteEmail as jest.Mock).mockResolvedValue({ success: true });
      (prisma.user.findMany as jest.Mock).mockResolvedValue([{ id: "player1" }]);

      await createRoundForGame(mockGameId, 1, scores);
      resultWhenSending({});
      await flushAfter();

      expect(prisma.user.findMany).toHaveBeenCalledWith({
        where: { id: { in: ["player1", "player2"] }, deactivatedAt: null },
        select: { id: true },
      });
      expect(sendGameCompleteEmail).toHaveBeenCalledTimes(1);
      expect(sendGameCompleteEmail).toHaveBeenCalledWith(
        expect.objectContaining({ email: "player1@example.com" }),
      );
    });

    it("emails every registered player once the scheduled callback runs", async () => {
      (prisma.game.findUnique as jest.Mock).mockResolvedValue({
        ...game(),
        players: [
          ...game().players.map((player) => ({
            ...player,
            user: { ...player.user, email: `${player.userId}@example.com` },
          })),
          { userId: null, guestId: "guest-1", user: null, guestUser: { name: "Gran" } },
        ],
      });
      (sendGameCompleteEmail as jest.Mock)
        .mockResolvedValueOnce({ success: true })
        .mockResolvedValueOnce({ success: false });
      const withGuest = [
        ...scores,
        { guestId: "guest-1", totalCardsPlayed: 5, blitzPileRemaining: 8 },
      ];

      await createRoundForGame(mockGameId, 1, withGuest);
      expect(sendGameCompleteEmail).not.toHaveBeenCalled();
      resultWhenSending({});
      await flushAfter();

      // Guests have no email address, so only the two users are notified
      expect(sendGameCompleteEmail).toHaveBeenCalledTimes(2);
      expect(sendGameCompleteEmail).toHaveBeenCalledWith({
        email: "player1@example.com",
        username: "player1",
        winnerUsername: "player1",
        isWinner: true,
        gameId: mockGameId,
        winnerId: "player1",
        endedAt: new Date(),
        userId: "player1",
        guestNames: ["Gran"],
      });
      expect(sendGameCompleteEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          email: "player2@example.com",
          winnerUsername: "player1",
          isWinner: false,
        }),
      );
      expect(mockCapture).toHaveBeenCalledWith({
        distinctId: mockUserId,
        event: "round_recorded",
        properties: {
          game_id: mockGameId,
          game_kind: "circle",
          round_number: 1,
          player_count: 3,
          entry_mode: "cards",
          source: "app",
        },
      });
      expect(mockCapture).toHaveBeenCalledWith(
        expect.objectContaining({
          event: "update_game_as_finished",
          properties: {
            game_id: mockGameId,
            game_kind: "circle",
            source: "app",
            round_count: 1,
            player_count: 3,
            guest_count: 1,
            duration_minutes: 0,
          },
        }),
      );
      expect(mockCapture).toHaveBeenCalledWith({
        distinctId: mockUserId,
        event: "email_batch_completed",
        properties: {
          game_id: mockGameId,
          recipient_count: 2,
          failed_count: 1,
        },
      });
    });

    it("writes one story and includes it only for recipients with llm-features", async () => {
      (prisma.game.findUnique as jest.Mock).mockResolvedValue({
        ...game(),
        players: game().players.map((player) => ({
          ...player,
          user: { ...player.user, email: `${player.userId}@example.com` },
        })),
      });
      (sendGameCompleteEmail as jest.Mock).mockResolvedValue({ success: true });
      mockFlagFor.mockImplementation(async (_flag: string, user: { clerkUserId: string }) => user.clerkUserId === "player1");
      mockGetGameById.mockResolvedValue(finishedGame);
      mockTellStory.mockResolvedValue({ story: "Player one ran away with it." });

      await createRoundForGame(mockGameId, 1, scores);
      resultWhenSending({});
      await flushAfter();

      expect(mockFlagFor).toHaveBeenCalledWith("llm-features", {
        clerkUserId: "player1",
        email: "player1@example.com",
        username: "player1",
      });
      expect(mockTellStory).toHaveBeenCalledTimes(1);
      expect(mockTellPersonal).not.toHaveBeenCalled();
      expect(mockTellStory).toHaveBeenCalledWith(
        finishedGame,
        mockUserId,
        "game_email",
      );
      expect(sendGameCompleteEmail).toHaveBeenCalledWith(
        expect.objectContaining({ email: "player1@example.com", story: "Player one ran away with it." }),
      );
      expect(sendGameCompleteEmail).toHaveBeenCalledWith(
        expect.objectContaining({ email: "player2@example.com", story: undefined }),
      );
    });

    it("writes a personal story for flagged players with a style, falling back to the shared one", async () => {
      (prisma.game.findUnique as jest.Mock).mockResolvedValue({
        ...game(),
        players: game().players.map((player) => ({
          ...player,
          user: {
            ...player.user,
            email: `${player.userId}@example.com`,
            storyPrompt: "As a pirate shanty",
          },
        })),
      });
      (sendGameCompleteEmail as jest.Mock).mockResolvedValue({ success: true });
      mockFlagFor.mockResolvedValue(true);
      mockGetGameById.mockResolvedValue(finishedGame);
      mockTellStory.mockResolvedValue({ story: "Shared story." });
      mockTellPersonal.mockResolvedValueOnce("Yo ho, player one!").mockResolvedValueOnce(null);

      await createRoundForGame(mockGameId, 1, scores);
      resultWhenSending({});
      await flushAfter();

      expect(mockTellPersonal).toHaveBeenCalledWith(
        finishedGame,
        { participantId: "player1", stylePrompt: "As a pirate shanty" },
        "player1",
        expect.any(AbortSignal),
      );
      // Personal stories are written before any email goes out.
      expect(mockTellPersonal.mock.invocationCallOrder[1]).toBeLessThan(
        (sendGameCompleteEmail as jest.Mock).mock.invocationCallOrder[0],
      );
      expect(sendGameCompleteEmail).toHaveBeenCalledWith(
        expect.objectContaining({ email: "player1@example.com", story: "Yo ho, player one!" }),
      );
      expect(sendGameCompleteEmail).toHaveBeenCalledWith(
        expect.objectContaining({ email: "player2@example.com", story: "Shared story." }),
      );
    });

    it("omits a story written before a correction, even when the winner is the same", async () => {
      mockFlagFor.mockResolvedValue(true);
      mockGetGameById.mockResolvedValue(finishedGame);
      mockTellStory.mockResolvedValue({ story: "Player one ran away with it." });

      await finishGame();
      resultWhenSending({ rounds: [{ id: "round-1", revision: 1 }] });
      await flushAfter();

      expect(sendGameCompleteEmail).toHaveBeenCalledWith(
        expect.objectContaining({ email: "player1@example.com", isWinner: true, story: undefined }),
      );
    });

    it("skips writing a story when no recipient has llm-features", async () => {
      (prisma.game.findUnique as jest.Mock).mockResolvedValue({
        ...game(),
        players: game().players.map((player) => ({
          ...player,
          user: { ...player.user, email: `${player.userId}@example.com` },
        })),
      });
      (sendGameCompleteEmail as jest.Mock).mockResolvedValue({ success: true });
      mockFlagFor.mockResolvedValue(false);

      await createRoundForGame(mockGameId, 1, scores);
      resultWhenSending({});
      await flushAfter();

      expect(mockGetGameById).not.toHaveBeenCalled();
      expect(mockTellStory).not.toHaveBeenCalled();
      expect(sendGameCompleteEmail).toHaveBeenCalledTimes(2);
    });

    it("keeps sending after one recipient's email throws", async () => {
      (prisma.game.findUnique as jest.Mock).mockResolvedValue({
        ...game(),
        players: game().players.map((player) => ({
          ...player,
          user: { ...player.user, email: `${player.userId}@example.com` },
        })),
      });
      (sendGameCompleteEmail as jest.Mock)
        .mockRejectedValueOnce(new Error("provider down"))
        .mockResolvedValueOnce({ success: true });

      await createRoundForGame(mockGameId, 1, scores);
      resultWhenSending({});
      await flushAfter();

      expect(sendGameCompleteEmail).toHaveBeenCalledTimes(2);
      expect(mockCapture).toHaveBeenCalledWith(
        expect.objectContaining({
          event: "email_batch_completed",
          properties: expect.objectContaining({ failed_count: 1 }),
        }),
      );
    });

    it("returns the persisted final round on identical retries without notification", async () => {
      (prisma.game.findUnique as jest.Mock).mockResolvedValue({
        ...game(),
        isFinished: true,
        endedAt: new Date(),
        winnerId: "player1",
        rounds: [stored()],
      });
      expect(await createRoundForGame(mockGameId, 1, scores)).toEqual({
        ok: true,
        round: stored(),
      });
      expect(prisma.round.create).not.toHaveBeenCalled();
      expect(prisma.game.update).not.toHaveBeenCalled();
      expect(after).not.toHaveBeenCalled();
      expect(
        await createRoundForGame(mockGameId, 1, [
          { ...scores[0], totalCardsPlayed: 31 },
          scores[1],
        ]),
      ).toMatchObject({ ok: false, reason: "round_conflict" });
    });

    it("requires the captured revision for a changed edit", async () => {
      (prisma.game.findUnique as jest.Mock).mockResolvedValue({
        ...game(),
        rounds: [stored(1)],
      });
      expect(
        await updateRoundScores(
          mockGameId,
          "round-1",
          [{ ...scores[0], totalCardsPlayed: 31 }, scores[1]],
          0,
        ),
      ).toMatchObject({ ok: false, reason: "round_conflict" });
      expect(
        await updateRoundScores(
          mockGameId,
          "round-1",
          scores,
          undefined as unknown as number,
        ),
      ).toMatchObject({ ok: false, reason: "invalid_input" });
      expect(after).not.toHaveBeenCalled();
    });

    it("stores a typed round total with an empty breakdown", async () => {
      const typed = [
        { userId: "player1", typedScore: 30 },
        { userId: "player2", typedScore: -6 },
      ];
      (prisma.round.create as jest.Mock).mockResolvedValue({
        ...stored(),
        scores: typed.map((score) => ({
          ...score,
          guestId: null,
          totalCardsPlayed: null,
          blitzPileRemaining: null,
        })),
      });
      expect(await createRoundForGame(mockGameId, 1, typed)).toMatchObject({
        ok: true,
      });
      const { data } = (prisma.round.create as jest.Mock).mock.calls[0][0];
      expect(data.scores.create).toEqual([
        expect.objectContaining({
          userId: "player1",
          typedScore: 30,
          totalCardsPlayed: null,
          blitzPileRemaining: null,
        }),
        expect.objectContaining({
          userId: "player2",
          typedScore: -6,
          totalCardsPlayed: null,
          blitzPileRemaining: null,
        }),
      ]);
      // 30 reaches the 25-point threshold, so the typed total completes the game.
      expect(prisma.game.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ winnerId: "player1" }),
        }),
      );
    });

    it("rejects typed totals mixed with breakdowns, out of range, or with both forms", async () => {
      for (const invalid of [
        [{ userId: "player1", typedScore: 30 }, scores[1]],
        [
          { userId: "player1", typedScore: 41 },
          { userId: "player2", typedScore: 0 },
        ],
        [
          { userId: "player1", typedScore: -21 },
          { userId: "player2", typedScore: 0 },
        ],
        [
          { ...scores[0], typedScore: 30 },
          { userId: "player2", typedScore: 0 },
        ],
      ]) {
        expect(await createRoundForGame(mockGameId, 1, invalid)).toMatchObject({
          ok: false,
          reason: "invalid_input",
        });
      }
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it("clears the breakdown when an edit switches a round to typed totals", async () => {
      (prisma.game.findUnique as jest.Mock).mockResolvedValue({
        ...game(),
        rounds: [stored()],
      });
      (prisma.round.update as jest.Mock).mockResolvedValue(stored(1));
      await updateRoundScores(
        mockGameId,
        "round-1",
        [
          { userId: "player1", typedScore: 12 },
          { userId: "player2", typedScore: 4 },
        ],
        0,
      );
      const { data } = (prisma.round.update as jest.Mock).mock.calls[0][0];
      expect(data.scores.updateMany[0]).toEqual({
        where: { userId: "player1" },
        data: {
          typedScore: 12,
          totalCardsPlayed: null,
          blitzPileRemaining: null,
          updatedAt: expect.any(Date),
        },
      });
    });

    it("rejects unauthenticated and wrong-circle callers", async () => {
      (auth as unknown as jest.Mock).mockResolvedValue({ userId: null });
      await expect(createRoundForGame(mockGameId, 1, scores)).rejects.toThrow(
        "Unauthorized",
      );
      (auth as unknown as jest.Mock).mockResolvedValue({
        userId: mockUserId,
        orgId: "other",
      });
      await expect(createRoundForGame(mockGameId, 1, scores)).rejects.toThrow(
        "active circle",
      );
      expect(prisma.round.create).not.toHaveBeenCalled();
    });
  });

  describe("createGame", () => {
    beforeEach(() => {
      // Interactive transaction: invoke the callback with the prisma mock as tx
      (prisma.$transaction as jest.Mock).mockImplementation(
        async (callback: (tx: typeof prisma) => Promise<unknown>) =>
          callback(prisma),
      );
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: "prisma-user-id",
      });
      (prisma.user.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.game.create as jest.Mock).mockResolvedValue({
        id: "new-game-id",
      });
      (prisma.gamePlayers.create as jest.Mock).mockResolvedValue({});
      (prisma.gamePlayers.createMany as jest.Mock).mockResolvedValue({
        count: 1,
      });
    });

    it("refuses to seat more than the maximum number of players", async () => {
      const players = Array.from(
        { length: GAME_RULES.MAX_PLAYERS + 1 },
        (_, i) => ({ id: `player-${i}`, username: `Player${i}` }),
      );

      expect(await createGame(players)).toMatchObject({
        ok: false,
        reason: "invalid_input",
      });
      expect(prisma.game.create).not.toHaveBeenCalled();
    });

    it.each([
      { users: [], threshold: 75 },
      { users: [{ id: "one" }], threshold: 75 },
      { users: [{ id: "one" }, { id: "one" }], threshold: 75 },
      {
        users: [{ id: "one" }, { id: "guest", isGuest: true, username: " " }],
        threshold: 75,
      },
      { users: [{ id: "one" }, { id: "two" }], threshold: -1 },
      { users: [{ id: "one" }, { id: "two" }], threshold: 25.5 },
      { users: [{ id: "one" }, { id: "two" }], threshold: 201 },
    ])(
      "validates Circle configuration before any write: %p",
      async ({ users, threshold }) => {
        expect(await createGame(users, threshold)).toMatchObject({
          ok: false,
          reason: "invalid_input",
        });
        expect(prisma.game.create).not.toHaveBeenCalled();
        expect(prisma.guestUser.create).not.toHaveBeenCalled();
        expect(prisma.$transaction).not.toHaveBeenCalled();
      },
    );

    it("rejects nonexistent registered players before creating a game", async () => {
      expect(
        await createGame([{ id: "missing-one" }, { id: "missing-two" }]),
      ).toMatchObject({ ok: false, reason: "invalid_input" });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it("only seats registered players who have not deleted their account", async () => {
      await createGame([{ id: "player1" }, { id: "player2" }]);
      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: { in: ["player1", "player2"] }, deactivatedAt: null },
        }),
      );
    });

    it("seats a full table of the maximum number of players", async () => {
      const players = Array.from(
        { length: GAME_RULES.MAX_PLAYERS },
        (_, i) => ({ id: `guest-${i}`, username: `Guest${i}`, isGuest: true }),
      );
      (prisma.guestUser.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.guestUser.create as jest.Mock).mockImplementation(
        async ({ data }: { data: { name: string } }) => ({
          id: `created-${data.name}`,
          name: data.name,
        }),
      );

      await expect(createGame(players)).resolves.toBeDefined();
      expect(prisma.game.create).toHaveBeenCalled();
    });

    it("should create a game with organizationId from active circle", async () => {
      // Mock Clerk membership check — player-2 has clerk ID "clerk-player-2"
      mockGetOrganizationMembershipList.mockResolvedValue({
        data: [
          { publicUserData: { userId: mockUserId } },
          { publicUserData: { userId: "clerk-player-2" } },
        ],
      });
      // Mock Prisma lookup of clerk_user_ids for submitted player IDs
      (prisma.user.findMany as jest.Mock).mockResolvedValue([
        { id: "prisma-user-id", clerk_user_id: mockUserId, accentColor: null },
        { id: "player-2", clerk_user_id: "clerk-player-2", accentColor: null },
      ]);

      const players = [
        { id: "prisma-user-id", username: "TestUser" },
        { id: "player-2", username: "Player2" },
      ];

      const result = await createGame(players);

      expect(prisma.game.create).toHaveBeenCalledWith({
        data: {
          organizationId: mockOrgId,
          winThreshold: 75,
        },
      });
      expect(result).toEqual({ ok: true, gameId: "new-game-id" });
    });

    it("should add all players in a single batched write", async () => {
      mockGetOrganizationMembershipList.mockResolvedValue({
        data: [
          { publicUserData: { userId: mockUserId } },
          { publicUserData: { userId: "clerk-player-2" } },
        ],
      });
      (prisma.user.findMany as jest.Mock).mockResolvedValue([
        { id: "prisma-user-id", clerk_user_id: mockUserId, accentColor: null },
        { id: "player-2", clerk_user_id: "clerk-player-2", accentColor: null },
      ]);

      await createGame([
        { id: "prisma-user-id", username: "TestUser" },
        { id: "player-2", username: "Player2" },
      ]);

      expect(prisma.gamePlayers.createMany).toHaveBeenCalledTimes(1);
      const { data: rows } = (prisma.gamePlayers.createMany as jest.Mock).mock
        .calls[0][0];
      expect(rows).toEqual([
        expect.objectContaining({
          gameId: "new-game-id",
          userId: "prisma-user-id",
        }),
        expect.objectContaining({ gameId: "new-game-id", userId: "player-2" }),
      ]);
      expect(prisma.gamePlayers.create).not.toHaveBeenCalled();
    });

    it("should create guest players and map them into the batched write", async () => {
      (prisma.guestUser.create as jest.Mock)
        .mockResolvedValue({
          id: "guest-db-1",
        })
        .mockResolvedValueOnce({ id: "guest-db-1" })
        .mockResolvedValueOnce({ id: "guest-db-2" });

      await createGame([
        { id: "temp-guest-1", username: "Guest Bob", isGuest: true },
        { id: "temp-guest-2", username: "Guest Sue", isGuest: true },
      ]);

      expect(prisma.guestUser.create).toHaveBeenCalledWith({
        data: {
          name: "Guest Bob",
          createdById: "prisma-user-id",
          organizationId: mockOrgId,
        },
      });
      expect(prisma.gamePlayers.createMany).toHaveBeenCalledTimes(1);
      const { data: rows } = (prisma.gamePlayers.createMany as jest.Mock).mock
        .calls[0][0];
      expect(rows).toEqual([
        expect.objectContaining({
          gameId: "new-game-id",
          guestId: "guest-db-1",
        }),
        expect.objectContaining({
          gameId: "new-game-id",
          guestId: "guest-db-2",
        }),
      ]);
    });

    it("seats a returning guest as the same guest instead of making a new one", async () => {
      (prisma.guestUser.count as jest.Mock).mockResolvedValue(1);
      (prisma.guestUser.create as jest.Mock).mockResolvedValue({
        id: "guest-db-new",
      });

      const result = await createGame([
        { id: "guest-nana", isGuest: true, returningGuest: true },
        { id: "temp-guest-1", username: "Uncle Bo", isGuest: true },
      ]);

      expect(result).toMatchObject({ ok: true });
      // Only guests who have played in this Circle may come back.
      expect(prisma.guestUser.count).toHaveBeenCalledWith({
        where: {
          id: { in: ["guest-nana"] },
          games: {
            some: { game: { organizationId: mockOrgId, kind: "CIRCLE" } },
          },
        },
      });
      expect(prisma.guestUser.create).toHaveBeenCalledTimes(1);
      const { data: rows } = (prisma.gamePlayers.createMany as jest.Mock).mock
        .calls[0][0];
      expect(rows).toEqual([
        expect.objectContaining({ guestId: "guest-nana" }),
        expect.objectContaining({ guestId: "guest-db-new" }),
      ]);
    });

    it("refuses a returning guest from outside the Circle before creating anything", async () => {
      (prisma.guestUser.count as jest.Mock).mockResolvedValue(0);

      expect(
        await createGame([
          { id: "someone-elses-guest", isGuest: true, returningGuest: true },
          { id: "temp-guest-1", username: "Uncle Bo", isGuest: true },
        ]),
      ).toMatchObject({
        ok: false,
        message: "One or more guests are no longer available.",
      });
      expect(prisma.game.create).not.toHaveBeenCalled();
      expect(prisma.guestUser.create).not.toHaveBeenCalled();
    });

    it("refuses to mark a member as a returning guest", async () => {
      expect(
        await createGame([
          { id: "player1", returningGuest: true },
          { id: "temp-guest-1", username: "Uncle Bo", isGuest: true },
        ]),
      ).toMatchObject({ ok: false });
      expect(prisma.game.create).not.toHaveBeenCalled();
    });

    it("seats explicit decks, falls back to saved decks, and keeps 'no deck' explicit", async () => {
      mockGetOrganizationMembershipList.mockResolvedValue({
        data: [
          { publicUserData: { userId: mockUserId } },
          { publicUserData: { userId: "clerk-player-2" } },
          { publicUserData: { userId: "clerk-player-3" } },
        ],
      });
      (prisma.user.findMany as jest.Mock).mockResolvedValue([
        { id: "prisma-user-id", clerk_user_id: mockUserId, accentColor: null, preferredDeck: "pump" },
        { id: "player-2", clerk_user_id: "clerk-player-2", accentColor: null, preferredDeck: "plow" },
        { id: "player-3", clerk_user_id: "clerk-player-3", accentColor: null, preferredDeck: "not-a-deck" },
      ]);
      (prisma.guestUser.create as jest.Mock).mockResolvedValueOnce({ id: "guest-db-1" });

      await createGame([
        { id: "prisma-user-id", username: "TestUser" },
        { id: "player-2", username: "Player2", deck: null },
        { id: "player-3", username: "Player3" },
        { id: "temp-guest", username: "Guest Bob", isGuest: true, deck: "bucket" },
      ]);

      const { data: rows } = (prisma.gamePlayers.createMany as jest.Mock).mock.calls[0][0];
      expect(rows.map((row: { deck: string | null }) => row.deck)).toEqual(["pump", null, null, "bucket"]);
    });

    it("seats players in the colour picked for this game, then their saved one, then a free one", async () => {
      mockGetOrganizationMembershipList.mockResolvedValue({
        data: ["c1", "c2", "c3"].map((userId) => ({ publicUserData: { userId } })),
      });
      (prisma.user.findMany as jest.Mock).mockResolvedValue([
        { id: "p1", clerk_user_id: "c1", accentColor: "#c44536", preferredDeck: null },
        { id: "p2", clerk_user_id: "c2", accentColor: "#2f7a45", preferredDeck: null },
        { id: "p3", clerk_user_id: "c3", accentColor: null, preferredDeck: null },
      ]);

      await createGame([{ id: "p1", accentColor: "#6b4f8f" }, { id: "p2" }, { id: "p3" }]);

      const { data: rows } = (prisma.gamePlayers.createMany as jest.Mock).mock.calls[0][0];
      expect(rows.map((row: { accentColor: string }) => row.accentColor)).toEqual([
        "#6b4f8f",
        "#2f7a45",
        "#356f9f",
      ]);
    });

    it("tidies guest names and counts the table without naming anyone", async () => {
      (prisma.guestUser.create as jest.Mock).mockResolvedValue({ id: "guest-db" });
      mockGetOrganizationMembershipList.mockResolvedValue({ data: [{ publicUserData: { userId: "c1" } }] });
      (prisma.user.findMany as jest.Mock).mockResolvedValue([
        { id: "p1", clerk_user_id: "c1", accentColor: null, preferredDeck: "pump" },
      ]);

      await createGame([{ id: "p1" }, { id: "temp-guest", username: "  Gran ", isGuest: true }], 100);

      expect((prisma.guestUser.create as jest.Mock).mock.calls[0][0].data.name).toBe("Gran");
      expect(mockCapture).toHaveBeenCalledWith({
        distinctId: mockUserId,
        event: "create_game",
        properties: {
          gameId: "new-game-id",
          game_id: "new-game-id",
          playerCount: 2,
          guestPlayerCount: 1,
          returning_guest_count: 0,
          deck_count: 1,
          win_threshold: 100,
          source: "app",
        },
      });
    });

    it("rejects an unknown deck", async () => {
      const result = await createGame([
        { id: "a", username: "A", isGuest: true, deck: "spoon" as never },
        { id: "b", username: "B", isGuest: true },
      ]);
      expect(result).toMatchObject({ ok: false, reason: "invalid_input" });
      expect(prisma.game.create).not.toHaveBeenCalled();
    });

    it("should accept members beyond Clerk's default membership page size (#246)", async () => {
      // 12-member circle; the selected player is the 12th member. Clerk's
      // API returns only 10 memberships when no limit is passed.
      const memberships = Array.from({ length: 12 }, (_, i) => ({
        publicUserData: { userId: `clerk-member-${i + 1}` },
      }));
      mockGetOrganizationMembershipList.mockImplementation(
        (params?: { limit?: number; offset?: number }) => {
          const limit = params?.limit ?? 10;
          const offset = params?.offset ?? 0;
          return Promise.resolve({
            data: memberships.slice(offset, offset + limit),
          });
        },
      );
      (prisma.user.findMany as jest.Mock).mockResolvedValue([
        {
          id: "player-12",
          clerk_user_id: "clerk-member-12",
          accentColor: null,
        },
      ]);

      const result = await createGame([
        { id: "player-12", username: "TwelfthMember" },
        { id: "guest-2", username: "Guest", isGuest: true },
      ]);

      expect(result).toEqual({ ok: true, gameId: "new-game-id" });
    });

    it("should throw if no active circle", async () => {
      (auth as unknown as jest.Mock).mockResolvedValue({
        userId: mockUserId,
        orgId: null,
      });

      await expect(createGame([{ id: "user-1" }])).rejects.toThrow(
        "No active circle",
      );
    });
  });

  describe("cloneGame", () => {
    const original = (overrides: Record<string, unknown> = {}) => ({
      id: "original-game",
      organizationId: mockOrgId,
      winThreshold: 75,
      players: [
        { userId: "player1", guestId: null, accentColor: "#356f9f", deck: "pump" },
        { userId: null, guestId: "guest-1", accentColor: null, deck: null },
      ],
      ...overrides,
    });

    beforeEach(() => {
      (prisma.game.create as jest.Mock).mockResolvedValue({
        id: "rematch-id",
      });
    });

    it("seats the same players with their game colours in the active circle", async () => {
      (prisma.game.findUnique as jest.Mock).mockResolvedValue(original());

      expect(await cloneGame("original-game")).toBe("rematch-id");
      expect(prisma.game.create).toHaveBeenCalledWith({
        data: {
          organizationId: mockOrgId,
          players: {
            create: [
              { userId: "player1", accentColor: "#356f9f", deck: "pump" },
              { guestId: "guest-1" },
            ],
          },
        },
      });
      expect(mockCapture).toHaveBeenCalledWith({
        distinctId: mockUserId,
        event: "clone_game",
        properties: {
          originalGameId: "original-game",
          newGameId: "rematch-id",
          game_id: "rematch-id",
          original_game_id: "original-game",
        },
      });
    });

    it("leaves players who deleted their account out of the rematch", async () => {
      (prisma.game.findUnique as jest.Mock).mockResolvedValue(
        original({
          players: [
            { userId: "player1", guestId: null, accentColor: null, user: { deactivatedAt: null } },
            { userId: "player2", guestId: null, accentColor: null, user: { deactivatedAt: new Date() } },
            { userId: null, guestId: "guest-1", accentColor: null, user: null },
          ],
        }),
      );

      await cloneGame("original-game");
      expect(prisma.game.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          players: { create: [{ userId: "player1" }, { guestId: "guest-1" }] },
        }),
      });
    });

    it("refuses a rematch from an account that was deleted but is still signed in", async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValueOnce({
        deactivatedAt: new Date(),
      });
      await expect(cloneGame("original-game")).rejects.toThrow(
        "This account has been deleted.",
      );
      expect(prisma.game.create).not.toHaveBeenCalled();
    });

    it("refuses a rematch with fewer than two remaining players", async () => {
      (prisma.game.findUnique as jest.Mock).mockResolvedValue(
        original({
          players: [
            { userId: "player1", guestId: null, accentColor: null, user: { deactivatedAt: null } },
            { userId: "player2", guestId: null, accentColor: null, user: { deactivatedAt: new Date() } },
          ],
        }),
      );

      await expect(cloneGame("original-game")).rejects.toThrow(
        "A rematch needs at least 2 players",
      );
      expect(prisma.game.create).not.toHaveBeenCalled();
    });

    it("carries a custom win threshold into the rematch", async () => {
      (prisma.game.findUnique as jest.Mock).mockResolvedValue(
        original({ winThreshold: 100 }),
      );

      await cloneGame("original-game");

      expect(prisma.game.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ winThreshold: 100 }),
      });
    });

    it("refuses missing games and games from another circle", async () => {
      (prisma.game.findUnique as jest.Mock).mockResolvedValue(null);
      await expect(cloneGame("missing")).rejects.toThrow(
        "Original game not found",
      );

      (prisma.game.findUnique as jest.Mock).mockResolvedValue(
        original({ organizationId: "org_other" }),
      );
      await expect(cloneGame("original-game")).rejects.toThrow(
        "active circle",
      );
      expect(prisma.game.create).not.toHaveBeenCalled();
    });

    it("requires an active circle", async () => {
      (auth as unknown as jest.Mock).mockResolvedValue({
        userId: mockUserId,
        orgId: null,
      });
      await expect(cloneGame("original-game")).rejects.toThrow(
        "No active circle",
      );
      expect(prisma.game.findUnique).not.toHaveBeenCalled();
    });
  });

  describe("saveGameNote", () => {
    const circleGame = {
      kind: "CIRCLE",
      organizationId: mockOrgId,
      startedAt: new Date(),
      players: [],
    };

    it("stores a trimmed note and clears it when blank", async () => {
      (prisma.game.findUnique as jest.Mock).mockResolvedValue(circleGame);
      (prisma.game.update as jest.Mock).mockResolvedValue({});

      expect(await saveGameNote(mockGameId, "  Gran blitzed twice  ")).toEqual({
        ok: true,
        note: "Gran blitzed twice",
      });
      expect(prisma.game.update).toHaveBeenLastCalledWith({
        where: { id: mockGameId },
        data: { note: "Gran blitzed twice" },
      });

      expect(await saveGameNote(mockGameId, "   ")).toEqual({
        ok: true,
        note: null,
      });
      expect(prisma.game.update).toHaveBeenLastCalledWith({
        where: { id: mockGameId },
        data: { note: null },
      });
    });

    it("rejects long or non-text notes before loading the game", async () => {
      for (const note of ["x".repeat(281), 42]) {
        expect(await saveGameNote(mockGameId, note)).toMatchObject({
          ok: false,
        });
      }
      expect(prisma.game.findUnique).not.toHaveBeenCalled();
      expect(prisma.game.update).not.toHaveBeenCalled();
    });

    it("refuses games the caller cannot score", async () => {
      for (const game of [
        { ...circleGame, organizationId: "another-circle" },
        { ...circleGame, kind: "LEGACY" },
        {
          ...circleGame,
          kind: "PICKUP",
          players: [{ user: { clerk_user_id: "someone-else" } }],
        },
        null,
      ]) {
        (prisma.game.findUnique as jest.Mock).mockResolvedValue(game);
        await expect(saveGameNote(mockGameId, "hi")).rejects.toThrow();
      }
      expect(prisma.game.update).not.toHaveBeenCalled();
    });
  });

  describe("saveGameTag", () => {
    it("stores a tidied tag, clears blanks, and refuses overlong tags", async () => {
      (prisma.game.findUnique as jest.Mock).mockResolvedValue({
        kind: "CIRCLE",
        organizationId: mockOrgId,
        startedAt: new Date(),
        players: [],
      });
      (prisma.game.update as jest.Mock).mockResolvedValue({});

      expect(await saveGameTag(mockGameId, "  late   night ")).toEqual({
        ok: true,
        tag: "late night",
      });
      expect(prisma.game.update).toHaveBeenLastCalledWith({
        where: { id: mockGameId },
        data: { tag: "late night" },
      });
      expect(await saveGameTag(mockGameId, "")).toEqual({ ok: true, tag: null });
      expect(await saveGameTag(mockGameId, "x".repeat(25))).toMatchObject({
        ok: false,
      });
      expect(prisma.game.update).toHaveBeenCalledTimes(2);
    });

    it("refuses games from another circle", async () => {
      (prisma.game.findUnique as jest.Mock).mockResolvedValue({
        kind: "CIRCLE",
        organizationId: "another-circle",
        startedAt: new Date(),
        players: [],
      });
      await expect(saveGameTag(mockGameId, "sober")).rejects.toThrow();
      expect(prisma.game.update).not.toHaveBeenCalled();
    });
  });

  describe("saveUserAccentColor", () => {
    it("stores the colour on the caller's own user row", async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: "prisma-user-id",
      });

      await saveUserAccentColor("#c44536");

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: "prisma-user-id" },
        data: { accentColor: "#c44536" },
      });
    });

    it("writes nothing for an unauthenticated caller", async () => {
      (auth as unknown as jest.Mock).mockResolvedValue({ userId: null });
      await expect(saveUserAccentColor("#c44536")).rejects.toThrow(
        "Unauthorized",
      );
      expect(prisma.user.update).not.toHaveBeenCalled();
    });
  });

  describe("saveUserPreferredDeck", () => {
    beforeEach(() => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: "prisma-user-id" });
    });

    it.each([["bucket"], [null]])("stores %p on the caller's own user row", async (deck) => {
      await saveUserPreferredDeck(deck);
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: "prisma-user-id" },
        data: { preferredDeck: deck },
      });
    });

    it("rejects an unknown deck without writing", async () => {
      await expect(saveUserPreferredDeck("spoon")).rejects.toThrow("Unknown deck.");
      expect(prisma.user.update).not.toHaveBeenCalled();
    });
  });

  describe("requireAuthContext", () => {
    it("returns org context when a circle is active", async () => {
      const ctx = await requireAuthContext("org");

      expect(ctx.user.userId).toBe(mockUserId);
      expect(ctx.orgId).toBe(mockOrgId);
      expect(ctx.posthog).toBeDefined();
    });

    it("resolves the internal prisma id when required", async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: "prisma-user-id",
      });

      const ctx = await requireAuthContext("orgWithPrismaId");

      expect(ctx.orgId).toBe(mockOrgId);
      expect(ctx.prismaUserId).toBe("prisma-user-id");
    });

    it("does not require a circle for prismaId-only actions", async () => {
      (auth as unknown as jest.Mock).mockResolvedValue({
        userId: mockUserId,
        orgId: null,
      });
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: "prisma-user-id",
      });

      const ctx = await requireAuthContext("prismaId");

      expect(ctx.prismaUserId).toBe("prisma-user-id");
    });

    it("throws if the prisma user is missing", async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(requireAuthContext("orgWithPrismaId")).rejects.toThrow(
        "User not found",
      );
    });

    it("throws if user has no active circle", async () => {
      (auth as unknown as jest.Mock).mockResolvedValue({
        userId: mockUserId,
        orgId: null,
      });

      await expect(requireAuthContext("org")).rejects.toThrow(
        "No active circle",
      );
    });

    it("throws if user is not authenticated", async () => {
      (auth as unknown as jest.Mock).mockResolvedValue({
        userId: null,
        orgId: null,
      });

      await expect(requireAuthContext("user")).rejects.toThrow("Unauthorized");
    });
  });

});
