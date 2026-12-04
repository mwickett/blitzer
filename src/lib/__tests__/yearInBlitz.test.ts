import type { BadgeGame } from "../scoring/badges";
import {
  currentRecapYear,
  isYearOver,
  parseRecapYear,
  recapYearOf,
  summarizeCircleYear,
  summarizePlayerYear,
  yearBounds,
  yearInBlitzSeason,
} from "../scoring/yearInBlitz";

const NAMES: Record<string, string> = { ana: "Ana", ben: "Ben", nana: "Nana" };

/**
 * A finished game from rounds of [cards played, Blitz pile left] per player.
 * Round score is cards - 2 x pile, as in the real formula.
 */
function game(
  gameId: string,
  finishedAt: string,
  winnerId: string | null,
  rounds: Record<string, [number, number]>[],
  winThreshold = 75,
): BadgeGame {
  const ids = Object.keys(rounds[0]);
  const scoresByRound: Record<string, number[]> = {};
  const deltasByRound: Record<string, number[]> = {};
  const blitzByRound: Record<string, (number | null)[]> = {};
  for (const id of ids) {
    let total = 0;
    deltasByRound[id] = rounds.map(() => 0);
    scoresByRound[id] = [];
    blitzByRound[id] = [];
    rounds.forEach((round, index) => {
      const [cards, pile] = round[id];
      const delta = cards - 2 * pile;
      total += delta;
      deltasByRound[id][index] = delta;
      scoresByRound[id].push(total);
      blitzByRound[id].push(pile);
    });
  }
  return {
    gameId,
    finishedAt,
    winnerId,
    winThreshold,
    players: ids.map((id) => ({ id, name: NAMES[id] })),
    scoresByRound,
    deltasByRound,
    blitzByRound,
  };
}

/** Nana, then Ana, goes from last to first; the game names only Nana's. */
const twoUTurns = game("u1", "2026-05-01T02:00:00Z", "ana", [
  { ana: [20, 0], ben: [10, 0], nana: [2, 0] },
  { ana: [0, 5], ben: [5, 0], nana: [30, 0] },
  { ana: [40, 0], ben: [0, 0], nana: [0, 0] },
  { ana: [30, 0], ben: [0, 0], nana: [0, 0] },
]);

/** Ben and Nana both finish below zero; the game names only Nana's. */
const twoBelowZero = game("z1", "2026-05-02T02:00:00Z", "ana", [
  { ana: [40, 0], ben: [0, 3], nana: [0, 5] },
]);

describe("the Year in Blitz clock", () => {
  it("counts a New Year's Eve game that runs past midnight in the old year", () => {
    // 11:30 p.m. Eastern on Dec 31 and 12:30 a.m. Pacific on Jan 1.
    expect(recapYearOf("2027-01-01T04:30:00Z")).toBe(2026);
    expect(recapYearOf("2027-01-01T08:30:00Z")).toBe(2026);
    expect(recapYearOf("2027-01-01T10:00:00Z")).toBe(2027);
    expect(yearBounds(2026)).toEqual({
      start: new Date("2026-01-01T10:00:00Z"),
      end: new Date("2027-01-01T10:00:00Z"),
    });
  });

  it("shows this year from December and the last full year before that", () => {
    expect(currentRecapYear(new Date("2026-12-03T12:00:00Z"))).toBe(2026);
    expect(currentRecapYear(new Date("2027-01-15T12:00:00Z"))).toBe(2026);
    expect(currentRecapYear(new Date("2027-07-01T12:00:00Z"))).toBe(2026);
  });

  it("points people at their year from December 20 through January", () => {
    expect(yearInBlitzSeason(new Date("2026-12-19T18:00:00Z"))).toBeNull();
    expect(yearInBlitzSeason(new Date("2026-12-20T18:00:00Z"))).toBe(2026);
    expect(yearInBlitzSeason(new Date("2027-01-31T18:00:00Z"))).toBe(2026);
    expect(yearInBlitzSeason(new Date("2027-02-01T18:00:00Z"))).toBeNull();
  });

  it("is final once the year has turned", () => {
    expect(isYearOver(2026, new Date("2026-12-31T23:00:00Z"))).toBe(false);
    expect(isYearOver(2026, new Date("2027-01-01T10:00:00Z"))).toBe(true);
  });

  it("accepts only whole years up to now from the address", () => {
    const now = new Date("2026-12-03T12:00:00Z");
    expect(parseRecapYear("2026", now)).toBe(2026);
    expect(parseRecapYear("2024", now)).toBe(2024);
    expect(parseRecapYear("2027", now)).toBeNull();
    expect(parseRecapYear("1999", now)).toBeNull();
    expect(parseRecapYear("2026.5", now)).toBeNull();
  });
});

