import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ScoringShell } from "../../scoring/ScoringShell";
import { type RoundData } from "../../scoring/types";

const mockRouter = { refresh: jest.fn(), replace: jest.fn(), push: jest.fn() };
const mockCreate = jest.fn();
const mockEdit = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => mockRouter }));
jest.mock("posthog-js/react", () => ({
  usePostHog: () => ({ capture: jest.fn() }),
}));
jest.mock("@/server/mutations/rounds", () => ({
  createRoundForGame: (...args: unknown[]) => mockCreate(...args),
  updateRoundScores: (...args: unknown[]) => mockEdit(...args),
}));
jest.mock("@/server/mutations/preferences", () => ({
  saveScoreEntryMode: jest.fn().mockResolvedValue({ ok: true }),
}));
jest.mock("@/server/mutations/games", () => ({ cloneGame: jest.fn() }));
jest.mock("../../scoring/RaceTrack", () => ({ RaceTrack: () => null }));
jest.mock("../../scoring/Standings", () => ({ Standings: () => null }));
jest.mock("../../scoring/GraphCarousel", () => ({ GraphCarousel: () => null }));
jest.mock("../../scoring/graphs/ScoreProgressionCard", () => ({
  ScoreProgressionCard: () => null,
}));
jest.mock("../../scoring/graphs/HotColdCard", () => ({
  HotColdCard: () => null,
}));
jest.mock("../../scoring/graphs/WinProbabilityCard", () => ({
  WinProbabilityCard: () => null,
}));
jest.mock("../../scoring/CelebrationOverlay", () => ({
  CelebrationOverlay: ({ onComplete }: { onComplete: () => void }) => (
    <button onClick={onComplete}>Dismiss celebration</button>
  ),
}));

const players = [
  {
    id: "alice",
    userId: "alice",
    name: "Alice",
    color: "#ff0000",
    isGuest: false,
    score: 30,
  },
  {
    id: "bob",
    guestId: "bob",
    name: "Bob",
    color: "#0000ff",
    isGuest: true,
    score: 10,
  },
];
const firstRound: RoundData = {
  id: "r1",
  revision: 0,
  scores: [
    { userId: "alice", blitzPileRemaining: 0, totalCardsPlayed: 30 },
    { guestId: "bob", blitzPileRemaining: 5, totalCardsPlayed: 20 },
  ],
};
const props = {
  gameId: "game",
  players,
  rounds: [firstRound],
  currentRoundNumber: 2,
  winThreshold: 75,
  isFinished: false,
  sharedScoring: true,
};
const emptyProps = {
  ...props,
  rounds: [],
  currentRoundNumber: 1,
  players: players.map((player) => ({ ...player, score: 0 })),
};
function fillScores() {
  for (const [name, value] of [
    ["Alice Blitz left", "0"],
    ["Alice Cards played", "30"],
    ["Bob Blitz left", "5"],
    ["Bob Cards played", "20"],
  ]) {
    fireEvent.change(screen.getByRole("textbox", { name }), {
      target: { value },
    });
  }
}

beforeEach(() => {
  jest.clearAllMocks();
  mockCreate.mockImplementation(async (_game, number, scores) => ({
    ok: true,
    round: { id: `r${number}`, revision: 0, scores },
  }));
  mockEdit.mockImplementation(async (_game, id, scores, revision) => ({
    ok: true,
    round: { id, revision: revision + 1, scores },
  }));
});
afterEach(() => jest.useRealTimers());

it("labels every entry input and updates the remaining player count", () => {
  render(<ScoringShell {...emptyProps} />);
  expect(
    screen.getByRole("button", { name: "Save round · 4 boxes to go" }),
  ).toBeDisabled();
  fireEvent.change(screen.getByRole("textbox", { name: "Alice Blitz left" }), {
    target: { value: "0" },
  });
  fireEvent.change(
    screen.getByRole("textbox", { name: "Alice Cards played" }),
    { target: { value: "30" } },
  );
  expect(
    screen.getByRole("button", { name: "Save round · 2 boxes to go" }),
  ).toBeDisabled();
  for (const input of screen.getAllByRole("textbox"))
    expect(input).toHaveAccessibleName();
});

