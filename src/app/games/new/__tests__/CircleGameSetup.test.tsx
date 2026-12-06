import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CircleGameSetup from "../CircleGameSetup";
import { ACCENT_COLORS } from "@/lib/scoring/colors";
import type { NewGameRoster } from "@/server/queries/newGameRoster";

const mockCreateGame = jest.fn();
const mockSaveColor = jest.fn();
const mockSaveDeck = jest.fn();
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };

jest.mock("next/navigation", () => ({ useRouter: () => mockRouter }));
jest.mock("@/server/mutations/games", () => ({
  createGame: (...args: unknown[]) => mockCreateGame(...args),
  saveUserAccentColor: (...args: unknown[]) => mockSaveColor(...args),
  saveUserPreferredDeck: (...args: unknown[]) => mockSaveDeck(...args),
}));

const member = (
  id: string,
  username: string,
  extra: Partial<NewGameRoster["members"][number]> = {},
) => ({
  id,
  username,
  avatarUrl: null,
  accentColor: null,
  preferredDeck: null,
  isCurrentUser: false,
  ...extra,
});

const alice = member("alice", "Alice", { isCurrentUser: true, preferredDeck: "pump" });
const bob = member("bob", "Bob");
const cara = member("cara", "Cara");
const gran = { id: "guest-gran", name: "Gran" };

const roster = (overrides: Partial<NewGameRoster> = {}): NewGameRoster => ({
  members: [alice, bob, cara],
  guests: [gran],
  lastTable: null,
  ...overrides,
});

const lastNight = {
  memberIds: ["alice", "bob"],
  guestIds: ["guest-gran"],
  winThreshold: 100,
};

const seat = (name: string | RegExp) =>
  screen.getByRole("button", { name, pressed: undefined });
const startButton = () => screen.getByRole("button", { name: /^Start game|^Pick at least|^Starting/ });

beforeEach(() => {
  jest.clearAllMocks();
  mockCreateGame.mockResolvedValue({ ok: true, gameId: "new-game" });
  mockSaveColor.mockResolvedValue(undefined);
  mockSaveDeck.mockResolvedValue(undefined);
});

