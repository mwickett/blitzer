import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { GameOverView } from "../../scoring/GameOverView";
import { type PlayerWithScore } from "../../scoring/types";
import { type GameStats } from "@/lib/scoring/gameStats";

const mockCapture = jest.fn();
jest.mock("posthog-js/react", () => ({
  usePostHog: () => ({ capture: mockCapture }),
}));

jest.mock("../../scoring/GraphCarousel", () => ({
  GraphCarousel: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="graph-carousel">{children}</div>
  ),
}));
jest.mock("../../scoring/graphs/ScoreProgressionCard", () => ({
  ScoreProgressionCard: () => (
    <div data-testid="score-progression">Score Progression</div>
  ),
}));
jest.mock("../../scoring/graphs/HotColdCard", () => ({
  HotColdCard: () => <div data-testid="hot-cold">Hot & Cold</div>,
}));

const players: PlayerWithScore[] = [
  {
    id: "p1",
    name: "Alice",
    color: "#ff0000",
    isGuest: false,
    userId: "p1",
    score: 80,
  },
  {
    id: "p2",
    name: "Bob",
    color: "#0000ff",
    isGuest: false,
    userId: "p2",
    score: 40,
  },
];

const stats: GameStats = {
  roundsPlayed: 3,
  roundWins: { p1: 2, p2: 1 },
  blitzCounts: { p1: 2, p2: 0 },
  biggestRound: { delta: 30, playerName: "Alice", roundNumber: 2 },
  worstRound: { delta: -12, playerName: "Bob", roundNumber: 1 },
  totalBlitzes: 2,
  widestRound: { range: 22.5, playerName: "Alice", roundNumber: 2 },
  finalSpread: 15,
};

const rounds = [
  {
    id: "r1",
    revision: 0,
    scores: [
      { userId: "p1", blitzPileRemaining: 0, totalCardsPlayed: 30 },
      { userId: "p2", blitzPileRemaining: 5, totalCardsPlayed: 20 },
    ],
  },
];

const baseProps = {
  gameId: "game-1",
  winner: players[0],
  players,
  stats,
  rounds,
  winThreshold: 75,
  onRematch: jest.fn(),
  onBackToGames: jest.fn(),
};