it("submits once and blocks next-round entry until the saved snapshot arrives", async () => {
  let finish!: (value: unknown) => void;
  mockCreate.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const { rerender } = render(<ScoringShell {...emptyProps} />);
  fillScores();
  const submit = screen.getByRole("button", { name: "Save round" });
  await act(async () => {
    fireEvent.click(submit);
    fireEvent.click(submit);
  });
  expect(mockCreate).toHaveBeenCalledTimes(1);
  expect(
    screen.getByRole("textbox", { name: "Alice Cards played" }),
  ).toBeDisabled();
  expect(
    screen.getByRole("textbox", { name: "Alice Cards played" }),
  ).toHaveValue("30");
  await act(async () => {
    finish({ ok: true, round: firstRound });
  });
  // The save response carries the refreshed page; no second request.
  expect(mockRouter.refresh).not.toHaveBeenCalled();
  expect(
    screen.getByRole("button", { name: "Enter round 2" }),
  ).toBeDisabled();
  expect(screen.getByRole("button", { name: "Edit round 1" })).toBeDisabled();
  rerender(<ScoringShell {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Enter round 2" }));
  expect(
    screen.getByRole("heading", { name: "Round 2" }),
  ).toBeInTheDocument();
  fillScores();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Save round" }));
  });
  expect(mockCreate.mock.calls[1][1]).toBe(2);
});

it("asks for the page again when the saved snapshot is slow to arrive", async () => {
  jest.useFakeTimers();
  try {
    mockCreate.mockResolvedValueOnce({ ok: true, round: firstRound });
    render(<ScoringShell {...emptyProps} />);
    fillScores();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save round" }));
    });
    expect(mockRouter.refresh).not.toHaveBeenCalled();
    act(() => {
      jest.advanceTimersByTime(1_500);
    });
    expect(mockRouter.refresh).toHaveBeenCalledTimes(1);
  } finally {
    jest.useRealTimers();
  }
});

it("retains the entire draft on request failure and lets the user retry", async () => {
  mockCreate.mockRejectedValueOnce(new Error("Connection interrupted"));
  render(<ScoringShell {...emptyProps} />);
  fillScores();
  fireEvent.click(screen.getByRole("button", { name: "Save round" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Connection interrupted",
  );
  expect(
    screen.getByRole("textbox", { name: "Alice Cards played" }),
  ).toHaveValue("30");
  fireEvent.click(screen.getByRole("button", { name: "Save round" }));
  await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(2));
  expect(mockCreate.mock.calls[1]).toEqual(mockCreate.mock.calls[0]);
});

it("requires explicit reconciliation before a conflicting create becomes an edit", async () => {
  mockCreate.mockResolvedValueOnce({
    ok: false,
    reason: "round_conflict",
    message: "Round already recorded",
  });
  const { rerender } = render(<ScoringShell {...emptyProps} />);
  fillScores();
  fireEvent.click(screen.getByRole("button", { name: "Save round" }));
  await screen.findByRole("alert");
  expect(screen.getByRole("button", { name: /Save round/ })).toBeDisabled();
  fireEvent.click(
    screen.getByRole("button", { name: "Refresh current scores" }),
  );
  expect(mockRouter.refresh).toHaveBeenCalledTimes(1);
  expect(mockEdit).not.toHaveBeenCalled();
  const latest = {
    ...firstRound,
    revision: 3,
    scores: firstRound.scores.map((score) => ({
      ...score,
      totalCardsPlayed: 25,
    })),
  };
  rerender(<ScoringShell {...props} rounds={[latest]} />);
  expect(
    screen.getByRole("textbox", { name: "Alice Cards played" }),
  ).toHaveValue("30");
  expect(
    screen.getByRole("table", { name: "Round 1: cards played / blitz left" }),
  ).toBeInTheDocument();
  fireEvent.click(
    screen.getByRole("button", { name: "Edit saved round using my draft" }),
  );
  expect(mockEdit).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() =>
    expect(mockEdit).toHaveBeenCalledWith("game", "r1", firstRound.scores, 3),
  );
});

