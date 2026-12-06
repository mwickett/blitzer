import { render, screen } from "@testing-library/react";
import GameView, { generateMetadata } from "../[id]/page";
import { getGameById } from "@/server/queries/games";
import { getPredictionProfilesForGame } from "@/server/queries/predictionProfiles";
import { isLlmFeaturesEnabled } from "@/featureFlags";
import { getCircleRecordsForOrg } from "@/server/queries/circleRecords";
import { getBadgesForUser } from "@/server/queries/badges";
import { BADGES } from "@/lib/scoring/badges";

jest.mock("@/server/queries/games", () => ({ getGameById: jest.fn() }));
jest.mock("@/server/queries/predictionProfiles", () => ({
  getPredictionProfilesForGame: jest.fn().mockResolvedValue({}),
}));
jest.mock("@/server/queries/preferences", () => ({
  getScoreEntryMode: jest.fn().mockResolvedValue("cards"),
}));
jest.mock("@/server/queries/circleRecords", () => ({
  getCircleRecordsForOrg: jest.fn().mockResolvedValue([]),
}));
jest.mock("@/server/queries/badges", () => ({
  getBadgesForUser: jest.fn().mockResolvedValue([]),
}));
jest.mock("@/featureFlags", () => ({ isLlmFeaturesEnabled: jest.fn().mockResolvedValue(false) }));
jest.mock("../[id]/GameStory", () => ({
  __esModule: true,
  default: ({ game }: { game: { id: string } }) => <div data-testid="story" data-game={game.id} />,
  GameStorySkeleton: () => null,
}));
jest.mock("../[id]/KeyMoments", () => ({
  __esModule: true,
  default: ({ canUpload }: { canUpload: boolean }) => (
    <div data-testid="key-moments" data-upload={String(canUpload)} />
  ),
}));
jest.mock("@clerk/nextjs/server", () => ({
  auth: jest.fn().mockResolvedValue({ userId: "clerk-a", orgId: "circle" }),
}));
jest.mock("@/components/scoring/ScoringShell", () => ({
  ScoringShell: (props: {
    isFinished: boolean;
    canEdit: boolean;
    rounds: unknown[];
    recapEnabled?: boolean;
    spotlight?: React.ReactNode;
    extras?: React.ReactNode;
  }) => (
    // The page's own sections ride inside the shell, above its pinned action.
    <div
      data-testid="scoring"
      data-recap={String(!!props.recapEnabled)}
      data-finished={props.isFinished}
      data-editable={props.canEdit}
      data-rounds={props.rounds.length}
    >
      <div data-testid="spotlight">{props.spotlight}</div>
      <div data-testid="extras">{props.extras}</div>
    </div>
  ),
}));

beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.BLOB_READ_WRITE_TOKEN;
});

it("keeps historical rounds editable when a legacy finalization flag disagrees with final totals", async () => {
  (getGameById as jest.Mock).mockResolvedValue({
    id: "game",
    kind: "CIRCLE",
    organizationId: "circle",
    isFinished: true,
    winnerId: "a",
    endedAt: new Date(),
    winThreshold: 50,
    players: ["a", "b"].map((id) => ({
      id,
      userId: id,
      user: { username: id, clerk_user_id: `clerk-${id}` },
    })),
    rounds: [30, 30, -20].map((points, index) => ({
      id: `r${index}`,
      round: index + 1,
      revision: 0,
      scores: [
        {
          userId: "a",
          totalCardsPlayed: Math.max(0, points),
          blitzPileRemaining: points < 0 ? 10 : 0,
        },
        { userId: "b", totalCardsPlayed: 4, blitzPileRemaining: 0 },
      ],
    })),
  });
  render(await GameView({ params: Promise.resolve({ id: "game" }) }));
  expect(screen.getByTestId("scoring")).toHaveAttribute(
    "data-finished",
    "false",
  );
  expect(screen.getByTestId("scoring")).toHaveAttribute(
    "data-editable",
    "true",
  );
  expect(screen.getByTestId("scoring")).toHaveAttribute("data-rounds", "3");
  expect(getPredictionProfilesForGame).toHaveBeenCalled();
});

