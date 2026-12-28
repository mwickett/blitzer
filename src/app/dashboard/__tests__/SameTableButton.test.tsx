import { act, fireEvent, render, screen } from "@testing-library/react";
import { SameTableButton } from "../_components/SameTableButton";

const mockClone = jest.fn();
const mockCapture = jest.fn();
const mockRouter = { push: jest.fn() };

jest.mock("next/navigation", () => ({ useRouter: () => mockRouter }));
jest.mock("posthog-js/react", () => ({ usePostHog: () => ({ capture: mockCapture }) }));
jest.mock("@/server/mutations/games", () => ({
  cloneGame: (...args: unknown[]) => mockClone(...args),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockClone.mockResolvedValue("game-2");
});

describe("SameTableButton", () => {
  it("deals the same players into a new game and opens it", async () => {
    render(<SameTableButton gameId="game-1" playerCount={4} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Same table again" })); });

    expect(mockRouter.push).toHaveBeenCalledWith("/games/game-2");
    expect(mockClone).toHaveBeenCalledWith("game-1");
    // Counts only: no names, ids or game links in analytics.
    expect(mockCapture).toHaveBeenCalledWith("home_same_table_again", { player_count: 4 });
  });

  it("makes one game during a slow request and stays locked until it opens", async () => {
    let finish!: (id: string) => void;
    mockClone.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    render(<SameTableButton gameId="game-1" playerCount={4} />);

    const button = screen.getByRole("button", { name: "Same table again" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(mockClone).toHaveBeenCalledTimes(1);
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent("Dealing…");

    await act(async () => { finish("game-2"); });
    expect(mockRouter.push).toHaveBeenCalledWith("/games/game-2");
    expect(button).toBeDisabled();
  });

  it("says why the game could not start and lets the player try again", async () => {
    mockClone.mockRejectedValueOnce(new Error("A player is no longer in this Circle"));
    render(<SameTableButton gameId="game-1" playerCount={4} />);

    fireEvent.click(screen.getByRole("button", { name: "Same table again" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("A player is no longer in this Circle");
    expect(mockRouter.push).not.toHaveBeenCalled();

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Same table again" })); });
    expect(mockRouter.push).toHaveBeenCalledWith("/games/game-2");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("still starts the game when analytics throws", async () => {
    mockCapture.mockImplementation(() => {
      throw new Error("blocked");
    });
    render(<SameTableButton gameId="game-1" playerCount={2} />);

    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Same table again" })); });
    expect(mockRouter.push).toHaveBeenCalledWith("/games/game-2");
  });
});