it("keeps the captured revision after refresh and another tap on the open round", async () => {
  mockEdit.mockResolvedValueOnce({
    ok: false,
    reason: "round_conflict",
    message: "Review latest scores",
  });
  const { rerender } = render(<ScoringShell {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Edit round 1" }));
  fireEvent.change(
    screen.getByRole("textbox", { name: "Alice Cards played" }),
    { target: { value: "35" } },
  );
  rerender(
    <ScoringShell {...props} rounds={[{ ...firstRound, revision: 1 }]} />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Edit round 1" }));
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await screen.findByRole("alert");
  expect(mockEdit.mock.calls[0][3]).toBe(0);
  expect(
    screen.getByRole("textbox", { name: "Alice Cards played" }),
  ).toHaveValue("35");
});

it("prevents editor selection, cancellation and repeated saves while a write is pending", async () => {
  let finish!: (value: unknown) => void;
  mockEdit.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  render(
    <ScoringShell
      {...props}
      rounds={[firstRound, { ...firstRound, id: "r2" }]}
      currentRoundNumber={3}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Edit round 1" }));
  fireEvent.change(screen.getAllByRole("textbox")[1], {
    target: { value: "35" },
  });
  const save = screen.getByRole("button", { name: "Save changes" });
  await act(async () => {
    fireEvent.click(save);
    fireEvent.click(save);
  });
  expect(mockEdit).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Edit round 2" })).toBeDisabled();
  await act(async () => {
    finish({ ok: true, round: { ...firstRound, revision: 1 } });
  });
});

it("pauses polling for an open draft and preserves it when another device finishes", () => {
  jest.useFakeTimers();
  const { rerender } = render(<ScoringShell {...props} />);
  act(() => jest.advanceTimersByTime(5_000));
  expect(mockRouter.refresh).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Edit round 1" }));
  fireEvent.change(
    screen.getByRole("textbox", { name: "Alice Cards played" }),
    { target: { value: "35" } },
  );
  act(() => jest.advanceTimersByTime(10_000));
  expect(mockRouter.refresh).toHaveBeenCalledTimes(1);
  const endedAt = new Date().toISOString();
  rerender(
    <ScoringShell {...props} isFinished winnerId="alice" endedAt={endedAt} />,
  );
  expect(
    screen.getByRole("textbox", { name: "Alice Cards played" }),
  ).toHaveValue("35");
  expect(
    screen.queryByRole("button", { name: "Dismiss celebration" }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  fireEvent.click(screen.getByRole("button", { name: "Dismiss celebration" }));
  rerender(
    <ScoringShell {...props} isFinished winnerId="alice" endedAt={endedAt} />,
  );
  expect(
    screen.queryByRole("button", { name: "Dismiss celebration" }),
  ).not.toBeInTheDocument();
  rerender(<ScoringShell {...props} />);
  rerender(
    <ScoringShell
      {...props}
      isFinished
      winnerId="bob"
      endedAt={new Date(Date.now() + 1_000).toISOString()}
    />,
  );
  expect(
    screen.getByRole("button", { name: "Dismiss celebration" }),
  ).toBeInTheDocument();
});

it("moves a second phone off round 1 once someone else saves it", () => {
  jest.useFakeTimers();
  const { rerender } = render(<ScoringShell {...emptyProps} />);
  act(() => jest.advanceTimersByTime(5_000));
  expect(mockRouter.refresh).toHaveBeenCalledTimes(1);

  rerender(<ScoringShell {...props} />);

  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  expect(screen.getByText("Round 1 was saved on another phone.")).toHaveFocus();
  fireEvent.click(screen.getByRole("button", { name: "Enter round 2" }));
  expect(screen.getByRole("heading", { name: "Round 2" })).toBeInTheDocument();
  expect(screen.queryByText(/on another phone/)).not.toBeInTheDocument();
});

it("keeps scores already typed when someone else saves the round first", () => {
  jest.useFakeTimers();
  const { rerender } = render(<ScoringShell {...emptyProps} />);
  const box = () => screen.getByRole("textbox", { name: "Alice Cards played" });
  fireEvent.change(box(), { target: { value: "12" } });
  act(() => jest.advanceTimersByTime(10_000));
  expect(mockRouter.refresh).not.toHaveBeenCalled();

  rerender(<ScoringShell {...props} />);
  expect(box()).toHaveValue("12");
  expect(screen.getByRole("status")).toHaveTextContent(
    "Round 1 was saved on another phone. Your unsaved scores are still here.",
  );

  // Clearing the box to retype it must not close the pad under the player.
  fireEvent.change(box(), { target: { value: "" } });
  expect(box()).toHaveValue("");
  fireEvent.click(screen.getByRole("button", { name: "See the saved scores" }));
  expect(
    screen.getByRole("button", { name: "Enter round 2" }),
  ).toBeInTheDocument();
});

it("keeps the pad open for someone who has only typed a minus sign", () => {
  const { rerender } = render(<ScoringShell {...emptyProps} entryMode="total" />);
  fireEvent.click(screen.getByRole("button", { name: "Minus" }));

  rerender(<ScoringShell {...props} entryMode="total" />);

  expect(
    screen.getByRole("textbox", { name: "Alice Round score" }),
  ).toHaveValue("−");
});

it("keeps checking for updates after switching away from the boxes typed in", () => {
  jest.useFakeTimers();
  render(<ScoringShell {...emptyProps} />);
  fireEvent.change(
    screen.getByRole("textbox", { name: "Alice Cards played" }),
    { target: { value: "12" } },
  );
  fireEvent.click(screen.getByRole("button", { name: /^Round totals/ }));
  act(() => jest.advanceTimersByTime(5_000));
  expect(mockRouter.refresh).toHaveBeenCalledTimes(1);
});

it("shows the result when a correction ends the game behind an untouched pad", () => {
  const { rerender } = render(<ScoringShell {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Enter round 2" }));
  const corrected = [{ ...firstRound, revision: 1 }];

  rerender(
    <ScoringShell
      {...props}
      rounds={corrected}
      isFinished
      winnerId="alice"
      endedAt={new Date().toISOString()}
    />,
  );
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  expect(
    screen.getByText("The game was finished on another phone."),
  ).toBeInTheDocument();
  expect(screen.queryByText(/unsaved scores/)).not.toBeInTheDocument();

  // Reopened by another correction: the old pad doesn't come back.
  rerender(<ScoringShell {...props} rounds={corrected} />);
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
});

it("adds a new round to the corrected totals", () => {
  const { rerender } = render(<ScoringShell {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Enter round 2" }));
  rerender(
    <ScoringShell
      {...props}
      rounds={[
        {
          ...firstRound,
          revision: 1,
          scores: [
            { userId: "alice", blitzPileRemaining: 0, totalCardsPlayed: 38 },
            firstRound.scores[1],
          ],
        },
      ]}
    />,
  );
  fillScores();
  const alice = screen
    .getByRole("textbox", { name: "Alice Cards played" })
    .closest("li");
  expect(alice).toHaveTextContent("38→then68");
});

it("keeps the conflict on screen when the boxes are cleared", async () => {
  mockCreate.mockResolvedValueOnce({
    ok: false,
    reason: "round_conflict",
    message: "Round already recorded",
  });
  const { rerender } = render(<ScoringShell {...emptyProps} />);
  fillScores();
  fireEvent.click(screen.getByRole("button", { name: "Save round" }));
  await screen.findByRole("alert");
  rerender(<ScoringShell {...props} />);
  for (const box of screen.getAllByRole("textbox"))
    fireEvent.change(box, { target: { value: "" } });

  expect(screen.getAllByRole("textbox")).toHaveLength(4);
  fireEvent.click(screen.getByRole("button", { name: "Use saved round" }));
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("does not replay celebrations for old completed games", () => {
  render(
    <ScoringShell
      {...props}
      isFinished
      winnerId="alice"
      endedAt={new Date(Date.now() - 60_000).toISOString()}
    />,
  );
  expect(
    screen.queryByRole("button", { name: "Dismiss celebration" }),
  ).not.toBeInTheDocument();
});

it("opens and cancels a round using the keyboard and restores focus", async () => {
  const user = userEvent.setup();
  render(<ScoringShell {...props} />);
  screen.getByRole("button", { name: "Show the math" }).focus();
  await user.tab();
  expect(screen.getByRole("region", { name: "Round scores" })).toHaveFocus();
  await user.tab();
  expect(screen.getByRole("button", { name: "Edit round 1" })).toHaveFocus();
  await user.keyboard("{Enter}");
  // The pad covers the page, so the focus moves into it; no box is
  // selected on a saved round until the player picks one.
  expect(screen.getByRole("form", { name: "Editing Round 1" })).toHaveFocus();
  await user.tab();
  expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
  await user.keyboard("{Enter}");
  expect(screen.getByRole("button", { name: "Edit round 1" })).toHaveFocus();
});

it("keeps eight long player names in readable, scrollable history columns", () => {
  const roster = Array.from({ length: 8 }, (_, index) => ({
    ...players[0],
    id: `p${index}`,
    userId: `p${index}`,
    name: `Player with a long name ${index}`,
  }));
  render(<ScoringShell {...props} players={roster} />);
  expect(screen.getAllByRole("columnheader")).toHaveLength(9);
  // Eight cards fit a phone as they are; only the math needs to scroll.
  expect(screen.getByRole("table")).not.toHaveStyle({ minWidth: "532px" });
  fireEvent.click(screen.getByRole("button", { name: "Show the math" }));
  expect(screen.getByRole("table")).toHaveStyle({ minWidth: "532px" });
  expect(screen.getByRole("region", { name: "Round scores" })).toHaveAttribute(
    "tabindex",
    "0",
  );
  fireEvent.click(screen.getByRole("button", { name: "Hide the math" }));
});