it.each([false, true])(
  "skips optional prediction history for %s completed/initial-entry views",
  async (finished) => {
    (getGameById as jest.Mock).mockResolvedValue({
      id: "game",
      kind: "CIRCLE",
      organizationId: "circle",
      isFinished: finished,
      winnerId: finished ? "a" : null,
      endedAt: finished ? new Date() : null,
      winThreshold: 25,
      players: ["a", "b"].map((id) => ({
        id,
        userId: id,
        user: { username: id, clerk_user_id: `clerk-${id}` },
      })),
      rounds: finished
        ? [
            {
              id: "r1",
              revision: 0,
              round: 1,
              scores: [
                { userId: "a", totalCardsPlayed: 30, blitzPileRemaining: 0 },
                { userId: "b", totalCardsPlayed: 4, blitzPileRemaining: 0 },
              ],
            },
          ]
        : [],
    });
    render(await GameView({ params: Promise.resolve({ id: "game" }) }));
    expect(getPredictionProfilesForGame).not.toHaveBeenCalled();
    expect(screen.getByTestId("scoring")).toHaveAttribute(
      "data-finished",
      String(finished),
    );
  },
);

it.each([
  [true, true, true],
  [true, false, false],
  [false, true, false],
])("finished=%s with llm-features=%s shows the game story: %s", async (finished, enabled, shown) => {
  (isLlmFeaturesEnabled as jest.Mock).mockResolvedValue(enabled);
  (getGameById as jest.Mock).mockResolvedValue({
    id: "game",
    kind: "CIRCLE",
    organizationId: "circle",
    isFinished: finished,
    winnerId: finished ? "a" : null,
    endedAt: null,
    winThreshold: finished ? 25 : 75,
    players: ["a", "b"].map((id) => ({
      id,
      userId: id,
      user: { username: id, clerk_user_id: `clerk-${id}` },
    })),
    rounds: [{
      id: "r1",
      revision: 0,
      round: 1,
      scores: [
        { userId: "a", totalCardsPlayed: 30, blitzPileRemaining: 0 },
        { userId: "b", totalCardsPlayed: 4, blitzPileRemaining: 0 },
      ],
    }],
  });
  render(await GameView({ params: Promise.resolve({ id: "game" }) }));
  expect(screen.queryByTestId("story") !== null).toBe(shown);
  // Players get spoken recaps between rounds instead.
  expect(screen.getByTestId("scoring")).toHaveAttribute("data-recap", String(!finished && enabled));
});

it("does not offer recaps or check flags for spectators of a game in progress", async () => {
  const { auth } = jest.requireMock("@clerk/nextjs/server");
  (auth as jest.Mock).mockResolvedValueOnce({ userId: "clerk-z", orgId: "elsewhere" });
  (isLlmFeaturesEnabled as jest.Mock).mockResolvedValue(true);
  (getGameById as jest.Mock).mockResolvedValue({
    id: "game", kind: "CIRCLE", organizationId: "circle", isFinished: false, winnerId: null, endedAt: null, winThreshold: 75,
    players: ["a", "b"].map((id) => ({ id, userId: id, user: { username: id, clerk_user_id: `clerk-${id}` } })),
    rounds: [],
  });
  render(await GameView({ params: Promise.resolve({ id: "game" }) }));
  expect(screen.getByTestId("scoring")).toHaveAttribute("data-recap", "false");
  expect(isLlmFeaturesEnabled).not.toHaveBeenCalled();
});

it("shows key-moment photos only once Blob storage is configured", async () => {
  (getGameById as jest.Mock).mockResolvedValue({
    id: "game",
    kind: "CIRCLE",
    organizationId: "circle",
    winThreshold: 75,
    players: ["a", "b"].map((id) => ({ id, userId: id, user: { username: id, clerk_user_id: `clerk-${id}` } })),
    rounds: [],
  });
  render(await GameView({ params: Promise.resolve({ id: "game" }) }));
  expect(screen.queryByTestId("key-moments")).not.toBeInTheDocument();

  process.env.BLOB_READ_WRITE_TOKEN = "test-only";
  render(await GameView({ params: Promise.resolve({ id: "game" }) }));
  expect(await screen.findByTestId("key-moments")).toHaveAttribute("data-upload", "true");
});

