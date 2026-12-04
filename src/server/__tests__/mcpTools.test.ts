import {
  ToolError,
  correctRound,
  describeGame,
  getGame,
  recordRound,
  startGame,
  type McpCaller,
} from "../mcp/tools";
import { mcpResourceUrl } from "../mcp/config";
import prisma from "../db/db";
import { getGameById, type GameDetail } from "../queries/games";
import { writeRound } from "../scoring/writeRound";
import { followUpRoundWrite } from "../scoring/followUpRoundWrite";
import { createCircleGame } from "../games/createCircleGame";
import { getOrgMemberClerkIds } from "../clerkOrgs";

jest.mock("@clerk/nextjs/server", () => ({ clerkClient: jest.fn() }));
jest.mock("../db/db", () => ({
  __esModule: true,
  default: {
    user: { findMany: jest.fn() },
    game: { findFirst: jest.fn(), findMany: jest.fn() },
  },
}));
jest.mock("../queries/games", () => ({ getGameById: jest.fn() }));
jest.mock("../scoring/writeRound", () => ({ writeRound: jest.fn() }));
jest.mock("../scoring/followUpRoundWrite", () => ({
  followUpRoundWrite: jest.fn(),
}));
jest.mock("../games/createCircleGame", () => ({ createCircleGame: jest.fn() }));
jest.mock("../clerkOrgs", () => ({
  getOrgMemberClerkIds: jest.fn(),
  getUserCircles: jest.fn(),
}));
jest.mock("../users/provision", () => ({ resolveClerkUser: jest.fn() }));

const posthog = { captureImmediate: jest.fn() };
const caller: McpCaller = {
  clerkUserId: "clerk_mike",
  user: { id: "u_mike", username: "mike" },
  circles: [{ id: "org_family", name: "Family" }],
  posthog,
};

function player(
  id: string,
  name: string,
  guest = false,
): GameDetail["players"][number] {
  return {
    id: `gp_${id}`,
    gameId: "g1",
    userId: guest ? null : id,
    guestId: guest ? id : null,
    accentColor: null,
    deck: null,
    user: guest
      ? null
      : ({ id, username: name, clerk_user_id: `clerk_${name}` } as never),
    guestUser: guest ? ({ id, name } as never) : null,
  } as GameDetail["players"][number];
}

function game(overrides: Partial<GameDetail> = {}): GameDetail {
  return {
    id: "g1",
    kind: "CIRCLE",
    organizationId: "org_family",
    startedAt: new Date(),
    isFinished: false,
    winnerId: null,
    winThreshold: 75,
    players: [player("u_mike", "mike"), player("u_sarah", "sarah"), player("g_gran", "Gran", true)],
    rounds: [],
    ...overrides,
  } as GameDetail;
}

const roundOne = [
  { player: "Mike", blitz_pile_left: 0, cards_played: 20 },
  { player: "sarah", blitz_pile_left: 3, cards_played: 8 },
  { player: "gran", blitz_pile_left: 1, cards_played: 5 },
];

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getGameById).mockResolvedValue(game());
});

describe("mcpResourceUrl", () => {
  it("prefers MCP_RESOURCE_URL, then the app URL, then the site", () => {
    expect(mcpResourceUrl({ MCP_RESOURCE_URL: "https://x.test/mcp" } as never)).toBe(
      "https://x.test/mcp",
    );
    expect(
      mcpResourceUrl({ NEXT_PUBLIC_APP_URL: "http://localhost:3000" } as never),
    ).toBe("http://localhost:3000/mcp");
    expect(mcpResourceUrl({} as never)).toBe("https://www.blitzer.fun/mcp");
  });
});

describe("describeGame", () => {
  it("orders players by total and says the standings aloud", () => {
    const described = describeGame(
      game({
        rounds: [
          {
            id: "r1",
            round: 1,
            revision: 0,
            scores: [
              { userId: "u_mike", guestId: null, blitzPileRemaining: 0, totalCardsPlayed: 20, typedScore: null },
              { userId: "u_sarah", guestId: null, blitzPileRemaining: 3, totalCardsPlayed: 8, typedScore: null },
              { userId: null, guestId: "g_gran", blitzPileRemaining: null, totalCardsPlayed: null, typedScore: 4 },
            ],
          },
        ] as never,
      }),
    );
    expect(described.players.map((p) => [p.name, p.total])).toEqual([
      ["mike", 20],
      ["Gran", 4],
      ["sarah", 2],
    ]);
    expect(described.next_round).toBe(2);
    expect(described.rounds).toEqual([{ round_number: 1, revision: 0 }]);
    expect(described.summary).toBe(
      "After round 1: mike 20, Gran 4, sarah 2. First to 75 wins.",
    );
  });
});

