import {
  ToolError,
  correctRound,
  describeGame,
  getCircleSummary,
  getGame,
  getGameSituation,
  getHeadToHead,
  getGameStory,
  getYearInBlitz,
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
import { getHeadToHeadForUser } from "../queries/playerProfile";
import { getCircleRecordsForOrg } from "../queries/circleRecords";
import { getCircleStandingsForOrg } from "../queries/circleStandings";
import { loadBadgeGames } from "../queries/badges";
import { getYearHistoryForUser } from "../queries/yearInBlitz";
import { tellGameStory } from "../ai/gameStory";
import { isFeatureEnabledForUser } from "@/featureFlags";

jest.mock("@clerk/nextjs/server", () => ({ clerkClient: jest.fn() }));
jest.mock("../db/db", () => ({
  __esModule: true,
  default: {
    user: { findMany: jest.fn(), findUnique: jest.fn() },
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
jest.mock("../queries/playerProfile", () => ({
  getHeadToHeadForUser: jest.fn(),
  getPlayerProfileForUser: jest.fn(),
}));
jest.mock("../queries/circleRecords", () => ({ getCircleRecordsForOrg: jest.fn() }));
jest.mock("../queries/circleStandings", () => ({ getCircleStandingsForOrg: jest.fn() }));
jest.mock("../queries/badges", () => ({
  BADGE_GAMES_WINDOW: 300,
  loadBadgeGames: jest.fn(),
  getBadgesForUser: jest.fn(),
}));
jest.mock("../queries/yearInBlitz", () => ({
  getCircleYearGames: jest.fn(),
  getYearHistoryForUser: jest.fn(),
}));
jest.mock("../ai/gameStory", () => ({ tellGameStory: jest.fn() }));
jest.mock("@/featureFlags", () => ({ isFeatureEnabledForUser: jest.fn() }));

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
    expect(described.commentary).toEqual(["mike took round 1 with 20."]);
  });
});

const scored = (mike: number, sarah: number, gran: number, round = 1) => ({
  id: `r${round}`,
  round,
  revision: 0,
  scores: [
    { userId: "u_mike", guestId: null, blitzPileRemaining: null, totalCardsPlayed: null, typedScore: mike },
    { userId: "u_sarah", guestId: null, blitzPileRemaining: null, totalCardsPlayed: null, typedScore: sarah },
    { userId: null, guestId: "g_gran", blitzPileRemaining: null, totalCardsPlayed: null, typedScore: gran },
  ],
});

describe("getGameSituation", () => {
  it("adds Circle record watch to a game in progress", async () => {
    jest.mocked(getGameById).mockResolvedValue(
      game({ rounds: [scored(10, 5, 0, 1), scored(30, 2, 1, 2)] as never }),
    );
    jest.mocked(getCircleRecordsForOrg).mockResolvedValue([
      { kind: "highestRound", value: 28, gameId: "old", playerName: "sarah", roundNumber: 3, at: new Date() },
    ]);
    const result = await getGameSituation(caller, { game_id: "g1" });
    expect(result.leader).toBe("mike");
    expect(result.lead_margin).toBe(33);
    expect(result.players[0]).toMatchObject({ name: "mike", points_to_win: 35, pace: 20 });
    expect(result.summary).toContain("mike's 30 beats the Circle record round of 28.");
  });

  it("leaves out Circle records for a player no longer in the Circle", async () => {
    jest.mocked(getGameById).mockResolvedValue(
      game({ rounds: [scored(10, 5, 0, 1), scored(30, 2, 1, 2)] as never }),
    );
    const result = await getGameSituation({ ...caller, circles: [] }, { game_id: "g1" });
    expect(getCircleRecordsForOrg).not.toHaveBeenCalled();
    expect(result.summary.join(" ")).not.toMatch(/record/);
    expect(result.leader).toBe("mike");
  });
});

describe("getHeadToHead", () => {
  it("asks which player when a name matches several", async () => {
    jest.mocked(getHeadToHeadForUser).mockResolvedValue({
      status: "ambiguous",
      candidates: [
        { id: "a", name: "Sam", gamesTogether: 2 },
        { id: "b", name: "Samira", gamesTogether: 1 },
      ],
    });
    await expect(getHeadToHead(caller, { opponent: "sa" })).rejects.toThrow(
      'More than one player matches "sa": Sam, Samira. Which one?',
    );
  });

  it("lists who the caller has played when nobody matches", async () => {
    jest.mocked(getHeadToHeadForUser).mockResolvedValue({
      status: "not_found",
      opponents: [{ id: "a", name: "sarah", gamesTogether: 4 }],
    });
    await expect(getHeadToHead(caller, { opponent: "zed" })).rejects.toThrow(
      /You've played: sarah\./,
    );
  });
});

describe("getCircleSummary", () => {
  it("reads standings, records and recent form for the caller's Circle", async () => {
    jest.mocked(getCircleStandingsForOrg).mockResolvedValue({
      organizationId: "org_family",
      standings: [
        { displayName: "sarah", gamesPlayed: 4, winCount: 3, decidedGames: 4, winRate: 75 },
        { displayName: "mike", gamesPlayed: 4, winCount: 1, decidedGames: 4, winRate: 25 },
      ] as never,
      headToHead: [],
    });
    jest.mocked(getCircleRecordsForOrg).mockResolvedValue([
      { kind: "fastestWin", value: 4, gameId: "g9", playerName: "sarah", roundNumber: null, at: new Date("2026-11-01") },
    ]);
    const finishedGame = (id: string, day: number, winnerId: string) => ({
      gameId: id,
      finishedAt: new Date(Date.UTC(2026, 10, day)).toISOString(),
      winnerId,
      winThreshold: 75,
      players: [{ id: "u_mike", name: "mike" }, { id: "u_sarah", name: "sarah" }],
      scoresByRound: {},
      deltasByRound: {},
      blitzByRound: {},
    });
    jest.mocked(loadBadgeGames).mockResolvedValue([
      finishedGame("a", 1, "u_mike"),
      finishedGame("b", 2, "u_sarah"),
      finishedGame("c", 3, "u_sarah"),
    ]);
    const result = await getCircleSummary(caller, {});
    expect(result.records[0].sentence).toBe("Fastest win: sarah in 4 rounds.");
    expect(result.recent_winners).toEqual(["sarah", "sarah", "mike"]);
    expect(result.summary).toEqual([
      "All-time win rates: sarah 75 percent, mike 25 percent.",
      "sarah is the one to beat: 2 wins in the last 3 games.",
      "sarah won the last game.",
      "That's 2 in a row for sarah.",
    ]);
  });
});

describe("recordRound", () => {
  it("maps spoken names to the roster and saves through writeRound", async () => {
    const saved = {
      ok: true as const,
      round: {} as never,
      write: {
        kind: "created" as const,
        gameId: "g1",
        gameKind: "CIRCLE",
        roundNumber: 1,
        playerCount: 3,
        entryMode: "cards" as const,
      },
      transition: null,
    };
    jest.mocked(writeRound).mockResolvedValue(saved);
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
    expect(followUpRoundWrite).toHaveBeenCalledWith(saved, {
      clerkUserId: "clerk_mike",
      posthog,
      source: "mcp",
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
    jest.mocked(writeRound).mockResolvedValue({
      ok: true,
      round: {} as never,
      write: {
        kind: "corrected",
        gameId: "g1",
        gameKind: "CIRCLE",
        roundNumber: 1,
        playerCount: 3,
        entryMode: "cards",
      },
      transition: null,
    });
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

describe("getGameStory", () => {
  it("refuses callers without game stories turned on", async () => {
    jest.mocked(prisma.user.findUnique).mockResolvedValue({ email: "m@example.test" } as never);
    jest.mocked(isFeatureEnabledForUser).mockResolvedValue(false);
    await expect(getGameStory(caller, { game_id: "g1" })).rejects.toThrow(/aren't turned on/);
    expect(isFeatureEnabledForUser).toHaveBeenCalledWith("llm-features", {
      clerkUserId: "clerk_mike",
      email: "m@example.test",
      username: "mike",
    });
    expect(tellGameStory).not.toHaveBeenCalled();
  });

  it("tells the shared story of a finished game", async () => {
    jest.mocked(prisma.user.findUnique).mockResolvedValue({ email: "m@example.test" } as never);
    jest.mocked(isFeatureEnabledForUser).mockResolvedValue(true);
    jest.mocked(getGameById).mockResolvedValue(game({ isFinished: true }));
    jest.mocked(tellGameStory).mockResolvedValue({ story: "Gran snuck it.", createdAt: new Date() });
    const result = await getGameStory(caller, { game_id: "g1" });
    expect(result.story).toBe("Gran snuck it.");
    expect(tellGameStory).toHaveBeenCalledWith(expect.objectContaining({ id: "g1" }), "clerk_mike", "game_story");
  });

  it("has no story for a game in progress", async () => {
    jest.mocked(prisma.user.findUnique).mockResolvedValue({ email: "m@example.test" } as never);
    jest.mocked(isFeatureEnabledForUser).mockResolvedValue(true);
    await expect(getGameStory(caller, { game_id: "g1" })).rejects.toThrow(/isn't finished/);
  });
});

describe("getYearInBlitz", () => {
  it("defaults to the current recap year and refuses the future", async () => {
    jest.mocked(getYearHistoryForUser).mockResolvedValue([]);
    const result = await getYearInBlitz(caller, {}, new Date("2026-12-05T12:00:00Z"));
    expect(getYearHistoryForUser).toHaveBeenCalledWith("u_mike", 2026);
    expect(result.summary).toEqual(["You didn't finish a game in 2026."]);
    await expect(
      getYearInBlitz(caller, { year: 2027 }, new Date("2026-12-05T12:00:00Z")),
    ).rejects.toThrow("2027 hasn't happened yet.");
  });
});
