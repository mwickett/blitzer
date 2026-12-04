import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// Must be named `mock*`: jest.mock factories are hoisted above imports.
const mockCapture = jest.fn();
jest.mock("posthog-js/react", () => ({
  usePostHog: () => ({ capture: mockCapture }),
}));

import {
  ScoreCalculator,
  roundScore,
  signedScore,
} from "@/components/marketing/ScoreCalculator";

beforeEach(() => mockCapture.mockReset());

const left = (name: string) =>
  screen.getByRole("textbox", { name: `${name}: Blitz cards left` });
const played = (name: string) =>
  screen.getByRole("textbox", { name: `${name}: cards played` });
const score = (name: string) =>
  screen.getByRole("status", { name: `${name}'s score` });

describe("roundScore", () => {
  it("is cards played less twice the Blitz cards left, once both are in", () => {
    expect(roundScore({ left: 0, played: 14 })).toBe(14);
    expect(roundScore({ left: 2, played: 11 })).toBe(7);
    expect(roundScore({ left: 6, played: 3 })).toBe(-9);
    expect(roundScore({ left: 3, played: null })).toBeNull();
    expect(roundScore({ left: null, played: 8 })).toBeNull();
  });

  it("signs scores with a true minus", () => {
    expect(signedScore(7)).toBe("+7");
    expect(signedScore(0)).toBe("0");
    expect(signedScore(-9)).toBe("−9");
  });
});

describe("ScoreCalculator", () => {
  it("scores each player as their numbers go in", async () => {
    const user = userEvent.setup();
    render(<ScoreCalculator />);

    await user.type(left("Player 1"), "0");
    await user.type(played("Player 1"), "14");
    await user.type(left("Player 2"), "6");
    await user.type(played("Player 2"), "3");

    expect(score("Player 1")).toHaveTextContent("+14");
    expect(score("Player 2")).toHaveTextContent("−9");
    expect(score("Player 3")).toHaveTextContent("");
  });

  it("keeps each count to what a round allows", async () => {
    const user = userEvent.setup();
    render(<ScoreCalculator />);

    await user.type(left("Player 1"), "15");
    await user.type(played("Player 1"), "4x5");

    expect(left("Player 1")).toHaveValue("10");
    expect(played("Player 1")).toHaveValue("40");
  });

  it("labels each player's fields with the name typed in", async () => {
    const user = userEvent.setup();
    render(<ScoreCalculator />);

    await user.type(
      screen.getByRole("textbox", { name: "Player 1 name" }),
      "Ana",
    );

    expect(left("Ana")).toBeInTheDocument();
    expect(score("Ana")).toBeInTheDocument();
  });

  it("seats two to eight players and keeps numbers across changes", async () => {
    const user = userEvent.setup();
    render(<ScoreCalculator />);
    const rows = () => screen.getAllByRole("status", { name: /score$/ });
    const count = () => screen.getByRole("status", { name: "Players" });
    const remove = screen.getByRole("button", { name: "Remove a player" });
    const add = screen.getByRole("button", { name: "Add a player" });
    expect(rows()).toHaveLength(4);
    expect(count()).toHaveTextContent("4");

    await user.type(left("Player 4"), "2");
    await user.click(remove);
    expect(rows()).toHaveLength(3);
    await user.click(remove);
    expect(rows()).toHaveLength(2);
    expect(remove).toBeDisabled();

    for (let i = 0; i < 6; i++) await user.click(add);
    expect(rows()).toHaveLength(8);
    expect(count()).toHaveTextContent("8");
    expect(add).toBeDisabled();
    expect(left("Player 4")).toHaveValue("2");
  });

  it("points out a round nobody ended", async () => {
    const user = userEvent.setup();
    render(<ScoreCalculator />);
    await user.click(screen.getByRole("button", { name: "Remove a player" }));
    await user.click(screen.getByRole("button", { name: "Remove a player" }));

    await user.type(left("Player 1"), "1");
    await user.type(played("Player 1"), "9");
    await user.type(left("Player 2"), "3");
    await user.type(played("Player 2"), "8");
    expect(screen.getByText(/Nobody has 0 left yet/)).toBeInTheDocument();

    await user.clear(left("Player 1"));
    await user.type(left("Player 1"), "0");
    expect(screen.queryByText(/Nobody has 0 left yet/)).not.toBeInTheDocument();
  });

  it("clears the numbers and keeps the names", async () => {
    const user = userEvent.setup();
    render(<ScoreCalculator />);
    await user.type(
      screen.getByRole("textbox", { name: "Player 1 name" }),
      "Ana",
    );
    await user.type(left("Ana"), "2");
    await user.type(played("Ana"), "11");

    await user.click(screen.getByRole("button", { name: "Clear the round" }));

    expect(left("Ana")).toHaveValue("");
    expect(played("Ana")).toHaveValue("");
    expect(score("Ana")).toHaveTextContent("");
  });

  it("counts a visit's first scored round once, with no names", async () => {
    const user = userEvent.setup();
    render(<ScoreCalculator />);
    await user.type(
      screen.getByRole("textbox", { name: "Player 1 name" }),
      "Ana",
    );
    expect(mockCapture).not.toHaveBeenCalled();

    await user.type(left("Ana"), "2");
    await user.type(played("Ana"), "11");
    await user.type(left("Player 2"), "0");
    await user.type(played("Player 2"), "12");

    expect(mockCapture).toHaveBeenCalledTimes(1);
    expect(mockCapture).toHaveBeenCalledWith("score_calculator_used", {
      player_count: 4,
    });
  });

  it("keeps working when analytics fails", async () => {
    mockCapture.mockImplementation(() => {
      throw new Error("blocked");
    });
    const user = userEvent.setup();
    render(<ScoreCalculator />);

    await user.type(left("Player 1"), "0");
    await user.type(played("Player 1"), "7");

    expect(score("Player 1")).toHaveTextContent("+7");
  });
});
