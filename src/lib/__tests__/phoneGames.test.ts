import {
  phoneGameView,
  readPhoneGames,
  removePhoneGame,
  savePhoneRound,
  setAsidePhoneGame,
  startPhoneGame,
  type PhoneGame,
} from "../phoneGames";
import { phoneGameSchema } from "../validation/submissions";

const scores = (game: PhoneGame, played: number[]) =>
  game.players.map((player, index) => ({
    guestId: player.id,
    blitzPileRemaining: index === 0 ? 0 : 5,
    totalCardsPlayed: played[index],
  }));

const stored = (id: string) =>
  readPhoneGames().games.find((game) => game.id === id)!;

beforeEach(() => window.localStorage.clear());

it("keeps a game across a reload, with the host first", () => {
  const game = startPhoneGame({ winThreshold: 50, names: [" Ana ", "Bo"] });
  expect(JSON.parse(window.localStorage.getItem("blitzer:phone-games")!)).toEqual(
    readPhoneGames(),
  );
  expect(readPhoneGames().activeId).toBe(game.id);
  expect(game.players.map(({ name, isHost }) => [name, isHost])).toEqual([
    ["Ana", true],
    ["Bo", false],
  ]);
});

it("totals rounds, finishes at the target, and reopens after a correction", async () => {
  const game = startPhoneGame({ winThreshold: 50, names: ["Ana", "Bo"] });
  const first = await savePhoneRound(game.id, {
    roundNumber: 1,
    scores: scores(game, [30, 20]),
  });
  expect(first.ok).toBe(true);
  expect(phoneGameView(stored(game.id)).players.map((p) => p.score)).toEqual([30, 10]);
  expect(stored(game.id).endedAt).toBeUndefined();

  const last = await savePhoneRound(game.id, {
    roundNumber: 2,
    scores: scores(game, [25, 20]),
  });
  expect(phoneGameView(stored(game.id)).winnerId).toBe(game.players[0].id);
  expect(stored(game.id).endedAt).toBeDefined();

  if (!last.ok) throw new Error("expected a saved round");
  const fixed = await savePhoneRound(game.id, {
    roundNumber: 2,
    round: last.round,
    scores: scores(game, [10, 20]),
  });
  expect(fixed).toMatchObject({ ok: true, round: { revision: 1 } });
  expect(stored(game.id).endedAt).toBeUndefined();
});

it("refuses a round another tab already recorded or changed", async () => {
  const game = startPhoneGame({ winThreshold: 75, names: ["Ana", "Bo"] });
  const submission = { roundNumber: 1, scores: scores(game, [30, 20]) };
  const saved = await savePhoneRound(game.id, submission);
  expect(await savePhoneRound(game.id, submission)).toMatchObject({
    ok: false,
    reason: "round_conflict",
  });
  if (!saved.ok) throw new Error("expected a saved round");
  const edit = { ...submission, round: saved.round };
  await savePhoneRound(game.id, edit);
  expect(await savePhoneRound(game.id, edit)).toMatchObject({
    ok: false,
    reason: "round_conflict",
  });
});

it("sets a game aside for the next one, and forgets it when removed", () => {
  const first = startPhoneGame({ winThreshold: 75, names: ["Ana", "Bo"] });
  setAsidePhoneGame();
  expect(readPhoneGames().activeId).toBeNull();
  const second = startPhoneGame({ winThreshold: 75, names: ["Ana", "Bo"] });
  expect(readPhoneGames().games).toHaveLength(2);
  removePhoneGame(first.id);
  expect(readPhoneGames()).toMatchObject({ activeId: second.id });
  removePhoneGame(second.id);
  expect(window.localStorage.getItem("blitzer:phone-games")).toBeNull();
});

it("treats unreadable storage as no games, and says so when it can't write", () => {
  window.localStorage.setItem("blitzer:phone-games", "{nope");
  expect(readPhoneGames().games).toEqual([]);

  const setItem = jest
    .spyOn(Storage.prototype, "setItem")
    .mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
  expect(() =>
    startPhoneGame({ winThreshold: 75, names: ["Ana", "Bo"] }),
  ).toThrow("won't let Blitzer keep a game");
  setItem.mockRestore();
});

it("stores exactly what the account save accepts", async () => {
  const game = startPhoneGame({ winThreshold: 25, names: ["Ana", "Bo"] });
  await savePhoneRound(game.id, { roundNumber: 1, scores: scores(game, [30, 20]) });
  await savePhoneRound(game.id, {
    roundNumber: 1,
    round: stored(game.id).rounds[0],
    scores: game.players.map((player) => ({ guestId: player.id, typedScore: 28 })),
  });
  expect(phoneGameSchema.safeParse(stored(game.id)).success).toBe(true);
});
