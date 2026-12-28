import type { PrismaClient } from "@/generated/prisma/client";
import { writeRound } from "../scoring/writeRound";

type Line = { userId?: string; guestId?: string; totalCardsPlayed?: number; blitzPileRemaining?: number; typedScore?: number };

const caller = { userId: "clerk-ann", orgId: "circle" };
const ann = (totalCardsPlayed: number, blitzPileRemaining = 0): Line => ({ userId: "ann", totalCardsPlayed, blitzPileRemaining });
const gran = (totalCardsPlayed: number, blitzPileRemaining = 0): Line => ({ guestId: "gran", totalCardsPlayed, blitzPileRemaining });

const row = (line: Line) => ({
  userId: line.userId ?? null,
  guestId: line.guestId ?? null,
  totalCardsPlayed: line.totalCardsPlayed ?? null,
  blitzPileRemaining: line.blitzPileRemaining ?? null,
  typedScore: line.typedScore ?? null,
});

/**
 * A game to 50 between Ann and her guest Gran, held in memory. It applies the
 * writes that writeRound makes, so tests read the saved game, not the calls.
 */
function table(rounds: Line[][], fields: object = {}) {
  const game = {
    id: "game",
    kind: "CIRCLE",
    organizationId: "circle",
    startedAt: new Date("2026-06-15T15:00:00Z"),
    createdAt: new Date("2026-06-15T14:00:00Z"),
    isFinished: false,
    winnerId: null as string | null,
    endedAt: null as Date | null,
    winThreshold: 50,
    players: [
      { id: "s1", userId: "ann", guestId: null, accentColor: null, user: { username: "Ann", clerk_user_id: "clerk-ann" }, guestUser: null },
      { id: "s2", userId: null, guestId: "gran", accentColor: null, user: null, guestUser: { name: "Gran" } },
    ],
    rounds: rounds.map((lines, index) => ({
      id: `r${index + 1}`,
      round: index + 1,
      revision: 0,
      scores: lines.map(row),
    })),
    ...fields,
  };
  const tx = {
    $queryRaw: async () => [],
    game: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        where.id === game.id ? structuredClone(game) : null,
      update: async ({ data }: { data: object }) => Object.assign(game, data),
    },
    round: {
      create: async ({ data }: { data: { round: number; scores: { create: Line[] } } }) => {
        const round = { id: `r${data.round}`, round: data.round, revision: 0, scores: data.scores.create.map(row) };
        game.rounds.push(round);
        return structuredClone(round);
      },
      update: async ({ where, data }: {
        where: { id: string };
        data: { revision: { increment: number }; scores: { updateMany: { where: Line; data: Line }[] } };
      }) => {
        const round = game.rounds.find((saved) => saved.id === where.id)!;
        round.revision += data.revision.increment;
        for (const change of data.scores.updateMany) {
          for (const score of round.scores) {
            const matches = change.where.userId
              ? score.userId === change.where.userId
              : score.guestId === change.where.guestId;
            if (matches) Object.assign(score, row({ ...change.where, ...change.data }));
          }
        }
        return structuredClone(round);
      },
    },
  };
  const db = { $transaction: (run: (client: typeof tx) => unknown) => run(tx) } as unknown as PrismaClient;
  return {
    game,
    add: (roundNumber: number, scores: Line[]) =>
      writeRound(db, caller, { kind: "create", gameId: "game", roundNumber, scores }),
    correct: (roundId: string, scores: Line[], expectedRevision = 0) =>
      writeRound(db, caller, { kind: "edit", gameId: "game", roundId, expectedRevision, scores }),
  };
}

