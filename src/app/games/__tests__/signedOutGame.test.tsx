import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readPhoneGames, startPhoneGame } from "@/lib/phoneGames";
import { PhoneGameClaim } from "../new/PhoneGameClaim";
import { SignedOutGame } from "../new/SignedOutGame";

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn() };
const mockCapture = jest.fn();
const mockSave = jest.fn();
const mockServerWrite = jest.fn();

jest.mock("next/navigation", () => ({ useRouter: () => mockRouter }));
jest.mock("posthog-js/react", () => ({
  usePostHog: () => ({ capture: mockCapture }),
}));
jest.mock("@clerk/nextjs", () => ({
  SignInButton: ({ children }: { children: React.ReactNode }) => children,
  SignUpButton: ({
    children,
    forceRedirectUrl,
  }: {
    children: React.ReactNode;
    forceRedirectUrl: string;
  }) => <span data-testid={`sign-up:${forceRedirectUrl}`}>{children}</span>,
}));
jest.mock("@/server/mutations/phoneGames", () => ({
  savePhoneGameToAccount: (game: unknown) => mockSave(game),
}));
jest.mock("@/server/mutations/rounds", () => ({
  createRoundForGame: () => mockServerWrite(),
  updateRoundScores: () => mockServerWrite(),
}));
jest.mock("@/server/mutations/games", () => ({ cloneGame: jest.fn() }));
jest.mock("@/server/mutations/preferences", () => ({
  saveScoreEntryMode: () => mockServerWrite(),
}));
jest.mock("@/components/scoring/GraphCarousel", () => ({
  GraphCarousel: () => null,
}));

beforeEach(() => {
  jest.clearAllMocks();
  window.localStorage.clear();
  window.scrollTo = jest.fn();
});

const events = () => mockCapture.mock.calls.map(([event]) => event);

async function enterRound(
  user: ReturnType<typeof userEvent.setup>,
  entries: Record<string, [string, string]>,
) {
  for (const [name, [blitz, cards]] of Object.entries(entries)) {
    await user.click(screen.getByLabelText(`${name} Blitz left`));
    await user.keyboard(blitz);
    await user.click(screen.getByLabelText(`${name} Cards played`));
    await user.keyboard(cards);
  }
  await user.click(screen.getByRole("button", { name: /Save round/ }));
}

describe("SignedOutGame", () => {
  it("goes from names to a finished game without the server", async () => {
    const user = userEvent.setup();
    render(<SignedOutGame />);

    expect(
      screen.getByRole("button", { name: "Name everyone to start" }),
    ).toBeDisabled();
    await user.type(screen.getByLabelText("Your name"), "Ana");
    await user.type(screen.getByLabelText("Player 2 name"), "Bo");
    await user.click(screen.getByRole("button", { name: "50" }));
    await user.click(screen.getByRole("button", { name: "Start game · 2 players" }));

    await enterRound(user, { Ana: ["0", "30"], Bo: ["5", "20"] });
    expect(await screen.findByText(/only on this phone/)).toBeInTheDocument();
    expect(screen.getByTestId("sign-up:/games/new?save=1")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Enter round 2" }));
    await enterRound(user, { Ana: ["0", "30"], Bo: ["5", "20"] });
    expect(
      await screen.findByRole("heading", { name: "Ana wins" }),
    ).toBeInTheDocument();
    // Nothing that needs the game to be on the server.
    expect(screen.queryByText("Bring your guests along")).toBeNull();
    expect(screen.queryByText("Back to games")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Save this game" }));
    expect(events()).toEqual(
      expect.arrayContaining([
        "signed_out_game_started",
        "signed_out_round_recorded",
        "signed_out_game_finished",
        "signed_out_save_tapped",
      ]),
    );
    expect(
      events().filter((event) => event === "signed_out_game_finished"),
    ).toHaveLength(1);
    expect(mockServerWrite).not.toHaveBeenCalled();
  });

  it("goes back from the first round to change the players", async () => {
    startPhoneGame({ winThreshold: 100, names: ["Ana", "Bo", "Cy"] });
    const user = userEvent.setup();
    render(<SignedOutGame />);
    await user.click(screen.getByRole("button", { name: "Change players" }));

    expect(screen.getByLabelText("Your name")).toHaveValue("Ana");
    expect(screen.getByLabelText("Player 3 name")).toHaveValue("Cy");
    expect(screen.getByRole("button", { name: "100" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(readPhoneGames().games).toHaveLength(0);
  });

  it("hints when the host adds themselves as a player too", async () => {
    const user = userEvent.setup();
    render(<SignedOutGame />);
    await user.type(screen.getByLabelText("Your name"), "Ana");
    await user.type(screen.getByLabelText("Player 2 name"), "ana");
    const row = screen.getAllByRole("listitem")[1];
    expect(within(row).getByText(/Is this you\?/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Start game · 2 players" }),
    ).toBeEnabled();
  });
});

describe("PhoneGameClaim", () => {
  const claim = (saveNow: boolean) =>
    render(
      <PhoneGameClaim saveNow={saveNow}>
        <p>Setup</p>
      </PhoneGameClaim>,
    );

  it("stays out of the way when the phone holds no games", async () => {
    claim(true);
    expect(await screen.findByText("Setup")).toBeInTheDocument();
    expect(mockSave).not.toHaveBeenCalled();
  });

  it("saves every game on return from sign-up, then opens the last", async () => {
    const first = startPhoneGame({ winThreshold: 75, names: ["Ana", "Bo"] });
    const last = startPhoneGame({ winThreshold: 75, names: ["Ana", "Bo"] });
    mockSave.mockImplementation(async (game) => ({ ok: true, gameId: game.id }));
    claim(true);

    await waitFor(() =>
      expect(mockRouter.replace).toHaveBeenCalledWith(`/games/${last.id}`),
    );
    expect(mockSave.mock.calls.map(([game]) => game.id)).toEqual([
      first.id,
      last.id,
    ]);
    expect(readPhoneGames().games).toEqual([]);
    expect(screen.queryByText("Setup")).toBeNull();
  });

  it("asks before saving for someone who just signed in", async () => {
    const user = userEvent.setup();
    startPhoneGame({ winThreshold: 75, names: ["Ana", "Bo"] });
    claim(false);
    expect(await screen.findByText(/your game with Bo/)).toBeInTheDocument();
    expect(mockSave).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Not now" }));
    expect(screen.getByText("Setup")).toBeInTheDocument();
    expect(readPhoneGames().games).toHaveLength(1);
  });

  it("keeps the game and offers another try when saving fails", async () => {
    const user = userEvent.setup();
    const game = startPhoneGame({ winThreshold: 75, names: ["Ana", "Bo"] });
    mockSave.mockRejectedValueOnce(new Error("offline"));
    claim(true);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "still on this phone",
    );
    expect(readPhoneGames().games).toHaveLength(1);

    mockSave.mockResolvedValueOnce({ ok: true, gameId: game.id });
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalled());
    expect(readPhoneGames().games).toHaveLength(0);
  });
});
