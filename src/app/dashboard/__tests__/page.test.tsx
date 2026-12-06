import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import Dashboard from "../page";

const mockRequireSignedIn = jest.fn();
const mockGetDashboard = jest.fn();
const mockGetHomeTable = jest.fn();
jest.mock("@/server/pageAuth", () => ({ requireSignedIn: () => mockRequireSignedIn() }));
jest.mock("@/server/queries/stats", () => ({ getDashboard: () => mockGetDashboard() }));
jest.mock("@/server/queries/gameList", () => ({
  getHomeTableForViewer: (...args: unknown[]) => mockGetHomeTable(...args),
}));
// A client button around a server action; covered by its own test
jest.mock("../_components/SameTableButton", () => ({
  SameTableButton: ({ gameId }: { gameId: string }) => (
    <button data-game={gameId}>Same table again</button>
  ),
}));
// An async server component; covered by its own test
jest.mock("../_components/CircleCtaSection", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("../_components/DashboardGrid", () => ({
  __esModule: true,
  default: ({ intro, heading, initialLayout }: { intro: ReactNode; heading: ReactNode; initialLayout: unknown }) => (
    <div data-testid="grid" data-layout={JSON.stringify(initialLayout)}>
      {heading}
      {intro}
    </div>
  ),
}));

// Seasonal, so the dashboard test only checks who it is offered to.
jest.mock("@/components/YearInBlitzBanner", () => ({
  __esModule: true,
  default: () => <div data-testid="year-in-blitz" />,
}));

const layout = { cards: ["record"] };
const dashboard = (gamesCount: number) => ({ stats: { games: { gamesCount } }, layout });

async function renderPage(element: Promise<ReactNode>) {
  return render(<>{await element}</>);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockRequireSignedIn.mockResolvedValue({ userId: "user_1", orgId: "org_1" });
  mockGetDashboard.mockResolvedValue(dashboard(4));
  mockGetHomeTable.mockResolvedValue(null);
});

const seat = (name: string, score: number) => ({
  key: `user:${name}`,
  name,
  color: "#356f9f",
  mark: name[0],
  score,
});
const listGame = {
  id: "game-1",
  kind: "CIRCLE" as const,
  status: "active" as const,
  startedAt: "2026-12-06T01:00:00Z",
  roundCount: 3,
  players: [seat("sarah", 43), seat("jonah", 38)],
  winnerName: null,
  note: null,
  tag: null,
};

describe("Dashboard page", () => {
  it("links Circle members to their standings and passes the saved layout", async () => {
    await renderPage(Dashboard());
    expect(screen.getByRole("link", { name: "Circle standings" })).toHaveAttribute("href", "/circles");
    expect(mockGetHomeTable).toHaveBeenCalledWith({ userId: "user_1", orgId: "org_1" });
    expect(screen.getByTestId("grid")).toHaveAttribute("data-layout", JSON.stringify(layout));
    expect(screen.queryByText("Your stats start with your first game.")).not.toBeInTheDocument();
  });

  it("omits the standings link for pickup-only players", async () => {
    mockRequireSignedIn.mockResolvedValue({ userId: "user_1", orgId: null });
    await renderPage(Dashboard());
    expect(screen.getByText("Your stats")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Circle standings" })).not.toBeInTheDocument();
  });

  it("prompts a new player to start their first game", async () => {
    mockGetDashboard.mockResolvedValue(dashboard(0));
    await renderPage(Dashboard());
    expect(screen.getByText("Your stats start with your first game.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start a game" })).toHaveAttribute("href", "/games/new");
    expect(screen.queryByTestId("year-in-blitz")).not.toBeInTheDocument();
  });

  it("leads with the game in progress, one tap from its next round", async () => {
    mockGetHomeTable.mockResolvedValue({
      kind: "active",
      game: listGame,
      winThreshold: 75,
      standings: listGame.players,
    });
    await renderPage(Dashboard());
    const table = screen.getByRole("region", { name: "Game in progress" });
    expect(table).toHaveTextContent("In progress · Round 4 · First to 75");
    expect(screen.getByRole("heading", { level: 2, name: "sarah leads by 5" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to the game" })).toHaveAttribute("href", "/games/game-1");
    // The table comes before the stats.
    expect(
      table.compareDocumentPosition(screen.getByTestId("grid")) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("offers the last table again when nothing is in progress", async () => {
    mockGetHomeTable.mockResolvedValue({
      kind: "last",
      game: { ...listGame, status: "completed", winnerName: "sarah" },
      endedAt: "2026-12-05T03:00:00Z",
    });
    await renderPage(Dashboard());
    const table = screen.getByRole("region", { name: "Play again" });
    expect(table).toHaveTextContent("Last game · Dec 5");
    expect(screen.getByRole("heading", { level: 2, name: "sarah won. Again?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Same table again" })).toHaveAttribute("data-game", "game-1");
    expect(screen.getByRole("link", { name: "New table" })).toHaveAttribute("href", "/games/new");
  });

  it("opens a game that has no rounds yet at round 1", async () => {
    mockGetHomeTable.mockResolvedValue({
      kind: "active",
      game: { ...listGame, roundCount: 0 },
      winThreshold: 100,
      standings: listGame.players.map((player) => ({ ...player, score: 0 })),
    });
    await renderPage(Dashboard());
    expect(screen.getByRole("heading", { level: 2, name: "Round 1 is waiting" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Enter round 1" })).toHaveAttribute("href", "/games/game-1");
  });

  it("offers Year in Blitz to players with games", async () => {
    await renderPage(Dashboard());
    expect(screen.getByTestId("year-in-blitz")).toBeInTheDocument();
  });

  it("does not load stats for a signed-out visitor", async () => {
    mockRequireSignedIn.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(Dashboard()).rejects.toThrow("NEXT_REDIRECT");
    expect(mockGetDashboard).not.toHaveBeenCalled();
  });
});
