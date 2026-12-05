import type { BadgeGame } from "../scoring/badges";
import { computePlayerProfile } from "../stats/playerProfile";
import { computeHeadToHead, listOpponents, matchOpponents } from "../stats/headToHead";
import { computeGameSituation } from "../stats/gameSituation";
import { ordinal, toPlayerGameLines } from "../stats/playerGames";
import { BADGES } from "../scoring/badges";
import { summarizeCircleYear, summarizePlayerYear } from "../scoring/yearInBlitz";
import {
  milestoneProgress,
  summarizeBadges,
  summarizeCircleYearAloud,
  summarizePlayerYearAloud,
} from "../stats/spokenRecaps";
import { computeCircleForm, describeCircleRecord, recordWatch } from "../stats/circleSummary";

const names: Record<string, string> = { a: "Alice", b: "Bob", c: "Cara", d: "Dani" };

let seq = 0;
/** A finished game from per-round deltas; a null delta marks a typed total. */
function game(
  deltas: Record<string, number[]>,
  winnerId: string | null,
  opts: { day?: number; blitz?: Record<string, (number | null)[]> } = {},
): BadgeGame {
  seq++;
  const ids = Object.keys(deltas);
  return {
    gameId: `g${seq}`,
    finishedAt: new Date(Date.UTC(2026, 0, opts.day ?? seq)).toISOString(),
    winnerId,
    winThreshold: 75,
    players: ids.map((id) => ({ id, name: names[id] })),
    deltasByRound: deltas,
    scoresByRound: Object.fromEntries(
      ids.map((id) => {
        let total = 0;
        return [id, deltas[id].map((d) => (total += d))];
      }),
    ),
    blitzByRound: Object.fromEntries(
      ids.map((id) => [id, opts.blitz?.[id] ?? deltas[id].map(() => 3)]),
    ),
  };
}

beforeEach(() => {
  seq = 0;
});

describe("toPlayerGameLines", () => {
  it("places, margins and deficits from the player's seat, newest first", () => {
    const games = [
      game({ a: [10, 30, 40], b: [25, 20, 20], c: [5, 5, 5] }, "a"),
      game({ a: [10, 10], b: [20, 60] }, "b"),
    ];
    const lines = toPlayerGameLines(games, "a");
    expect(lines.map((l) => l.gameId)).toEqual(["g2", "g1"]);
    expect(lines[1]).toMatchObject({ place: 1, won: true, total: 80, margin: 15, maxDeficit: 15, seats: 3 });
    expect(lines[0]).toMatchObject({ place: 2, won: false, margin: -60 });
  });

  it("gives a tied runner-up second place when someone else won", () => {
    const [line] = toPlayerGameLines([game({ a: [75], b: [75] }, "b")], "a");
    expect(line.place).toBe(2);
  });
});