describe("a player's year", () => {
  const history = [
    // Last year: Ana's first win and first Short fuse, so neither is new in 2026.
    game("g2025", "2025-12-28T02:00:00Z", "ana", [
      { ana: [40, 1], ben: [20, 3] },
      { ana: [40, 1], ben: [20, 3] },
    ]),
    // Ana leads every round, blitzing in each.
    game("g1", "2026-03-10T02:00:00Z", "ana", [
      { ana: [30, 0], ben: [10, 2], nana: [8, 4] },
      { ana: [25, 0], ben: [12, 1], nana: [9, 3] },
      { ana: [28, 0], ben: [11, 2], nana: [5, 5] },
    ]),
    game("g2", "2026-12-24T03:00:00Z", "ben", [
      { ana: [10, 2], ben: [40, 0] },
      { ana: [12, 2], ben: [40, 0] },
    ]),
    game("g3", "2026-12-25T03:00:00Z", "ana", [
      { ana: [30, 0], ben: [28, 0] },
      { ana: [21, 1], ben: [25, 2] },
      { ana: [26, 0], ben: [26, 0] },
    ]),
    // New Year's Eve, finishing after midnight in Toronto.
    game("g4", "2027-01-01T04:30:00Z", "ana", [
      { ana: [44, 0], ben: [20, 2] },
      { ana: [40, 0], ben: [18, 3] },
    ]),
  ];
  const year = summarizePlayerYear(history, "ana", 2026);

  it("adds up the year's finished games, New Year's Eve included", () => {
    expect(year).toMatchObject({
      name: "Ana",
      games: 4,
      wins: 3,
      rounds: 10,
      blitzes: 7,
      longestWinStreak: 2,
      busiestMonth: { month: 11, games: 3 },
    });
    expect(year.points).toBe(83 + 14 + 75 + 84);
  });

  it("finds the best round and the closest win", () => {
    expect(year.bestRound).toEqual({
      delta: 44,
      roundNumber: 1,
      gameId: "g4",
      at: "2027-01-01T04:30:00Z",
    });
    expect(year.closestWin).toEqual({
      margin: 0,
      gameId: "g3",
      at: "2026-12-25T03:00:00Z",
    });
  });

  it("names the opponent played most, with the head-to-head", () => {
    expect(year.rival).toEqual({ id: "ben", name: "Ben", games: 4, won: 3, lost: 1 });
  });

  it("lists the badges earned this year and marks the first-ever ones", () => {
    const byId = Object.fromEntries(year.badges.map((b) => [b.badge.id, b]));
    expect(byId.winner).toBeUndefined();
    expect(byId.blitzer).toEqual(
      expect.objectContaining({ tier: "Bronze", times: 1, firstTime: true }),
    );
    expect(byId.short_fuse).toEqual(
      expect.objectContaining({ tier: null, times: 3, firstTime: false }),
    );
    expect(byId.wire_to_wire).toEqual(
      expect.objectContaining({ tier: null, times: 1, firstTime: true }),
    );
  });

  it("tallies the named moments the player starred in", () => {
    expect(year.moments).toEqual([
      { kind: "short_fuse", label: "Short fuses", count: 3 },
      { kind: "bounce_back", label: "Bounce back", count: 1 },
    ]);
  });

  it("counts a bounce back in the year of the win, after last year's loss", () => {
    const turnOfYear = [
      game("d1", "2025-12-30T02:00:00Z", "ben", [{ ana: [10, 2], ben: [40, 0] }]),
      game("d2", "2026-01-03T02:00:00Z", "ana", [{ ana: [40, 0], ben: [10, 2] }]),
    ];
    const bounceBacks = (y: number) =>
      summarizePlayerYear(turnOfYear, "ana", y).moments.find(
        (moment) => moment.kind === "bounce_back",
      );
    expect(bounceBacks(2026)).toEqual({
      kind: "bounce_back",
      label: "Bounce back",
      count: 1,
    });
    expect(bounceBacks(2025)).toBeUndefined();
  });

  it("counts every U-turn and below-zero finish, not only the one a game names", () => {
    const shared = [twoUTurns, twoBelowZero];
    expect(summarizePlayerYear(shared, "ana", 2026).moments).toContainEqual({
      kind: "u_turn",
      label: "U-turn",
      count: 1,
    });
    const ben = summarizePlayerYear(shared, "ben", 2026);
    expect(ben.moments).toContainEqual({
      kind: "shortcoming",
      label: "Shortcoming",
      count: 1,
    });
    expect(ben.badges.find((b) => b.badge.id === "shortcoming")).toMatchObject({
      times: 1,
    });
  });

  it("is empty, not broken, for a year without games", () => {
    expect(summarizePlayerYear(history, "ana", 2024)).toMatchObject({
      name: null,
      games: 0,
      wins: 0,
      bestRound: null,
      closestWin: null,
      busiestMonth: null,
      rival: null,
      moments: [],
      badges: [],
    });
  });
});