describe("GameOverView spectator mode", () => {
  beforeEach(() => mockCapture.mockReset());

  it("lists named moments with the game's highlights", () => {
    render(<GameOverView {...baseProps} />);
    expect(screen.getByText("Short fuse")).toBeInTheDocument();
    expect(screen.getByText("Alice won in just 1 round.")).toBeInTheDocument();
  });

  it("leads with the result and the page's own sections", () => {
    render(
      <GameOverView
        {...baseProps}
        spotlight={<p>Circle record</p>}
        extras={<p>Game note</p>}
      />,
    );
    expect(
      screen.getByRole("heading", { level: 2, name: "Alice wins" }),
    ).toBeInTheDocument();
    expect(screen.getByText("80 points, 40 clear")).toBeInTheDocument();
    expect(screen.getByText("Circle record")).toBeInTheDocument();
    expect(screen.getByText("Game note")).toBeInTheDocument();
  });

  it("ranks the final standings with each player's round wins and blitzes", () => {
    render(<GameOverView {...baseProps} />);
    const rows = document.querySelectorAll("[data-standing]");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Alice");
    expect(rows[0]).toHaveTextContent("Winner");
    expect(rows[0]).toHaveTextContent("2 round wins · 2 blitzes");
    expect(rows[1]).toHaveTextContent("Bob");
    expect(rows[1]).toHaveTextContent("40 back");
    expect(rows[1]).toHaveTextContent("1 round win · 0 blitzes");
  });

  it("keeps the retrospective graphs on the finished screen", () => {
    render(<GameOverView {...baseProps} />);
    expect(screen.getByTestId("graph-carousel")).toBeInTheDocument();
    expect(screen.getByTestId("score-progression")).toBeInTheDocument();
    expect(screen.getByTestId("hot-cold")).toBeInTheDocument();
  });

  it("shows the widest round and final spread", () => {
    render(<GameOverView {...baseProps} />);
    expect(screen.getByText("+22.5")).toBeInTheDocument();
    expect(screen.getByText("Widest round")).toBeInTheDocument();
    expect(screen.getByText("+15")).toBeInTheDocument();
    expect(screen.getByText("Final spread")).toBeInTheDocument();
  });

  it("hides graphs when there are no rounds to plot", () => {
    render(<GameOverView {...baseProps} rounds={[]} />);
    expect(screen.queryByTestId("race-track")).not.toBeInTheDocument();
    expect(screen.queryByTestId("graph-carousel")).not.toBeInTheDocument();
  });

  it("creates a rematch even when optional analytics throws", async () => {
    mockCapture.mockImplementation(() => {
      throw new Error("Analytics unavailable");
    });
    const onRematch = jest.fn().mockResolvedValue(undefined);
    render(<GameOverView {...baseProps} onRematch={onRematch} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Play again" }),
    );
    await waitFor(() => expect(onRematch).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("returns to games even when optional analytics throws", () => {
    mockCapture.mockImplementation(() => {
      throw new Error("Analytics unavailable");
    });
    const onBackToGames = jest.fn();
    render(<GameOverView {...baseProps} onBackToGames={onBackToGames} />);
    fireEvent.click(screen.getByRole("button", { name: "Back to games" }));
    expect(onBackToGames).toHaveBeenCalledTimes(1);
  });

  it("shows member actions by default (interactive)", () => {
    render(<GameOverView {...baseProps} />);
    // Winner name appears in both the winner card and the standings row
    expect(screen.getAllByText("Alice").length).toBeGreaterThan(0);
    expect(screen.getByText("Play again")).toBeInTheDocument();
    expect(screen.getByText("Back to games")).toBeInTheDocument();
  });

  it("hides member actions when read-only (canEdit=false)", () => {
    render(<GameOverView {...baseProps} canEdit={false} />);
    // Result is still shown to spectators
    expect(screen.getAllByText("Alice").length).toBeGreaterThan(0);
    expect(screen.getByText(/^Game over/)).toBeInTheDocument();
    // ...but no mutating actions
    expect(
      screen.queryByText("Play again"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Back to games")).not.toBeInTheDocument();
  });

  it("keeps navigation but hides rematch when the game cannot be cloned", () => {
    render(<GameOverView {...baseProps} canRematch={false} />);
    expect(
      screen.queryByText("Play again"),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Back to games")).toBeInTheDocument();
  });

  it("creates one rematch and stays disabled while the new game opens", async () => {
    let finish!: () => void;
    const onRematch = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    render(<GameOverView {...baseProps} onRematch={onRematch} />);
    const button = screen.getByRole("button", {
      name: "Play again",
    });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(onRematch).toHaveBeenCalledTimes(1);
    expect(button).toBeDisabled();
    await act(async () => {
      finish();
    });
    expect(button).toBeDisabled();
    expect(screen.getByRole("button", { name: "Back to games" })).toBeDisabled();
  });

  it("surfaces a failed rematch and allows retry", async () => {
    const onRematch = jest
      .fn()
      .mockRejectedValueOnce(new Error("Network failure"))
      .mockResolvedValue(undefined);
    render(<GameOverView {...baseProps} onRematch={onRematch} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Play again" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Please try again",
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Play again" }),
    );
    await waitFor(() => expect(onRematch).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("GameOverView guest invites", () => {
  const withGuest: PlayerWithScore[] = [
    ...players,
    { id: "g1", name: "Gran", color: "#00aa00", isGuest: true, guestId: "g1", score: 20 },
  ];

  it("offers players an invite for each guest", () => {
    render(<GameOverView {...baseProps} players={withGuest} />);
    expect(screen.getByRole("button", { name: "Invite Gran to Blitzer" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Invite Alice/ })).not.toBeInTheDocument();
  });

  it("keeps invites out of the spectator view", () => {
    render(<GameOverView {...baseProps} players={withGuest} canEdit={false} />);
    expect(screen.queryByText("Bring your guests along")).not.toBeInTheDocument();
  });
});