describe("recordRound", () => {
  it("maps spoken names to the roster and saves through writeRound", async () => {
    jest.mocked(writeRound).mockResolvedValue({
      ok: true,
      round: {} as never,
      transition: null,
    });
    await recordRound(caller, { game_id: "g1", round_number: 1, scores: roundOne });

    expect(writeRound).toHaveBeenCalledWith(
      prisma,
      { userId: "clerk_mike", orgId: "org_family" },
      {
        kind: "create",
        gameId: "g1",
        roundNumber: 1,
        scores: [
          { userId: "u_mike", blitzPileRemaining: 0, totalCardsPlayed: 20, typedScore: undefined },
          { userId: "u_sarah", blitzPileRemaining: 3, totalCardsPlayed: 8, typedScore: undefined },
          { guestId: "g_gran", blitzPileRemaining: 1, totalCardsPlayed: 5, typedScore: undefined },
        ],
      },
    );
    expect(followUpRoundWrite).toHaveBeenCalledWith(null, {
      clerkUserId: "clerk_mike",
      posthog,
    });
  });

  it("refuses a round that leaves a player out", async () => {
    await expect(
      recordRound(caller, { game_id: "g1", round_number: 1, scores: roundOne.slice(0, 2) }),
    ).rejects.toThrow("Every player needs a score. Missing: Gran.");
    expect(writeRound).not.toHaveBeenCalled();
  });

  it("names the players when it can't find one", async () => {
    await expect(
      recordRound(caller, {
        game_id: "g1",
        round_number: 1,
        scores: [...roundOne.slice(0, 2), { player: "Bob", round_total: 3 }],
      }),
    ).rejects.toThrow('No player in this game called "Bob". Choose from: mike, sarah, Gran.');
  });

  it("hides games outside the caller's Circles and games", async () => {
    jest.mocked(getGameById).mockResolvedValue(game({ organizationId: "org_other" }));
    await expect(
      recordRound(
        { ...caller, clerkUserId: "clerk_outsider" },
        { game_id: "g1", round_number: 1, scores: roundOne },
      ),
    ).rejects.toThrow("No game with that id.");
    expect(writeRound).not.toHaveBeenCalled();
  });

  it("lets a player read but not score a game from a Circle they left", async () => {
    jest.mocked(getGameById).mockResolvedValue(game({ organizationId: "org_other" }));
    await expect(getGame(caller, { game_id: "g1" })).resolves.toMatchObject({
      game_id: "g1",
    });
    await expect(
      recordRound(caller, { game_id: "g1", round_number: 1, scores: roundOne }),
    ).rejects.toThrow("Only members of this game's Circle can score it.");
    expect(writeRound).not.toHaveBeenCalled();
  });

  it("refuses scoring an unstarted pickup lobby the caller is in", async () => {
    jest.mocked(getGameById).mockResolvedValue(
      game({ kind: "PICKUP", organizationId: null, startedAt: null }),
    );
    await expect(
      recordRound(caller, { game_id: "g1", round_number: 1, scores: roundOne }),
    ).rejects.toThrow("This pickup game hasn't started yet.");
  });

  it("turns a conflict into advice about the other tools", async () => {
    jest.mocked(writeRound).mockResolvedValue({
      ok: false,
      reason: "round_conflict",
      message: "Round 1 was already recorded. Refresh to review its scores.",
    });
    await expect(
      recordRound(caller, { game_id: "g1", round_number: 1, scores: roundOne }),
    ).rejects.toThrow(/correct_round/);
  });
});

describe("correctRound", () => {
  it("edits the round at the revision the agent read", async () => {
    jest.mocked(getGameById).mockResolvedValue(
      game({ rounds: [{ id: "r1", round: 1, revision: 2, scores: [] }] as never }),
    );
    jest.mocked(writeRound).mockResolvedValue({ ok: true, round: {} as never, transition: null });
    await correctRound(caller, {
      game_id: "g1",
      round_number: 1,
      round_revision: 1,
      scores: roundOne,
    });
    // Passed through unchanged: writeRound refuses it as stale, instead of
    // adopting revision 2 and undoing someone else's edit.
    expect(jest.mocked(writeRound).mock.calls[0][2]).toMatchObject({
      kind: "edit",
      roundId: "r1",
      expectedRevision: 1,
    });
  });

  it("refuses a round that was never recorded", async () => {
    await expect(
      correctRound(caller, {
        game_id: "g1",
        round_number: 4,
        round_revision: 0,
        scores: roundOne,
      }),
    ).rejects.toThrow("Round 4 hasn't been recorded.");
  });
});

describe("startGame", () => {
  beforeEach(() => {
    jest.mocked(getOrgMemberClerkIds).mockResolvedValue(new Set(["clerk_mike", "clerk_sarah"]));
    jest.mocked(prisma.user.findMany).mockResolvedValue([
      { id: "u_mike", username: "mike" },
      { id: "u_sarah", username: "sarah" },
    ] as never);
  });

  it("creates a Circle game from member names and guest names", async () => {
    jest.mocked(createCircleGame).mockResolvedValue({ ok: true, gameId: "g1" });
    await startGame(caller, { players: ["Mike", "u_sarah"], guests: ["Gran"], win_threshold: 50 });
    expect(createCircleGame).toHaveBeenCalledWith(
      { clerkUserId: "clerk_mike", prismaUserId: "u_mike", orgId: "org_family", posthog, source: "mcp" },
      {
        users: [
          { id: "u_mike" },
          { id: "u_sarah" },
          { id: "guest-0", username: "Gran", isGuest: true },
        ],
        winThreshold: 50,
      },
    );
  });

  it("asks which Circle when the caller has several", async () => {
    await expect(
      startGame(
        { ...caller, circles: [...caller.circles, { id: "org_work", name: "Work" }] },
        { players: ["mike"] },
      ),
    ).rejects.toThrow(/pass circle_id/);
  });

  it("refuses a Circle the caller is not in", async () => {
    await expect(
      startGame(caller, { circle_id: "org_other", players: ["mike"] }),
    ).rejects.toBeInstanceOf(ToolError);
    expect(createCircleGame).not.toHaveBeenCalled();
  });
});

describe("getGame", () => {
  it("finds the caller's latest started, unfinished game", async () => {
    jest.mocked(prisma.game.findFirst).mockResolvedValue({ id: "g1" } as never);
    await getGame(caller, {});
    expect(jest.mocked(prisma.game.findFirst).mock.calls[0][0]).toMatchObject({
      where: { isFinished: false, startedAt: { not: null } },
    });
  });

  it("says when there is nothing in progress", async () => {
    jest.mocked(prisma.game.findFirst).mockResolvedValue(null);
    await expect(getGame(caller, {})).rejects.toThrow(/start_game/);
  });
});