describe("a Circle's year", () => {
  const year = summarizeCircleYear(
    [
      game("c2025", "2025-06-01T02:00:00Z", "ben", [{ ana: [10, 0], ben: [80, 0] }]),
      game("c1", "2026-12-25T01:00:00Z", "ana", [
        { ana: [40, 0], ben: [20, 1], nana: [2, 6] },
        { ana: [40, 0], ben: [30, 0], nana: [3, 5] },
      ]),
      game("c2", "2026-12-25T03:00:00Z", "ben", [
        { ana: [20, 1], ben: [30, 0], nana: [10, 2] },
        { ana: [20, 1], ben: [30, 0], nana: [10, 2] },
        { ana: [20, 1], ben: [20, 0], nana: [10, 2] },
      ]),
      game("c3", "2026-08-02T01:00:00Z", "ana", [
        { ana: [50, 0], ben: [10, 3] },
        { ana: [27, 0], ben: [10, 3] },
      ]),
    ],
    2026,
  );

  it("counts the year's games, rounds and blitzes", () => {
    expect(year).toMatchObject({ games: 3, rounds: 7, blitzes: 8 });
  });

  it("ranks players by wins, then games", () => {
    expect(year.players.map((p) => [p.name, p.wins, p.games])).toEqual([
      ["Ana", 2, 3],
      ["Ben", 1, 3],
      ["Nana", 0, 2],
    ]);
  });

  it("keeps the year's records", () => {
    expect(year.bestRound).toMatchObject({ name: "Ana", delta: 50, gameId: "c3" });
    expect(year.closestFinish).toMatchObject({ margin: 26, winnerName: "Ben", gameId: "c2" });
    expect(year.longestGame).toMatchObject({ rounds: 3, gameId: "c2" });
    expect(year.busiestDay).toEqual({ date: "2026-12-24", games: 2 });
  });

  it("tallies the table's named moments", () => {
    expect(year.moments).toEqual(
      expect.arrayContaining([{ kind: "shortcoming", label: "Shortcoming", count: 1 }]),
    );
  });

  it("counts each player's U-turn and below-zero finish", () => {
    expect(summarizeCircleYear([twoUTurns, twoBelowZero], 2026).moments).toEqual(
      expect.arrayContaining([
        { kind: "u_turn", label: "U-turns", count: 2 },
        { kind: "shortcoming", label: "Shortcomings", count: 2 },
      ]),
    );
  });
});