describe("adding a round", () => {
  it("saves it after the last one and leaves an unwon game open", async () => {
    const { game, add } = table([[ann(20), gran(10, 1)]]);
    expect(await add(2, [ann(12, 1), gran(14)])).toMatchObject({
      ok: true,
      transition: null,
      write: { kind: "created", gameKind: "CIRCLE", roundNumber: 2, playerCount: 2, entryMode: "cards" },
    });
    expect(game.rounds[1].scores).toEqual([row(ann(12, 1)), row(gran(14))]);
    expect(game).toMatchObject({ isFinished: false, winnerId: null, endedAt: null });
  });

  it("finishes the game, now, when someone reaches the target", async () => {
    const { game, add } = table([[ann(20), gran(30)]]);
    expect(await add(2, [ann(12, 1), gran(20)])).toMatchObject({
      ok: true,
      transition: { kind: "finished", winnerId: "gran", endedAt: new Date(), roundCount: 2, startedAt: new Date("2026-06-15T15:00:00Z") },
    });
    expect(game).toMatchObject({ isFinished: true, winnerId: "gran", endedAt: new Date() });
  });

  it("explains why a round out of turn, already recorded or after the end is refused", async () => {
    const open = table([[ann(20), gran(10, 1)]]);
    expect(await open.add(3, [ann(9), gran(9)])).toMatchObject({
      ok: false,
      reason: "stale_round",
      message: "The next round is 2. Refresh to see the current scores.",
    });
    expect(await open.add(1, [ann(9), gran(9)])).toMatchObject({
      ok: false,
      reason: "round_conflict",
      message: "Round 1 was already recorded. Refresh to review its scores.",
    });
    const over = table([[ann(40), gran(10, 1)]], { isFinished: true });
    expect(await over.add(2, [ann(9), gran(9)])).toMatchObject({
      ok: false,
      reason: "game_finished",
      message: "This game has finished. Edit a recorded round to correct its scores.",
    });
    expect([open.game.rounds.length, over.game.rounds.length]).toEqual([1, 1]);
  });

  it("refuses scores that leave out a player or name someone else", async () => {
    const { game, add } = table([]);
    for (const scores of [
      [ann(20), { userId: "bea", totalCardsPlayed: 9, blitzPileRemaining: 0 }],
      [ann(20), gran(9), { userId: "bea", totalCardsPlayed: 9, blitzPileRemaining: 0 }],
      // A user id that matches the guest is still not the guest.
      [ann(20), { userId: "gran", totalCardsPlayed: 9, blitzPileRemaining: 0 }],
    ]) {
      expect(await add(1, scores)).toMatchObject({
        ok: false,
        reason: "invalid_input",
        message: "Scores must match the players in this game.",
      });
    }
    expect(game.rounds).toEqual([]);
  });
});

it("refuses a round that leaves out one of three players", async () => {
  const { game, add } = table([]);
  game.players.push({
    ...game.players[0], id: "s3", userId: "cal", guestId: null, guestUser: null, user: { username: "Cal", clerk_user_id: "clerk-cal" },
  });
  expect(await add(1, [ann(20), gran(9)])).toMatchObject({
    ok: false,
    message: "Scores must match the players in this game.",
  });
  expect(game.rounds).toEqual([]);
});

describe("sending the same round twice", () => {
  it("saves it once, whatever order the players are in", async () => {
    const { game, add } = table([[ann(20), gran(10, 1)]]);
    const before = structuredClone(game);
    expect(await add(1, [gran(10, 1), ann(20)])).toMatchObject({
      ok: true,
      round: { id: "r1", revision: 0 },
      write: { kind: "unchanged" },
      transition: null,
    });
    expect(game).toEqual(before);
  });

  it.each([
    ["the finish was never recorded", { isFinished: false, winnerId: null, endedAt: null }],
    ["the wrong winner was recorded", { isFinished: true, winnerId: "gran", endedAt: new Date("2026-06-15T15:30:00Z") }],
    ["the end time is missing", { isFinished: true, winnerId: "ann", endedAt: null }],
  ])("repairs a finished game where %s", async (_, stored) => {
    const { game, add } = table([[ann(40), gran(10, 1)], [ann(20), gran(9)]], stored);
    await add(2, [ann(20), gran(9)]);
    expect(game).toMatchObject({ isFinished: true, winnerId: "ann", endedAt: stored.endedAt ?? new Date() });
  });
});