describe("Circle records", () => {
  const finishedGame = {
    id: "game",
    kind: "CIRCLE",
    organizationId: "circle",
    isFinished: true,
    winnerId: "a",
    endedAt: new Date(),
    winThreshold: 25,
    players: ["a", "b"].map((id) => ({
      id,
      userId: id,
      user: { username: id, clerk_user_id: `clerk-${id}` },
    })),
    rounds: [
      {
        id: "r1",
        revision: 0,
        round: 1,
        scores: [
          { userId: "a", totalCardsPlayed: 30, blitzPileRemaining: 0 },
          { userId: "b", totalCardsPlayed: 4, blitzPileRemaining: 0 },
        ],
      },
    ],
  };
  const at = new Date("2026-10-01T00:00:00Z");

  it("stamps the records this finished game holds for members", async () => {
    (getGameById as jest.Mock).mockResolvedValue(finishedGame);
    (getCircleRecordsForOrg as jest.Mock).mockResolvedValue([
      { kind: "highestRound", value: 30, gameId: "game", playerName: "a", roundNumber: 1, at },
      { kind: "longestGame", value: 14, gameId: "older", playerName: null, roundNumber: null, at },
    ]);
    render(await GameView({ params: Promise.resolve({ id: "game" }) }));
    expect(getCircleRecordsForOrg).toHaveBeenCalledWith("circle");
    expect(screen.getByText("Circle record")).toBeInTheDocument();
    expect(screen.getByText("Highest round:")).toBeInTheDocument();
    expect(screen.queryByText("Longest game:")).not.toBeInTheDocument();
  });

  it("skips the records lookup for spectators", async () => {
    const { auth } = jest.requireMock("@clerk/nextjs/server");
    (auth as jest.Mock).mockResolvedValueOnce({ userId: "clerk-z", orgId: "elsewhere" });
    (getGameById as jest.Mock).mockResolvedValue(finishedGame);
    render(await GameView({ params: Promise.resolve({ id: "game" }) }));
    expect(getCircleRecordsForOrg).not.toHaveBeenCalled();
    expect(screen.queryByText("Circle record")).not.toBeInTheDocument();
  });
});

