import { describeGameForSharing } from "../gameShare";
import type { ScoredGame } from "../gameLogic";

/** Each round maps a player to [cards played, Blitz pile cards left]. */
function game(
  ids: string[],
  rounds: Record<string, [number, number]>[],
  { winThreshold = 75 } = {},
): ScoredGame {
  return {
    isFinished: false,
    winThreshold,
    players: ids.map((id) => ({
      id: `seat-${id}`,
      userId: id === "guest" ? null : id,
      guestId: id === "guest" ? id : null,
      accentColor: null,
      user: id === "guest" ? null : { username: id },
      guestUser: id === "guest" ? { name: "Grandpa" } : null,
    })),
    rounds: rounds.map((lines, index) => ({
      round: index + 1,
      scores: Object.entries(lines).map(([id, [cards, pile]]) => ({
        userId: id === "guest" ? null : id,
        guestId: id === "guest" ? id : null,
        totalCardsPlayed: cards,
        blitzPileRemaining: pile,
        typedScore: null,
      })),
    })),
  };
}

it("leads a finished game with the winner and the closest score", () => {
  const text = describeGameForSharing(
    game(
      ["priya", "sam", "guest"],
      [
        { priya: [30, 0], sam: [20, 0], guest: [5, 5] },
        { priya: [30, 0], sam: [25, 0], guest: [2, 6] },
        { priya: [20, 0], sam: [10, 0], guest: [1, 8] },
      ],
    ),
  );
  expect(text.title).toBe("priya won at Dutch Blitz, 80 to 55");
  expect(text.description).toBe(
    "Final scores and highlights from 3 rounds. Scored with Blitzer, which does the Dutch Blitz math for your table.",
  );
});

it("says a tied finish went to the tiebreak instead of quoting equal scores", () => {
  const text = describeGameForSharing(
    game(["priya", "sam"], [{ priya: [25, 0], sam: [27, 1] }], {
      winThreshold: 25,
    }),
  );
  expect(text.title).toBe("priya won at Dutch Blitz on a tiebreak");
});

it("names the leader of a game in progress, or says it's tied", () => {
  expect(
    describeGameForSharing(game(["priya", "sam"], [{ priya: [10, 0], sam: [5, 0] }]))
      .title,
  ).toBe("priya leads at Dutch Blitz after 1 round");
  expect(
    describeGameForSharing(
      game(["guest", "sam"], [
        { guest: [10, 0], sam: [10, 0] },
        { guest: [6, 0], sam: [6, 0] },
      ]),
    ).title,
  ).toBe("It's tied at Dutch Blitz after 2 rounds");
});

it("uses guest names and stays generic before the first round", () => {
  expect(
    describeGameForSharing(game(["guest", "sam"], [{ guest: [12, 0], sam: [5, 0] }]))
      .title,
  ).toBe("Grandpa leads at Dutch Blitz after 1 round");
  const empty = describeGameForSharing(game(["priya", "sam"], []));
  expect(empty.title).toBe("A game of Dutch Blitz on Blitzer");
  expect(empty.description).toContain("Scored with Blitzer");
});