describe("correcting a round", () => {
  it.each([
    ["cards played", [ann(21), gran(10, 1)]],
    ["the Blitz pile", [ann(20), gran(10, 2)]],
  ])("saves a change to only %s", async (_, scores) => {
    const { game, correct } = table([[ann(20), gran(10, 1)], [ann(9), gran(9)]]);
    expect(await correct("r1", scores)).toMatchObject({ ok: true, write: { kind: "corrected", roundNumber: 1 } });
    expect(game.rounds[0]).toMatchObject({ revision: 1, scores: scores.map(row) });
    expect(game.rounds[1]).toMatchObject({ revision: 0, scores: [row(ann(9)), row(gran(9))] });
  });

  it("saves a change to a typed total", async () => {
    const typed = (a: number, g: number) => [{ userId: "ann", typedScore: a }, { guestId: "gran", typedScore: g }];
    const { game, correct } = table([typed(20, 8)]);
    expect(await correct("r1", typed(20, 7))).toMatchObject({ ok: true, write: { kind: "corrected", entryMode: "total" } });
    expect(game.rounds[0].scores.map((score) => score.typedScore)).toEqual([20, 7]);
  });

  it("reopens a finished game when nobody has enough points any more", async () => {
    const { game, correct } = table([[ann(40), gran(10, 1)], [ann(10), gran(9)]], {
      isFinished: true, winnerId: "ann", endedAt: new Date("2026-06-15T15:30:00Z"),
    });
    expect(await correct("r1", [ann(30), gran(10, 1)])).toMatchObject({ transition: { kind: "reopened", winnerId: null } });
    expect(game).toMatchObject({ isFinished: false, winnerId: null, endedAt: null });
  });

  it("changes the winner of a finished game without moving when it ended", async () => {
    const endedAt = new Date("2026-06-15T15:30:00Z");
    const { game, correct } = table([[ann(40), gran(38)], [ann(12), gran(12, 1)]], { isFinished: true, winnerId: "ann", endedAt });
    expect(await correct("r2", [ann(12, 1), gran(12)])).toMatchObject({ ok: true, transition: null });
    expect(game).toMatchObject({ isFinished: true, winnerId: "gran", endedAt });
  });

  it("refuses when someone else changed the round first, or it is gone", async () => {
    const { game, correct } = table([[ann(20), gran(10, 1)]]);
    await correct("r1", [ann(21), gran(10, 1)]);
    expect(await correct("r1", [ann(22), gran(10, 1)])).toMatchObject({
      ok: false,
      reason: "round_conflict",
      message: "This round changed while you were editing. Review the latest scores before saving again.",
    });
    expect(await correct("r9", [ann(22), gran(10, 1)])).toMatchObject({ ok: false, reason: "stale_round" });
    expect(game.rounds[0].scores[0].totalCardsPlayed).toBe(21);
  });

  it.each([
    ["is missing a player", [ann(20)]],
    ["has one player twice", [ann(20), ann(9)]],
    ["has everyone plus a repeat", [ann(20), gran(9), ann(9)]],
    ["includes someone who isn't playing", [ann(20), { userId: "bea", totalCardsPlayed: 9, blitzPileRemaining: 1 }]],
    ["has an extra player", [ann(20), gran(9), { userId: "bea", totalCardsPlayed: 9, blitzPileRemaining: 1 }]],
  ])("refuses to correct a stored round that %s", async (_, stored) => {
    const { game, correct } = table([stored]);
    expect(await correct("r1", [ann(22), gran(10, 1)])).toMatchObject({ ok: false, reason: "invalid_input" });
    expect(game.rounds[0].revision).toBe(0);
  });
});

it("writes nothing for a caller from another Circle", async () => {
  const { game, add } = table([], { organizationId: "other-circle" });
  await expect(add(1, [ann(20), gran(10, 1)])).rejects.toThrow("active circle");
  expect(game.rounds).toEqual([]);
});