describe("new badges", () => {
  const game = (isFinished: boolean) => ({
    id: "game",
    kind: "PICKUP",
    organizationId: null,
    startedAt: new Date(),
    isFinished,
    winnerId: isFinished ? "a" : null,
    endedAt: null,
    winThreshold: 25,
    players: ["a", "b"].map((id) => ({
      id,
      userId: id,
      user: { username: id, clerk_user_id: `clerk-${id}` },
    })),
    rounds: [
      {
        id: "r1",
        revision: 0,
        round: 1,
        scores: [
          { userId: "a", totalCardsPlayed: isFinished ? 30 : 10, blitzPileRemaining: 0 },
          { userId: "b", totalCardsPlayed: 4, blitzPileRemaining: 0 },
        ],
      },
    ],
  });
  const progress = (id: string, gameIds: string[]) => ({
    badge: BADGES.find((b) => b.id === id)!,
    count: gameIds.length,
    firstGameId: gameIds[0],
    firstAt: "2026-10-01T00:00:00.000Z",
    tiers: gameIds.map((gameId) => ({ gameId, at: "2026-10-01T00:00:00.000Z" })),
    total: 10,
  });

  it("shows the viewer the badges this game earned them first", async () => {
    (getGameById as jest.Mock).mockResolvedValue(game(true));
    (getBadgesForUser as jest.Mock).mockResolvedValue([
      progress("winner", ["older", "game"]),
      progress("blitzer", ["older"]),
      { ...progress("snipe", ["game"]), tiers: [], total: null },
    ]);
    render(await GameView({ params: Promise.resolve({ id: "game" }) }));
    expect(getBadgesForUser).toHaveBeenCalledWith("a");
    expect(screen.getByRole("heading", { name: "New badges" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Winner · Silver.*for gold/ })).toHaveAttribute(
      "href",
      "/badges#badge-winner",
    );
    expect(screen.getByRole("link", { name: /Snipe/ })).toHaveAttribute("href", "/badges#badge-snipe");
    expect(screen.queryByText(/Blitzer/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See all badges and how to earn them" })).toHaveAttribute("href", "/badges");
  });

  it("skips badges for unfinished games and for viewers who didn't play", async () => {
    (getGameById as jest.Mock).mockResolvedValue(game(false));
    render(await GameView({ params: Promise.resolve({ id: "game" }) }));
    const { auth } = jest.requireMock("@clerk/nextjs/server");
    (auth as jest.Mock).mockResolvedValueOnce({ userId: "clerk-z", orgId: null });
    (getGameById as jest.Mock).mockResolvedValue(game(true));
    render(await GameView({ params: Promise.resolve({ id: "game" }) }));
    expect(getBadgesForUser).not.toHaveBeenCalled();
  });
});

describe("shared links", () => {
  const finishedGame = {
    id: "game",
    kind: "CIRCLE",
    organizationId: "circle",
    isFinished: true,
    winnerId: "a",
    endedAt: new Date(),
    winThreshold: 25,
    players: ["a", "b"].map((id) => ({
      id,
      userId: id,
      user: { username: id, clerk_user_id: `clerk-${id}` },
    })),
    rounds: [
      {
        id: "r1",
        revision: 0,
        round: 1,
        scores: [
          { userId: "a", totalCardsPlayed: 30, blitzPileRemaining: 0 },
          { userId: "b", totalCardsPlayed: 4, blitzPileRemaining: 0 },
        ],
      },
    ],
  };
  const signedOut = () => {
    const { auth } = jest.requireMock("@clerk/nextjs/server");
    (auth as jest.Mock).mockResolvedValueOnce({ userId: null, orgId: null });
  };

  it("previews a game under its own address with its result, unlisted", async () => {
    (getGameById as jest.Mock).mockResolvedValue(finishedGame);
    const meta = await generateMetadata({ params: Promise.resolve({ id: "game" }) });
    expect(meta.title).toBe("a won at Dutch Blitz, 30 to 4 — Blitzer");
    expect(meta.alternates?.canonical).toBe("/games/game");
    expect(meta.robots).toEqual({ index: false });
    expect(meta.openGraph).toMatchObject({
      url: "/games/game",
      title: "a won at Dutch Blitz, 30 to 4",
    });
    // The recap picture comes from opengraph-image.tsx, not the site image.
    expect(meta.openGraph?.images).toBeUndefined();
    expect(meta.twitter?.images).toBeUndefined();
  });

  it("keeps an unstarted pickup lobby's link generic", async () => {
    (getGameById as jest.Mock).mockResolvedValue({ ...finishedGame, kind: "PICKUP", startedAt: null });
    const meta = await generateMetadata({ params: Promise.resolve({ id: "game" }) });
    expect(meta.title).toBe("Game — Blitzer");
    expect(meta.openGraph).toBeUndefined();
  });

  it("shows signed-out viewers what Blitzer is and how to start a game", async () => {
    signedOut();
    (getGameById as jest.Mock).mockResolvedValue(finishedGame);
    render(await GameView({ params: Promise.resolve({ id: "game" }) }));
    expect(screen.getByRole("heading", { name: "Scored with Blitzer" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start a game" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "How it works" })).toHaveAttribute("href", "/guide");
  });

  it("offers a guest arriving from their invite an account instead", async () => {
    signedOut();
    (getGameById as jest.Mock).mockResolvedValue(finishedGame);
    render(
      await GameView({
        params: Promise.resolve({ id: "game" }),
        searchParams: Promise.resolve({ invite: "1" }),
      }),
    );
    expect(screen.getByRole("heading", { name: "Make your next game count" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create a free account" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start a game" })).not.toBeInTheDocument();
  });

  it("leaves the card out for signed-in viewers", async () => {
    (getGameById as jest.Mock).mockResolvedValue(finishedGame);
    render(await GameView({ params: Promise.resolve({ id: "game" }) }));
    expect(screen.queryByText("Scored with Blitzer")).not.toBeInTheDocument();
  });
});
