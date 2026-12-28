import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  readPhoneGames,
  requestPhoneGameSave,
  savePhoneRound,
  setAsidePhoneGame,
  startPhoneGame,
  takePhoneGameSave,
} from "@/lib/phoneGames";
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
  }) => <div role="group" aria-label={`Sign up, then ${forceRedirectUrl}`}>
      {children}
    </div>,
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
  window.sessionStorage.clear();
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

/** A browser that keeps what it has and takes no changes. */
const refuseWrites = () => {
  const refuse = () => {
    throw new DOMException("full", "QuotaExceededError");
  };
  const spies = [
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(refuse),
    jest.spyOn(Storage.prototype, "removeItem").mockImplementation(refuse),
  ];
  return () => spies.forEach((spy) => spy.mockRestore());
};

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
    expect(
      screen.getByRole("group", { name: /then \/games\/new\?save=/ }),
    ).toBeInTheDocument();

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

  const finishedGame = async () => {
    const game = startPhoneGame({ winThreshold: 25, names: ["Ana", "Bo"] });
    await savePhoneRound(game.id, {
      roundNumber: 1,
      scores: game.players.map((player, index) => ({
        guestId: player.id,
        typedScore: index ? 5 : 30,
      })),
    });
    return game;
  };

  it("starts the next game clean, entering rounds the way the last one did", async () => {
    await finishedGame();
    const user = userEvent.setup();
    render(<SignedOutGame />);
    await user.click(screen.getByRole("button", { name: "Delete this game" }));
    await user.click(screen.getByRole("button", { name: "Play again" }));
    await user.click(screen.getByLabelText("Ana Round score"));
    await user.keyboard("10");
    await user.click(screen.getByLabelText("Bo Round score"));
    await user.keyboard("5");
    await user.click(screen.getByRole("button", { name: /Save round/ }));
    expect(
      await screen.findByRole("button", { name: "Delete this game" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Delete this game for good/)).toBeNull();
  });

  it("says so when the browser refuses a change", async () => {
    await finishedGame();
    const user = userEvent.setup();
    render(<SignedOutGame />);
    const allow = refuseWrites();
    await user.click(screen.getByRole("button", { name: "Play again" }));
    expect(screen.getByRole("alert")).toHaveTextContent("won't let Blitzer");
    await user.click(screen.getByRole("button", { name: "Delete this game" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByRole("alert")).toHaveTextContent("wouldn't delete");
    allow();
    await user.click(screen.getByRole("button", { name: "Keep it" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("sends the tapped game's token through sign-up", async () => {
    const game = await finishedGame();
    const user = userEvent.setup();
    render(<SignedOutGame />);
    const link = screen.getByRole("group", { name: /then/ });
    await user.click(screen.getByRole("button", { name: "Save this game" }));
    const token = link.getAttribute("aria-label")!.split("save=")[1];
    expect(takePhoneGameSave(token)?.id).toBe(game.id);
  });

  it("moves focus on when a lookalike is removed or cleared", async () => {
    const user = userEvent.setup();
    render(<SignedOutGame />);
    await user.type(screen.getByLabelText("Your name"), "Ana");
    await user.click(screen.getByRole("button", { name: "Add player" }));
    await user.type(screen.getByLabelText("Player 2 name"), "Ana");
    await user.click(screen.getByRole("button", { name: "Remove this player" }));
    expect(screen.getByRole("button", { name: "Add player" })).toHaveFocus();
    await user.type(screen.getByLabelText("Player 2 name"), "Ana");
    await user.click(screen.getByRole("button", { name: "Enter someone else" }));
    expect(screen.getByLabelText("Player 2 name")).toHaveFocus();
    expect(screen.getByLabelText("Player 2 name")).toHaveValue("");
  });
});

describe("PhoneGameClaim", () => {
  const claim = (saveToken?: string) =>
    render(
      <PhoneGameClaim saveToken={saveToken}>
        <p>Setup</p>
      </PhoneGameClaim>,
    );
  const start = (host: string, guest = "Bo") => {
    const game = startPhoneGame({ winThreshold: 75, names: [host, guest] });
    setAsidePhoneGame();
    return game;
  };
  const rowOf = (text: RegExp) =>
    within(screen.getByText(text).closest("li")!);
  const saves = () =>
    mockSave.mockImplementation(async (game) => ({ ok: true, gameId: game.id }));

  /** Lets answered saves land when nothing on screen shows it. */
  const settle = () => act(async () => {});

  it("stays out of the way when the phone holds no games", async () => {
    claim("left over");
    expect(await screen.findByText("Setup")).toBeInTheDocument();
    expect(mockSave).not.toHaveBeenCalled();
  });

  it("saves only the game that was asked for, and keeps someone else's", async () => {
    const ana = start("Ana");
    const cy = start("Cy");
    requestPhoneGameSave(cy.id, "token");
    saves();
    claim("token");
    // Not the question, even for a moment.
    expect(screen.getByText("Saving your game…")).toBeInTheDocument();
    await settle();
    expect(mockRouter.replace).toHaveBeenCalledWith(`/games/${cy.id}`);
    expect(mockSave.mock.calls.map(([game]) => game.id)).toEqual([cy.id]);
    expect(readPhoneGames().games.map(({ id }) => id)).toEqual([ana.id]);
    expect(screen.queryByText("Setup")).toBeNull();
  });

  it("asks before saving for someone who just signed in, naming the host", async () => {
    const user = userEvent.setup();
    // Ana tapped "Save this game" and left; Bob came in another way.
    requestPhoneGameSave(start("Ana").id, "token");
    claim();
    expect(await screen.findByText("Ana’s game with Bo")).toBeInTheDocument();
    expect(mockSave).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Not now" }));
    expect(screen.getByText("Setup")).toBeInTheDocument();
    expect(readPhoneGames().games).toHaveLength(1);
  });

  it("reports a saved game and a refused one apart", async () => {
    const user = userEvent.setup();
    const ana = start("Ana");
    const cy = start("Cy");
    mockSave.mockImplementation(async (game) =>
      game.id === cy.id
        ? { ok: true, gameId: cy.id }
        : { ok: false, reason: "claimed_by_another", message: "Saved elsewhere." },
    );
    claim();
    await screen.findByText(/Ana’s game/);
    await user.click(
      rowOf(/Ana’s game/).getByRole("button", { name: "Save to my account" }),
    );
    expect(await rowOf(/Ana’s game/).findByRole("alert")).toHaveTextContent(
      "Saved elsewhere.",
    );
    // The answer won't change, so there is nothing to try again.
    expect(rowOf(/Ana’s game/).getAllByRole("button")).toHaveLength(1);
    await user.click(
      rowOf(/Cy’s game/).getByRole("button", { name: "Save to my account" }),
    );
    expect(await screen.findByRole("link", { name: "Open it" })).toHaveAttribute(
      "href",
      `/games/${cy.id}`,
    );
    expect(mockRouter.replace).not.toHaveBeenCalled();
    expect(readPhoneGames().games.map(({ id }) => id)).toEqual([ana.id]);

    const row = rowOf(/Ana’s game/);
    await user.click(row.getByRole("button", { name: "Delete" }));
    await user.click(row.getByRole("button", { name: /Tap again/ }));
    expect(screen.getByText("Setup")).toBeInTheDocument();
  });

  it("keeps the game and offers another try when saving fails", async () => {
    const user = userEvent.setup();
    const game = start("Ana");
    requestPhoneGameSave(game.id, "token");
    mockSave.mockRejectedValueOnce(new Error("offline"));
    claim("token");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "still on this phone",
    );
    expect(readPhoneGames().games).toHaveLength(1);

    saves();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Saving your game…")).toBeInTheDocument();
    expect(mockRouter.replace).toHaveBeenCalled();
    expect(readPhoneGames().games).toHaveLength(0);
  });

  it("doesn't pull back a player who has gone to another page", async () => {
    const game = start("Ana");
    requestPhoneGameSave(game.id, "token");
    let answer = (_: unknown) => {};
    mockSave.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const view = claim("token");
    await settle();
    expect(mockSave).toHaveBeenCalled();
    view.unmount();
    await act(async () => answer({ ok: true, gameId: game.id }));
    expect(readPhoneGames().games).toEqual([]);
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it("keeps saving and deleting apart when a delete is refused", async () => {
    const user = userEvent.setup();
    start("Ana");
    mockSave.mockResolvedValue({
      ok: false,
      reason: "saved_differently",
      message: "The scores are different.",
    });
    claim();
    const remove = async () => {
      const allow = refuseWrites();
      await user.click(screen.getByRole("button", { name: "Delete" }));
      await user.click(screen.getByRole("button", { name: /Tap again/ }));
      allow();
      expect(screen.getByText(/wouldn’t delete the game/)).toBeInTheDocument();
    };
    await remove();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Save to my account" }));
    await screen.findByText("The scores are different.");
    await remove();
    expect(
      screen.getByRole("link", { name: "Open the saved one" }),
    ).toBeInTheDocument();
  });

  it("lists a game saved twice only once, when the phone can't let go of it", async () => {
    const user = userEvent.setup();
    start("Ana");
    start("Cy");
    saves();
    claim();
    const allow = refuseWrites();
    for (let tap = 0; tap < 2; tap++)
      await user.click(
        rowOf(/^Ana’s game/).getByRole("button", { name: "Save to my account" }),
      );
    allow();
    expect(screen.getAllByRole("link", { name: "Open it" })).toHaveLength(1);
  });

  it("stays and says so when the game changed while it was being saved", async () => {
    const game = start("Ana");
    requestPhoneGameSave(game.id, "token");
    mockSave.mockImplementation(async () => {
      await savePhoneRound(game.id, {
        roundNumber: 1,
        scores: game.players.map(({ id }) => ({ guestId: id, typedScore: 5 })),
      });
      return { ok: true, gameId: game.id };
    });
    claim("token");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "changed on this phone",
    );
    expect(mockRouter.replace).not.toHaveBeenCalled();
    expect(readPhoneGames().games[0].rounds).toHaveLength(1);
  });
});