describe("computePlayerProfile", () => {
  const now = new Date(Date.UTC(2026, 0, 31));

  it("compares wins with an even share for the table size", () => {
    const games = [
      // Three six-seat games, one win: an even share is half a win.
      ...[0, 1, 2].map((i) =>
        game({ a: [i === 0 ? 80 : 1], b: [2], c: [3], d: [4], e: [5], f: [6] }, i === 0 ? "a" : "b"),
      ),
    ];
    const profile = computePlayerProfile(games, "a", now);
    expect(profile.overall.wins).toBe(1);
    expect(profile.overall.fairShare).toBeCloseTo(1 / 6);
    expect(profile.overall.winsAboveFair).toBe(0.5);
    expect(profile.placement.byTableSize).toEqual([
      { seats: 6, games: 3, wins: 1, fairShare: 1 / 6 },
    ]);
  });

  it("calls form hot when recent rounds beat the usual", () => {
    const old = Array.from({ length: 10 }, () => game({ a: [5, 5], b: [40, 40] }, "b"));
    const recent = Array.from({ length: 10 }, () => game({ a: [40, 40], b: [5, 5] }, "a"));
    const profile = computePlayerProfile([...old, ...recent], "a", now);
    expect(profile.form).toBe("hot");
    expect(profile.bests.currentStreak).toEqual({ kind: "win", length: 10 });
    expect(profile.summary[0]).toMatch(/^You're on form/);
  });

  it("is too early to call form with few games", () => {
    const profile = computePlayerProfile([game({ a: [80], b: [1] }, "a")], "a", now);
    expect(profile.form).toBe("too_early");
  });

  it("reads style: opening against finish, negatives, best round", () => {
    const games = [game({ a: [20, 20, 20, 2, -4, 2], b: [0, 0, 0, 0, 0, 0] }, "a")];
    const { style } = computePlayerProfile(games, "a", now);
    expect(style.shape).toBe("fast_starter");
    expect(style.openingAverage).toBe(20);
    expect(style.finishAverage).toBe(0);
    expect(style.negativeRoundRate).toBeCloseTo(1 / 6);
    expect(style.bestRound).toMatchObject({ value: 20, roundNumber: 1 });
    expect(style.worstRound).toMatchObject({ value: -4, roundNumber: 5 });
  });

  it("finds comebacks, fastest wins and streaks", () => {
    const games = [
      game({ a: [0, 0, 80], b: [30, 0, 0] }, "a"),
      game({ a: [80], b: [0] }, "a"),
      game({ a: [0], b: [80] }, "b"),
    ];
    const { bests } = computePlayerProfile(games, "a", now);
    expect(bests.biggestComeback).toMatchObject({ value: 30, gameId: "g1" });
    expect(bests.fastestWin).toMatchObject({ value: 1, gameId: "g2" });
    expect(bests.longestWinStreak).toBe(2);
    expect(bests.currentStreak).toEqual({ kind: "loss", length: 1 });
  });

  it("counts blitz rate over rounds entered with a Blitz pile only", () => {
    const games = [
      game({ a: [20, 10, 5], b: [0, 0, 0] }, "a", { blitz: { a: [0, null, 4], b: [5, 5, 5] } }),
    ];
    expect(computePlayerProfile(games, "a", now).overall.blitzRate).toBe(0.5);
  });

  it("limits the month window to the last 30 days", () => {
    const games = [game({ a: [80], b: [0] }, "a", { day: 0 }), game({ a: [80], b: [0] }, "a", { day: 20 })];
    expect(computePlayerProfile(games, "a", now).month.games).toBe(1);
  });

  it("has a sentence for a player with no games", () => {
    expect(computePlayerProfile([], "a", now).summary).toEqual(["You haven't finished a game yet."]);
  });
});

describe("head-to-head", () => {
  const games = () => [
    game({ a: [80], b: [40], c: [10] }, "a"),
    game({ a: [30], b: [20], c: [80] }, "c"),
    game({ a: [10], b: [80] }, "b"),
    game({ a: [5], c: [80] }, "c"),
  ];

  it("lists opponents by games together and matches spoken names", () => {
    const opponents = listOpponents(games(), "a");
    expect(opponents.map((o) => [o.name, o.gamesTogether])).toEqual([
      ["Bob", 3],
      ["Cara", 3],
    ]);
    expect(matchOpponents(opponents, "bob")).toHaveLength(1);
    expect(matchOpponents(opponents, "car")[0].name).toBe("Cara");
    expect(matchOpponents(opponents, "zed")).toEqual([]);
  });

  it("counts who finished ahead, not only who won", () => {
    const all = games();
    const bob = listOpponents(all, "a").find((o) => o.id === "b")!;
    const h = computeHeadToHead(all, "a", bob);
    expect(h).toMatchObject({
      gamesTogether: 3,
      aheadCount: 2,
      behindCount: 1,
      myWins: 1,
      theirWins: 1,
      averageMargin: -6.7,
      currentRun: { leaderIsMe: false, length: 1 },
    });
    expect(h.lastMeeting).toMatchObject({ gameId: "g3", myTotal: 10, theirTotal: 80 });
    expect(h.myBiggestWin?.gameId).toBe("g1");
    expect(h.summary[0]).toBe(
      "You lead 2 to 1: that's who finished with more points across 3 games together.",
    );
  });
});

describe("computeGameSituation", () => {
  const players = [
    { id: "a", name: "Alice" },
    { id: "b", name: "Bob" },
  ];
  const series = (deltas: Record<string, number[]>, blitz: Record<string, (number | null)[]>) => ({
    players,
    deltasByRound: deltas,
    blitzByRound: blitz,
    scoresByRound: Object.fromEntries(
      Object.entries(deltas).map(([id, d]) => {
        let total = 0;
        return [id, d.map((x) => (total += x))];
      }),
    ),
  });

  it("gives the gap, pace, blitz runs and who could finish next round", () => {
    const s = computeGameSituation(
      series({ a: [10, 20, 30], b: [25, 10, 5] }, { a: [2, 0, 0], b: [0, 4, 6] }),
      75,
      false,
    );
    expect(s.leaderId).toBe("a");
    expect(s.leadMargin).toBe(20);
    expect(s.leadChanges).toBe(1);
    expect(s.players[0]).toMatchObject({ id: "a", pointsToWin: 15, pace: 20, roundsToWinAtPace: 1, withinBestRound: true, blitzRun: 2 });
    expect(s.players[1]).toMatchObject({ behindLeader: 20, withinBestRound: false });
    expect(s.summary).toEqual([
      "Alice leads by 20 points and needs 15 more.",
      "Alice took round 3 with 30.",
      "Alice has blitzed 2 rounds running.",
      "Alice could finish it next round with a big one.",
    ]);
  });

  it("handles a tied lead and no rounds", () => {
    expect(computeGameSituation(series({ a: [], b: [] }, { a: [], b: [] }), 75, false).summary).toEqual([
      "No rounds yet. First to 75 wins.",
    ]);
    const tied = computeGameSituation(series({ a: [10], b: [10] }, { a: [0], b: [1] }), 75, false);
    expect(tied.leaderId).toBeNull();
    expect(tied.lastRoundTop).toBeNull();
    expect(tied.summary[0]).toBe("Alice and Bob are tied for the lead on 10.");
  });
});

it("ordinal", () => {
  expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual([
    "1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd",
  ]);
});

describe("circle summary", () => {
  it("names nobody hot on a tie for most wins", () => {
    const games = [game({ a: [80], b: [0] }, "a"), game({ a: [0], b: [80] }, "b")];
    const form = computeCircleForm(games);
    expect(form.hottest).toBeNull();
    expect(form.summary).toEqual(["Bob won the last game."]);
  });

  it("watches the record round only when a round reaches it", () => {
    const record = { kind: "highestRound" as const, value: 30, gameId: "x", playerName: "Bob", roundNumber: 1, at: new Date() };
    const players = [{ id: "a", name: "Alice" }, { id: "b", name: "Bob" }];
    expect(recordWatch([record], players, { a: [30], b: [12] })).toEqual([
      "Alice's 30 ties the Circle record round.",
    ]);
    expect(recordWatch([record], players, { a: [29], b: [] })).toEqual([]);
    expect(describeCircleRecord({ ...record, kind: "biggestComeback", value: 22 })).toBe(
      "Biggest comeback: Bob won from 22 points down.",
    );
  });
});

describe("spoken recaps", () => {
  const progress = BADGES.map((badge) => ({
    badge,
    count: badge.id === "winner" ? 1 : badge.id === "snipe" ? 2 : 0,
    firstGameId: null,
    firstAt: null,
    tiers: [],
    total: badge.id === "winner" ? 8 : badge.id === "regular" ? 3 : badge.id === "blitzer" ? 0 : null,
  }));

  it("finds the nearest milestone tier", () => {
    const winner = milestoneProgress(progress).find((m) => m.name === "Winner");
    expect(winner).toEqual({ name: "Winner", tier: "Bronze", next: { tier: "Silver", target: 10, remaining: 2 } });
    const lines = summarizeBadges(progress);
    expect(lines[0]).toBe(`You have 2 of ${BADGES.length} badges.`);
    expect(lines[1]).toBe("Closest next step: 1 more blitz for bronze Blitzer.");
  });

  it("reads a quiet year and a busy one", () => {
    const empty = summarizePlayerYear([], "a", 2026);
    expect(summarizePlayerYearAloud(empty)).toEqual(["You didn't finish a game in 2026."]);
    const games = [game({ a: [40, 40], b: [5, 5] }, "a", { day: 10 }), game({ a: [5], b: [80] }, "b", { day: 11 })];
    const year = summarizePlayerYear(games, "a", 2026);
    expect(summarizePlayerYearAloud(year)[0]).toBe(
      "In 2026 you finished 2 games and won 1, with 0 blitzes along the way.",
    );
    const circle = summarizeCircleYear(games, 2026);
    expect(summarizeCircleYearAloud(circle, "Family")[0]).toMatch(/^Family finished 2 games in 2026/);
  });
});
