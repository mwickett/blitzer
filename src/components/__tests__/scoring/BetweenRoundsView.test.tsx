import { act, fireEvent, render, screen } from "@testing-library/react";
import { BetweenRoundsView } from "../../scoring/BetweenRoundsView";
import { type PlayerWithScore } from "../../scoring/types";

// Stub the heavy visual children — they pull in recharts and aren't part of
// the behavior under test (CTA + edit affordance gating). The pinned action
// and RoundHistoryTable stay real because they're the gated elements.
jest.mock("../../scoring/GraphCarousel", () => ({
  GraphCarousel: () => <div />,
}));
jest.mock("../../scoring/graphs/ScoreProgressionCard", () => ({
  ScoreProgressionCard: () => <div />,
}));
jest.mock("../../scoring/graphs/HotColdCard", () => ({
  HotColdCard: () => <div />,
}));
jest.mock("../../scoring/graphs/WinProbabilityCard", () => ({
  WinProbabilityCard: () => <div />,
}));
const mockCapture = jest.fn();
jest.mock("posthog-js/react", () => ({
  usePostHog: () => ({ capture: mockCapture }),
}));

const players: PlayerWithScore[] = [
  {
    id: "p1",
    name: "Alice",
    color: "#ff0000",
    isGuest: false,
    userId: "p1",
    score: 30,
  },
  {
    id: "p2",
    name: "Bob",
    color: "#0000ff",
    isGuest: false,
    userId: "p2",
    score: 10,
  },
];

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
  players,
  rounds,
  winThreshold: 75,
  nextRoundNumber: 2,
  onEnterScores: jest.fn(),
  onEditRound: jest.fn(),
};

describe("BetweenRoundsView standings", () => {
  it("leads with who is ahead, then the ranked table and the page's sections", () => {
    render(<BetweenRoundsView {...baseProps} extras={<p>Game note</p>} />);
    expect(
      screen.getByRole("heading", { level: 2, name: "Alice leads by 20" }),
    ).toBeInTheDocument();
    expect(screen.getByText("After round 1 · First to 75")).toBeInTheDocument();
    const rows = document.querySelectorAll("[data-standing]");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Alice");
    expect(rows[0]).toHaveTextContent("45 to go");
    expect(rows[1]).toHaveTextContent("Bob");
    expect(rows[1]).toHaveTextContent("20 back");
    expect(screen.getByText("Game note")).toBeInTheDocument();
  });

  it("says when the leaders are level", () => {
    render(
      <BetweenRoundsView
        {...baseProps}
        players={players.map((player) => ({ ...player, score: 30 }))}
        rounds={[
          {
            ...rounds[0],
            scores: rounds[0].scores.map((score) => ({
              ...score,
              blitzPileRemaining: 0,
              totalCardsPlayed: 30,
            })),
          },
        ]}
      />,
    );
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Alice and Bob are level on 30",
      }),
    ).toBeInTheDocument();
  });
});

describe("BetweenRoundsView spectator mode", () => {
  beforeEach(() => mockCapture.mockReset());

  it("opens score entry even when optional analytics throws", () => {
    mockCapture.mockImplementation(() => { throw new Error("Analytics unavailable"); });
    const onEnterScores = jest.fn();
    render(<BetweenRoundsView {...baseProps} onEnterScores={onEnterScores} />);
    fireEvent.click(screen.getByRole("button", { name: "Enter round 2" }));
    expect(onEnterScores).toHaveBeenCalledTimes(1);
  });

  it("shows the enter-scores CTA and edit affordance by default", () => {
    render(<BetweenRoundsView {...baseProps} />);
    expect(screen.getByText(/Enter round 2/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Edit round 1" }),
    ).toBeInTheDocument();
  });

  it("hides the CTA and edit affordance when read-only (canEdit=false)", () => {
    render(<BetweenRoundsView {...baseProps} canEdit={false} />);
    // Standings/history still render (read-only), but no way to act
    expect(screen.queryByText(/Enter round 2/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Edit round 1" }),
    ).not.toBeInTheDocument();
  });
});

describe("BetweenRoundsView recap", () => {
  it("clears a played recap when a round is corrected", async () => {
    Object.assign(window, {
      speechSynthesis: { speak: jest.fn(), cancel: jest.fn() },
      SpeechSynthesisUtterance: class { constructor(public text: string) {} },
    });
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ text: "Alice leads!" }) });
    const { rerender } = render(<BetweenRoundsView {...baseProps} recapGameId="game-1" />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Play recap" })));
    expect(screen.getByText("Alice leads!")).toBeInTheDocument();

    rerender(<BetweenRoundsView {...baseProps} recapGameId="game-1" rounds={[{ ...rounds[0], revision: 1 }]} />);
    expect(screen.queryByText("Alice leads!")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Play recap" })).toBeInTheDocument();
  });
});
