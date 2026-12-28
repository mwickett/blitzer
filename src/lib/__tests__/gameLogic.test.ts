import transformGameData, {
  ScoredGame,
  getGameCompletion,
} from "../gameLogic";

describe("transformGameData", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });
  // Helper function to create a mock game with players and scores
  const createMockGame = (
    players: Array<{ userId: string; username: string }>,
    rounds: Array<{
      roundNumber: number;
      scores: Array<{
        userId: string;
        blitzPileRemaining: number;
        totalCardsPlayed: number;
      }>;
    }>,
    winThreshold = 75
  ): ScoredGame => {
    const mockGame: ScoredGame = {
      isFinished: false,
      winThreshold,
      players: players.map((player) => ({
        id: `game-player-${player.userId}`,
        userId: player.userId,
        guestId: null,
        accentColor: null,
        user: { username: player.username },
        guestUser: null,
      })),
      rounds: rounds.map((round) => ({
        round: round.roundNumber,
        scores: round.scores.map((score) => ({ ...score, guestId: null })),
      })),
    };

    return mockGame;
  };

  it("should correctly calculate scores for a simple game", async () => {
    const mockGame = createMockGame(
      [
        { userId: "user1", username: "Player 1" },
        { userId: "user2", username: "Player 2" },
      ],
      [
        {
          roundNumber: 1,
          scores: [
            { userId: "user1", blitzPileRemaining: 5, totalCardsPlayed: 20 },
            { userId: "user2", blitzPileRemaining: 3, totalCardsPlayed: 15 },
          ],
        },
      ]
    );

    const result = await transformGameData(mockGame);

    expect(result).toHaveLength(2);
    expect(result).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "user1",
          username: "Player 1",
          scoresByRound: [10], // 20 - (5 * 2) = 10
          total: 10,
          isInLead: true,
        }),
        expect.objectContaining({
          id: "user2",
          username: "Player 2",
          scoresByRound: [9], // 15 - (3 * 2) = 9
          total: 9,
          isInLead: false,
        }),
      ])
    );
  });

  it("should handle multiple rounds and accumulate scores correctly", async () => {
    const mockGame = createMockGame(
      [
        { userId: "user1", username: "Player 1" },
        { userId: "user2", username: "Player 2" },
      ],
      [
        {
          roundNumber: 1,
          scores: [
            { userId: "user1", blitzPileRemaining: 5, totalCardsPlayed: 20 },
            { userId: "user2", blitzPileRemaining: 3, totalCardsPlayed: 15 },
          ],
        },
        {
          roundNumber: 2,
          scores: [
            { userId: "user1", blitzPileRemaining: 2, totalCardsPlayed: 25 },
            { userId: "user2", blitzPileRemaining: 0, totalCardsPlayed: 30 },
          ],
        },
      ]
    );

    const result = await transformGameData(mockGame);

    expect(result).toHaveLength(2);
    expect(result).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "user1",
          scoresByRound: [10, 21], // [20-(5*2), 25-(2*2)]
          total: 31,
          isInLead: false,
        }),
        expect.objectContaining({
          id: "user2",
          scoresByRound: [9, 30], // [15-(3*2), 30-(0*2)]
          total: 39,
          isInLead: true,
        }),
      ])
    );
  });

  it("should determine winner when score is above threshold (75)", async () => {
    const mockGame = createMockGame(
      [
        { userId: "user1", username: "Player 1" },
        { userId: "user2", username: "Player 2" },
      ],
      [
        {
          roundNumber: 1,
          scores: [
            { userId: "user1", blitzPileRemaining: 0, totalCardsPlayed: 40 },
            { userId: "user2", blitzPileRemaining: 1, totalCardsPlayed: 35 },
          ],
        },
        {
          roundNumber: 2,
          scores: [
            { userId: "user1", blitzPileRemaining: 0, totalCardsPlayed: 40 },
            { userId: "user2", blitzPileRemaining: 2, totalCardsPlayed: 38 },
          ],
        },
      ]
    );

    const result = await transformGameData(mockGame);

    const winner = result.find((player) => player.isWinner);
    expect(winner).toBeDefined();
    expect(winner?.id).toBe("user1");
    expect(winner?.total).toBeGreaterThanOrEqual(75);
  });

  it("should handle tied scores correctly", async () => {
    const mockGame = createMockGame(
      [
        { userId: "user1", username: "Player 1" },
        { userId: "user2", username: "Player 2" },
      ],
      [
        {
          roundNumber: 1,
          scores: [
            { userId: "user1", blitzPileRemaining: 2, totalCardsPlayed: 20 },
            { userId: "user2", blitzPileRemaining: 2, totalCardsPlayed: 20 },
          ],
        },
      ]
    );

    const result = await transformGameData(mockGame);

    const leadPlayers = result.filter((player) => player.isInLead);
    expect(leadPlayers).toHaveLength(2);
    expect(leadPlayers[0].total).toBe(leadPlayers[1].total);
  });

  describe("tie-breaking", () => {
    it("should break ties by fewest blitz cards remaining in the final round", async () => {
      // user1 has MORE blitz cards remaining in the final round (worse)
      // user2 has FEWER blitz cards remaining in the final round (better)
      // Without tie-breaking, user1 would win because it appears first in the array.
      // With proper tie-breaking, user2 should win.
      const mockGame = createMockGame(
        [
          { userId: "user1", username: "Player 1" },
          { userId: "user2", username: "Player 2" },
        ],
        [
          {
            roundNumber: 1,
            scores: [
              { userId: "user1", blitzPileRemaining: 0, totalCardsPlayed: 25 },
              { userId: "user2", blitzPileRemaining: 0, totalCardsPlayed: 25 },
            ],
          },
          {
            roundNumber: 2,
            scores: [
              { userId: "user1", blitzPileRemaining: 0, totalCardsPlayed: 25 },
              { userId: "user2", blitzPileRemaining: 0, totalCardsPlayed: 25 },
            ],
          },
          {
            roundNumber: 3,
            scores: [
              // Player 1: 28 points (blitzPile=2, cards=32 -> 32-4=28). Total = 78
              { userId: "user1", blitzPileRemaining: 2, totalCardsPlayed: 32 },
              // Player 2: 28 points (blitzPile=0, cards=28). Total = 78
              { userId: "user2", blitzPileRemaining: 0, totalCardsPlayed: 28 },
            ],
          },
        ]
      );

      const result = await transformGameData(mockGame);

      // Both players should be at 78
      const player1 = result.find((p) => p.id === "user1");
      const player2 = result.find((p) => p.id === "user2");
      expect(player1?.total).toBe(78);
      expect(player2?.total).toBe(78);

      // Player 2 should win because they had fewer blitz cards remaining (0 vs 2) in the final round
      expect(player2?.isWinner).toBe(true);
      expect(player1?.isWinner).toBe(false);
    });
  });

  it("identifies unfinished custom-threshold games that need finalization", () => {
    const mockGame = createMockGame(
      [
        { userId: "user1", username: "Player 1" },
        { userId: "user2", username: "Player 2" },
      ],
      [
        {
          roundNumber: 1,
          scores: [
            { userId: "user1", blitzPileRemaining: 0, totalCardsPlayed: 52 },
            { userId: "user2", blitzPileRemaining: 3, totalCardsPlayed: 20 },
          ],
        },
      ],
      50
    );

    expect(getGameCompletion(mockGame)).toEqual({
      winnerId: "user1",
      isGuestWinner: false,
      gameShouldBeFinalized: true,
    });
  });

  it("marks guest winners correctly without mutating games", async () => {
    const mockGame: ScoredGame = {
      isFinished: false,
      winThreshold: 75,
      players: [
        { id: "gp-guest", guestId: "guest-1", userId: null, accentColor: null, user: null, guestUser: { name: "Guest Winner" } },
        { id: "gp-user", userId: "user-1", guestId: null, accentColor: null, user: { username: "Player 1" }, guestUser: null },
      ],
      rounds: [{
        round: 1,
        scores: [
          { userId: null, guestId: "guest-1", blitzPileRemaining: 0, totalCardsPlayed: 80 },
          { userId: "user-1", guestId: null, blitzPileRemaining: 0, totalCardsPlayed: 20 },
        ],
      }],
    };

    const result = await transformGameData(mockGame);

    expect(result.find((player) => player.id === "guest-1")?.isWinner).toBe(
      true
    );
    expect(getGameCompletion(mockGame)).toEqual({
      winnerId: "guest-1",
      isGuestWinner: true,
      gameShouldBeFinalized: true,
    });
  });

  it("uses final cumulative totals for leaders after a negative round", () => {
    const game = createMockGame(
      [{ userId: "a", username: "A" }, { userId: "b", username: "B" }],
      [
        { roundNumber: 1, scores: [
          { userId: "a", totalCardsPlayed: 40, blitzPileRemaining: 0 },
          { userId: "b", totalCardsPlayed: 10, blitzPileRemaining: 0 },
        ] },
        { roundNumber: 2, scores: [
          { userId: "a", totalCardsPlayed: 0, blitzPileRemaining: 10 },
          { userId: "b", totalCardsPlayed: 20, blitzPileRemaining: 0 },
        ] },
      ],
    );
    expect(transformGameData(game).filter((p) => p.isInLead).map((p) => p.id)).toEqual(["b"]);
  });

  it("reopens an edited history when final totals fall below the threshold", () => {
    const game = createMockGame(
      [{ userId: "a", username: "A" }, { userId: "b", username: "B" }],
      [30, 30, -20].map((points, index) => ({ roundNumber: index + 1, scores: [
        { userId: "a", totalCardsPlayed: Math.max(0, points), blitzPileRemaining: points < 0 ? 10 : 0 },
        { userId: "b", totalCardsPlayed: 4, blitzPileRemaining: 0 },
      ] })),
      50,
    );
    expect(getGameCompletion(game).winnerId).toBeNull();
    expect(transformGameData(game).every((p) => !p.isWinner)).toBe(true);
  });

  describe("choosing the winner", () => {
    const players = ["ann", "bea", "cal"].map((id) => ({ userId: id, username: id }));
    /** One line per round: what each player scored, in seat order. */
    const played = (...rounds: [cards: number, pile: number][][]) =>
      createMockGame(
        players.slice(0, rounds[0].length),
        rounds.map((lines, index) => ({
          roundNumber: index + 1,
          scores: lines.map(([totalCardsPlayed, blitzPileRemaining], seat) => ({
            userId: players[seat].userId,
            totalCardsPlayed,
            blitzPileRemaining,
          })),
        })),
        50,
      );

    it("gives the game to the highest total when several players pass the target", () => {
      const game = played(
        [[30, 0], [40, 0], [30, 0]],
        [[21, 0], [22, 0], [25, 0]],
      );
      expect(getGameCompletion(game).winnerId).toBe("bea");
      expect(transformGameData(game).filter((p) => p.isWinner).map((p) => p.id)).toEqual(["bea"]);
    });

    it("ignores a small Blitz pile when the totals are not tied", () => {
      // Bea ends the last round with nothing left, but Ann has more points.
      const game = played([[40, 0], [30, 0]], [[24, 2], [21, 0]]);
      expect(getGameCompletion(game).winnerId).toBe("ann");
    });

    it("breaks a tie on the last round played, whatever order rounds are stored in", () => {
      // Tied on 50. Ann blitzed first, Bea blitzed last.
      const game = played([[30, 0], [32, 1]], [[24, 2], [20, 0]]);
      expect(getGameCompletion(game).winnerId).toBe("bea");
      game.rounds.reverse();
      expect(getGameCompletion(game).winnerId).toBe("bea");
    });

    it("lets a guest win a tie on the Blitz pile", () => {
      const game = played([[30, 0], [30, 0]], [[26, 3], [20, 0]]);
      game.players[1] = {
        ...game.players[1],
        userId: null,
        guestId: "gran",
        user: null,
        guestUser: { name: "Gran" },
      };
      game.rounds.forEach((round) => {
        round.scores[1] = { ...round.scores[1], userId: null, guestId: "gran" };
      });
      expect(getGameCompletion(game)).toMatchObject({ winnerId: "gran", isGuestWinner: true });
    });

    it("picks the same winner of an exact tie whatever the seating order", () => {
      const game = played([[30, 0], [30, 0]], [[25, 0], [25, 0]]);
      expect(getGameCompletion(game).winnerId).toBe("ann");
      game.players.reverse();
      expect(getGameCompletion(game).winnerId).toBe("ann");
    });

    it("counts a typed total as a full Blitz pile when breaking a tie", () => {
      const game = played([[30, 0], [30, 0]], [[25, 0], [29, 2]]);
      game.rounds[1].scores[0] = {
        userId: "ann",
        guestId: null,
        totalCardsPlayed: null,
        blitzPileRemaining: null,
        typedScore: 25,
      };
      expect(getGameCompletion(game).winnerId).toBe("bea");
    });

    it("only asks to finish a game that has a winner and is still open", () => {
      const won = played([[40, 0], [10, 2]], [[20, 0], [10, 2]]);
      expect(getGameCompletion(won).gameShouldBeFinalized).toBe(true);
      expect(getGameCompletion({ ...won, isFinished: true })).toMatchObject({
        winnerId: "ann",
        gameShouldBeFinalized: false,
      });
      const open = played([[20, 0], [10, 2]]);
      expect(getGameCompletion(open)).toEqual({
        winnerId: null,
        isGuestWinner: false,
        gameShouldBeFinalized: false,
      });
    });

    it("says a player with an account is not a guest winner, wherever they sit", () => {
      const game = played([[10, 1], [40, 0]], [[10, 1], [20, 0]]);
      game.players[0] = { ...game.players[0], userId: null, guestId: "gran" };
      expect(getGameCompletion(game)).toMatchObject({ winnerId: "bea", isGuestWinner: false });
    });
  });

  it("lists each player's rounds in playing order, with their name, colour and guest status", () => {
    const game: ScoredGame = {
      isFinished: false,
      winThreshold: 75,
      players: [
        { id: "s1", userId: "ann", guestId: null, accentColor: "#356f9f", user: { username: "Ann" }, guestUser: null },
        { id: "s2", userId: null, guestId: "gran", accentColor: null, user: null, guestUser: { name: "Gran" } },
      ],
      rounds: [
        { round: 2, scores: [
          { userId: "ann", guestId: null, totalCardsPlayed: 12, blitzPileRemaining: 0 },
          { userId: null, guestId: "gran", totalCardsPlayed: 9, blitzPileRemaining: 1 },
        ] },
        // Gran sat out the first round.
        { round: 1, scores: [
          { userId: "ann", guestId: null, totalCardsPlayed: 5, blitzPileRemaining: 0 },
        ] },
      ],
    };
    expect(transformGameData(game)).toEqual([
      { id: "ann", username: "Ann", isGuest: false, accentColor: "#356f9f", scoresByRound: [5, 12], total: 17, isInLead: true, isWinner: false },
      { id: "gran", username: "Gran", isGuest: true, accentColor: null, scoresByRound: [0, 7], total: 7, isInLead: false, isWinner: false },
    ]);
  });

  it("shows nobody in the lead before the first round", () => {
    const game = createMockGame([{ userId: "a", username: "A" }, { userId: "b", username: "B" }], []);
    expect(transformGameData(game).some((p) => p.isInLead || p.isWinner)).toBe(false);
  });
});