describe("CircleGameSetup", () => {
  it("seats the last table and its target, so a repeat night is one tap", async () => {
    const user = userEvent.setup();
    render(<CircleGameSetup {...roster({ lastTable: lastNight })} />);

    expect(seat("Alice You")).toHaveAttribute("aria-pressed", "true");
    expect(seat("Bob")).toHaveAttribute("aria-pressed", "true");
    expect(seat("Gran Guest")).toHaveAttribute("aria-pressed", "true");
    expect(seat("Cara")).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("3 of 8 seats")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "100" })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Start game · 3 players" }));

    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/games/new-game"));
    expect(mockCreateGame).toHaveBeenCalledTimes(1);
    const [players, threshold] = mockCreateGame.mock.calls[0];
    expect(threshold).toBe(100);
    expect(players).toEqual([
      { id: "alice", username: "Alice", accentColor: ACCENT_COLORS[0].value, deck: "pump" },
      { id: "bob", username: "Bob", accentColor: ACCENT_COLORS[1].value, deck: null },
      {
        id: "guest-gran",
        username: "Gran",
        isGuest: true,
        returningGuest: true,
        accentColor: ACCENT_COLORS[2].value,
        deck: null,
      },
    ]);
    // Nothing was changed here, so no default is rewritten.
    expect(mockSaveColor).not.toHaveBeenCalled();
    expect(mockSaveDeck).not.toHaveBeenCalled();
  });

  it("starts a first game with only you seated and asks for a second player", async () => {
    const user = userEvent.setup();
    render(<CircleGameSetup {...roster()} />);

    expect(seat("Alice You")).toHaveAttribute("aria-pressed", "true");
    expect(seat("Bob")).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "75" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Pick at least 2 players" })).toBeDisabled();

    await user.click(seat("Bob"));
    await user.click(screen.getByRole("button", { name: "50" }));
    await user.click(screen.getByRole("button", { name: "Start game · 2 players" }));

    await waitFor(() =>
      expect(mockCreateGame).toHaveBeenCalledWith(
        [expect.objectContaining({ id: "alice" }), expect.objectContaining({ id: "bob" })],
        50,
      ),
    );
  });

  it("lists you first, then the people from the last game, then the rest", () => {
    render(
      <CircleGameSetup
        {...roster({
          members: [bob, cara, alice],
          lastTable: { memberIds: ["alice", "cara"], guestIds: [], winThreshold: 75 },
        })}
      />,
    );
    const names = screen
      .getAllByRole("button", { pressed: undefined })
      .filter((button) => button.hasAttribute("aria-pressed") && button.closest("li"))
      .map((button) => button.textContent);
    expect(names).toEqual(["AAliceYou", "CCara", "BBob", "GGranGuest"]);
  });

  it("adds a new guest by name and sends them as a new guest", async () => {
    const user = userEvent.setup();
    render(<CircleGameSetup {...roster()} />);

    // The Add button only appears once there is a name to add.
    expect(screen.queryByRole("button", { name: "Add" })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Guest name"), "  Opa  ");
    await user.click(screen.getByRole("button", { name: "Add" }));

    expect(seat("Opa Guest")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Guest name")).toHaveValue("");
    await user.click(screen.getByRole("button", { name: "Start game · 2 players" }));

    await waitFor(() => expect(mockCreateGame).toHaveBeenCalledTimes(1));
    const [players] = mockCreateGame.mock.calls[0];
    expect(players[1]).toEqual({
      id: expect.stringMatching(/^guest-/),
      username: "Opa",
      isGuest: true,
      accentColor: ACCENT_COLORS[1].value,
      deck: null,
    });
    expect(players[1]).not.toHaveProperty("returningGuest");
  });

  it("seats the person already listed when their name is typed, without a duplicate", async () => {
    const user = userEvent.setup();
    render(<CircleGameSetup {...roster()} />);

    await user.type(screen.getByLabelText("Guest name"), "gran{Enter}");
    expect(seat("Gran Guest")).toHaveAttribute("aria-pressed", "true");
    await user.type(screen.getByLabelText("Guest name"), "BOB{Enter}");
    expect(seat("Bob")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByText("Gran")).toHaveLength(1);
    expect(screen.getAllByText("Bob")).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Start game · 3 players" }));
    await waitFor(() => expect(mockCreateGame).toHaveBeenCalledTimes(1));
    expect(mockCreateGame.mock.calls[0][0]).toEqual([
      expect.objectContaining({ id: "alice" }),
      expect.objectContaining({ id: "guest-gran", isGuest: true, returningGuest: true }),
      expect.objectContaining({ id: "bob" }),
    ]);
    expect(mockCreateGame.mock.calls[0][0][2]).not.toHaveProperty("isGuest");
  });

  it("closes the other seats at 8 and says how to free one", async () => {
    const user = userEvent.setup();
    const members = [
      alice,
      ...Array.from({ length: 8 }, (_, index) => member(`m${index}`, `Player ${index}`)),
    ];
    render(<CircleGameSetup members={members} guests={[]} lastTable={null} />);

    for (let index = 0; index < 7; index++) {
      await user.click(seat(`Player ${index}`));
    }
    expect(screen.getByText("8 of 8 seats")).toBeInTheDocument();
    expect(seat("Player 7")).toBeDisabled();
    expect(screen.getByText(/The table is full at 8/)).toBeInTheDocument();

    await user.type(screen.getByLabelText("Guest name"), "Opa{Enter}");
    expect(screen.getByRole("alert")).toHaveTextContent("A game seats up to 8 players.");
    expect(screen.queryByText("Opa")).not.toBeInTheDocument();

    // Freeing a seat opens the others again.
    await user.click(seat("Player 0"));
    expect(seat("Player 7")).toBeEnabled();
    await user.click(seat("Player 7"));

    // Every seat still has its own colour.
    await user.click(screen.getByRole("button", { name: "Start game · 8 players" }));
    await waitFor(() => expect(mockCreateGame).toHaveBeenCalledTimes(1));
    const colours = mockCreateGame.mock.calls[0][0].map(
      (player: { accentColor: string }) => player.accentColor,
    );
    expect(new Set(colours).size).toBe(8);
  });

  it("creates once during a slow request and stays locked until the game opens", async () => {
    let finish!: (value: { ok: true; gameId: string }) => void;
    mockCreateGame.mockImplementation(
      () => new Promise((resolve) => { finish = resolve; }),
    );
    render(<CircleGameSetup {...roster({ lastTable: lastNight })} />);

    const start = startButton();
    fireEvent.click(start);
    fireEvent.click(start);
    expect(mockCreateGame).toHaveBeenCalledTimes(1);
    expect(start).toBeDisabled();
    expect(start).toHaveTextContent("Starting…");
    expect(seat("Cara")).toBeDisabled();

    await act(async () => { finish({ ok: true, gameId: "new-game" }); });
    expect(mockRouter.replace).toHaveBeenCalledWith("/games/new-game");
    expect(start).toBeDisabled();
  });

  it.each([
    ["request failure", () => Promise.reject(new Error("Connection interrupted")), "Connection interrupted"],
    [
      "validation failure",
      () => Promise.resolve({ ok: false, message: "A player is no longer in this Circle" }),
      "A player is no longer in this Circle",
    ],
    ["a reply with no game", () => Promise.resolve({ ok: true }), "Unable to create the game. Please try again."],
  ])("keeps the table and allows a retry after %s", async (_name, fail, message) => {
    mockCreateGame.mockImplementationOnce(fail);
    render(<CircleGameSetup {...roster({ lastTable: lastNight })} />);

    fireEvent.click(startButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(seat("Gran Guest")).toHaveAttribute("aria-pressed", "true");
    expect(mockRouter.replace).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Start game · 3 players" }));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/games/new-game"));
    expect(mockCreateGame.mock.calls[1]).toEqual(mockCreateGame.mock.calls[0]);
  });

  it("gives everyone a colour without asking and swaps when one is taken", async () => {
    const user = userEvent.setup();
    render(<CircleGameSetup {...roster({ lastTable: lastNight })} />);

    const styles = screen.getByRole("button", { name: "Colours and decks" });
    expect(styles).toHaveAttribute("aria-expanded", "false");
    await user.click(styles);
    expect(styles).toHaveAttribute("aria-expanded", "true");

    // Bob takes Alice's blue; Alice moves to a free colour.
    const rows = within(screen.getByRole("group", { name: "Colours and decks" }));
    const bobRow = rows.getByText("Bob").closest("div")!.parentElement!;
    await user.click(within(bobRow).getByRole("button", { name: "Blue" }));
    expect(within(bobRow).getByRole("button", { name: "Blue (selected)" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Start game · 3 players" }));
    await waitFor(() => expect(mockCreateGame).toHaveBeenCalledTimes(1));
    const [players] = mockCreateGame.mock.calls[0];
    expect(players[1]).toMatchObject({ id: "bob", accentColor: ACCENT_COLORS[0].value });
    expect(players[0].accentColor).not.toBe(ACCENT_COLORS[0].value);
    expect(new Set(players.map((player: { accentColor: string }) => player.accentColor)).size).toBe(3);
    // Alice was moved there by Bob's pick; it does not become her usual colour.
    expect(mockSaveColor).not.toHaveBeenCalled();
  });

  it("does not keep a colour you were moved to after picking your own", async () => {
    const user = userEvent.setup();
    render(<CircleGameSetup {...roster({ lastTable: lastNight })} />);
    await user.click(screen.getByRole("button", { name: "Colours and decks" }));

    const rowOf = (name: string) =>
      screen.getByRole("group", { name: `Deck for ${name} (optional)` }).parentElement!.parentElement!;
    await user.click(within(rowOf("Alice")).getByRole("button", { name: "Green" }));
    await user.click(within(rowOf("Bob")).getByRole("button", { name: "Green" }));

    await user.click(screen.getByRole("button", { name: "Start game · 3 players" }));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/games/new-game"));
    const [players] = mockCreateGame.mock.calls[0];
    expect(players[1]).toMatchObject({ id: "bob", accentColor: ACCENT_COLORS[3].value });
    expect(players[0].accentColor).not.toBe(ACCENT_COLORS[3].value);
    expect(mockSaveColor).not.toHaveBeenCalled();
  });

  it("starts from the saved deck, lets each player pick one, and keeps yours as your usual", async () => {
    const user = userEvent.setup();
    render(<CircleGameSetup {...roster({ lastTable: lastNight })} />);
    await user.click(screen.getByRole("button", { name: "Colours and decks" }));

    const aliceDecks = screen.getByRole("group", { name: "Deck for Alice (optional)" });
    expect(within(aliceDecks).getByRole("button", { name: "Pump" })).toHaveAttribute("aria-pressed", "true");
    await user.click(within(aliceDecks).getByRole("button", { name: "Carriage" }));
    const bobDecks = screen.getByRole("group", { name: "Deck for Bob (optional)" });
    await user.click(within(bobDecks).getByRole("button", { name: "Bucket" }));
    // Picking the selected deck again clears it.
    await user.click(within(bobDecks).getByRole("button", { name: "Bucket" }));
    expect(within(bobDecks).getByRole("button", { name: "Bucket" })).toHaveAttribute("aria-pressed", "false");
    const aliceRow = aliceDecks.parentElement!.parentElement!;
    await user.click(within(aliceRow).getByRole("button", { name: "Green" }));

    await user.click(screen.getByRole("button", { name: "Start game · 3 players" }));
    await waitFor(() =>
      expect(mockCreateGame).toHaveBeenCalledWith(
        [
          expect.objectContaining({ id: "alice", deck: "carriage", accentColor: ACCENT_COLORS[3].value }),
          expect.objectContaining({ id: "bob", deck: null }),
          expect.objectContaining({ id: "guest-gran", deck: null }),
        ],
        100,
      ),
    );
    expect(mockSaveDeck).toHaveBeenCalledWith("carriage");
    expect(mockSaveColor).toHaveBeenCalledWith(ACCENT_COLORS[3].value);
  });

  it("leaves your usual colour and deck alone when you untick the box", async () => {
    const user = userEvent.setup();
    render(<CircleGameSetup {...roster({ lastTable: lastNight })} />);
    await user.click(screen.getByRole("button", { name: "Colours and decks" }));

    const aliceDecks = screen.getByRole("group", { name: "Deck for Alice (optional)" });
    await user.click(within(aliceDecks).getByRole("button", { name: "Plow" }));
    await user.click(within(aliceDecks.parentElement!.parentElement!).getByRole("button", { name: "Green" }));
    await user.click(screen.getByRole("checkbox", { name: "Keep my changes as my usual colour and deck" }));

    await user.click(screen.getByRole("button", { name: "Start game · 3 players" }));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/games/new-game"));
    expect(mockCreateGame.mock.calls[0][0][0]).toMatchObject({ deck: "plow", accentColor: ACCENT_COLORS[3].value });
    expect(mockSaveColor).not.toHaveBeenCalled();
    expect(mockSaveDeck).not.toHaveBeenCalled();
  });

  it("still opens the game when saving a default fails", async () => {
    const user = userEvent.setup();
    const logged = jest.spyOn(console, "error").mockImplementation(() => {});
    mockSaveDeck.mockRejectedValue(new Error("offline"));
    render(<CircleGameSetup {...roster({ lastTable: lastNight })} />);
    await user.click(screen.getByRole("button", { name: "Colours and decks" }));
    await user.click(
      within(screen.getByRole("group", { name: "Deck for Alice (optional)" })).getByRole("button", { name: "Plow" }),
    );

    await user.click(screen.getByRole("button", { name: "Start game · 3 players" }));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/games/new-game"));
    expect(mockCreateGame).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(logged).toHaveBeenCalled());
    logged.mockRestore();
  });

  it("blocks a target outside 25 to 200", async () => {
    const user = userEvent.setup();
    render(<CircleGameSetup {...roster({ lastTable: lastNight })} />);

    await user.click(screen.getByRole("button", { name: "Other" }));
    const target = screen.getByLabelText("Points to win");
    await user.clear(target);
    await user.type(target, "20");
    expect(screen.getByRole("button", { name: "Start game · 3 players" })).toBeDisabled();
    await user.clear(target);
    await user.type(target, "120");
    await user.click(screen.getByRole("button", { name: "Start game · 3 players" }));
    await waitFor(() => expect(mockCreateGame).toHaveBeenCalledWith(expect.any(Array), 120));
  });
});
