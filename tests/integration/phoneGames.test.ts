import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";
import { claimPhoneGame } from "../../src/server/games/claimPhoneGame";
import { writeRound } from "../../src/server/scoring/writeRound";

assert.equal(
  process.env.BLITZER_INTEGRATION_TEST,
  "1",
  "Use the disposable database runner",
);
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});
after(() => db.$disconnect());

async function claimant() {
  const id = randomUUID();
  const host = await db.user.create({
    data: {
      email: `${id}@example.test`,
      clerk_user_id: `clerk-${id}`,
      username: id,
      accentColor: "#c44536",
    },
  });
  return {
    host,
    clerkUserId: host.clerk_user_id,
    posthog: { captureImmediate: async () => {} },
  };
}

function phoneGame(rounds: [number, number][], winThreshold = 50) {
  const host = { id: randomUUID(), name: "Ana", isHost: true };
  const guest = { id: randomUUID(), name: "Bo", isHost: false };
  return {
    id: randomUUID(),
    startedAt: "2026-12-27T19:00:00.000Z",
    endedAt: undefined as string | undefined,
    winThreshold,
    players: [host, guest],
    rounds: rounds.map(([hostCards, guestCards], index) => ({
      id: randomUUID(),
      revision: 0,
      savedAt: `2026-12-27T19:${10 + index}:00.000Z`,
      scores: [
        { guestId: host.id, totalCardsPlayed: hostCards, blitzPileRemaining: 0, typedScore: null },
        { guestId: guest.id, totalCardsPlayed: guestCards, blitzPileRemaining: 5, typedScore: null },
      ],
    })),
  };
}

const load = (id: string) =>
  db.game.findUniqueOrThrow({
    where: { id },
    include: {
      players: { include: { guestUser: true } },
      rounds: { include: { scores: true }, orderBy: { round: "asc" } },
    },
  });

test("an unfinished phone game carries on in the account", async () => {
  const caller = await claimant();
  const input = phoneGame([[20, 15]]);
  assert.deepEqual(await claimPhoneGame(db, caller, input), {
    ok: true,
    gameId: input.id,
  });

  const game = await load(input.id);
  assert.equal(game.kind, "PICKUP");
  assert.equal(game.hostUserId, caller.host.id);
  assert.equal(game.isFinished, false);
  assert.equal(game.startedAt?.toISOString(), input.startedAt);
  assert.equal(game.rounds[0].createdAt.toISOString(), input.rounds[0].savedAt);
  const hostSeat = game.players.find((player) => player.userId)!;
  const guestSeat = game.players.find((player) => player.guestId)!;
  assert.equal(hostSeat.userId, caller.host.id);
  assert.equal(hostSeat.accentColor, "#c44536");
  assert.equal(guestSeat.guestUser?.name, "Bo");
  assert.equal(
    game.rounds[0].scores.find((score) => score.userId)?.totalCardsPlayed,
    20,
  );

  const next = await writeRound(
    db,
    { userId: caller.clerkUserId },
    {
      kind: "create",
      gameId: input.id,
      roundNumber: 2,
      scores: [
        { userId: caller.host.id, totalCardsPlayed: 35, blitzPileRemaining: 0 },
        { guestId: guestSeat.guestId, totalCardsPlayed: 10, blitzPileRemaining: 2 },
      ],
    },
  );
  assert.equal(next.ok, true);
  assert.equal((await load(input.id)).winnerId, caller.host.id);
});

test("a finished phone game keeps its winner, worked out on the server", async () => {
  const caller = await claimant();
  const input = {
    ...phoneGame([[10, 35], [10, 35]]),
    endedAt: "2026-12-27T19:12:00.000Z",
    winnerId: "ignored",
  };
  assert.equal((await claimPhoneGame(db, caller, input)).ok, true);
  const game = await load(input.id);
  assert.equal(game.isFinished, true);
  assert.equal(
    game.winnerId,
    game.players.find((player) => player.guestId)!.guestId,
  );
  assert.equal(game.endedAt?.toISOString(), input.endedAt);
});

test("saving again, or twice at once, leaves one game", async () => {
  const caller = await claimant();
  const input = phoneGame([[20, 15]]);
  const results = await Promise.all([
    claimPhoneGame(db, caller, input),
    claimPhoneGame(db, caller, input),
  ]);
  results.push(await claimPhoneGame(db, caller, input));
  assert.ok(results.every((result) => result.ok));
  const game = await load(input.id);
  assert.equal(game.rounds.length, 1);
  assert.equal(game.players.length, 2);
  assert.equal(
    await db.guestUser.count({ where: { createdById: caller.host.id } }),
    1,
  );
});

test("another account can't take or change a saved game", async () => {
  const caller = await claimant();
  const other = await claimant();
  const input = phoneGame([[20, 15]]);
  await claimPhoneGame(db, caller, input);
  const result = await claimPhoneGame(db, other, input);
  assert.equal(!result.ok && result.reason, "claimed_by_another");
  assert.equal((await load(input.id)).hostUserId, caller.host.id);
});

test("a tampered game is refused and nothing is written", async () => {
  const caller = await claimant();
  const good = phoneGame([[20, 15]]);
  const badScore = structuredClone(good);
  badScore.rounds[0].scores[0].totalCardsPlayed = 400;
  const stranger = structuredClone(good);
  stranger.rounds[0].scores[1].guestId = randomUUID();
  const twoHosts = structuredClone(good);
  twoHosts.players[1].isHost = true;
  const endless = structuredClone(good);
  endless.rounds = Array.from({ length: 101 }, () => endless.rounds[0]);
  for (const input of [badScore, stranger, twoHosts, endless, null]) {
    const result = await claimPhoneGame(db, caller, input);
    assert.equal(!result.ok && result.reason, "invalid_input");
  }
  assert.equal(await db.game.count({ where: { hostUserId: caller.host.id } }), 0);
  assert.equal(await db.guestUser.count({ where: { createdById: caller.host.id } }), 0);
});

test("times in the future are held to now", async () => {
  const caller = await claimant();
  const input = { ...phoneGame([[20, 15]]), startedAt: "2099-01-01T00:00:00.000Z" };
  assert.equal((await claimPhoneGame(db, caller, input)).ok, true);
  assert.ok((await load(input.id)).createdAt <= new Date());
});

test("a retry that carries other scores is refused, and an older copy is not", async () => {
  const caller = await claimant();
  const input = phoneGame([[20, 15]]);
  await claimPhoneGame(db, caller, input);

  const longer = { ...input, rounds: [...input.rounds, ...input.rounds] };
  const corrected = structuredClone(input);
  corrected.rounds[0].scores[0].totalCardsPlayed = 21;
  for (const changed of [longer, corrected]) {
    const result = await claimPhoneGame(db, caller, changed);
    assert.equal(!result.ok && result.reason, "saved_differently");
  }
  assert.equal((await load(input.id)).rounds.length, 1);

  // The account's copy has moved on; everything on the phone is in it.
  const later = phoneGame([[20, 15], [10, 12]]);
  await claimPhoneGame(db, caller, later);
  const older = { ...later, rounds: later.rounds.slice(0, 1) };
  assert.equal((await claimPhoneGame(db, caller, older)).ok, true);
});

test("player ids from the browser never reach the database", async () => {
  const caller = await claimant();
  const other = await claimant();
  const taken = await db.guestUser.create({
    data: { name: "Someone", createdById: other.host.id },
  });
  for (const id of [randomUUID(), taken.id]) {
    // A guest carrying an id that is already a user's, then a guest's.
    if (id !== taken.id)
      await db.user.create({
        data: { id, email: `${id}@example.test`, clerk_user_id: id, username: id },
      });
    const input = phoneGame([[20, 15]]);
    const guestId = input.players[1].id;
    const colliding = JSON.parse(JSON.stringify(input).replaceAll(guestId, id));
    assert.equal((await claimPhoneGame(db, caller, colliding)).ok, true);
    const seats = (await load(input.id)).players.map((player) => player.guestId);
    assert.ok(!seats.includes(id));
  }
});

test("guests tied on everything keep the phone's winner", async () => {
  const caller = await claimant();
  for (let attempt = 0; attempt < 5; attempt++) {
    const input = phoneGame([[4, 0]], 25);
    const guests = ["Bo", "Cy", "Di"].map((name) => ({
      id: randomUUID(),
      name,
      isHost: false,
    }));
    const host = input.players[0];
    input.players = [host, ...guests];
    input.rounds[0].scores = [
      { guestId: host.id, totalCardsPlayed: 4, blitzPileRemaining: 0, typedScore: null },
      ...guests.map(({ id }) => ({ guestId: id, totalCardsPlayed: 32, blitzPileRemaining: 1, typedScore: null })),
    ];
    await claimPhoneGame(db, caller, input);
    const game = await load(input.id);
    const winner = game.players.find((player) => player.guestId === game.winnerId);
    const first = [...guests].sort((a, b) => a.id.localeCompare(b.id))[0];
    assert.equal(winner?.guestUser?.name, first.name);
  }
});

test("times from a wrong clock are put in order, not refused", async () => {
  const caller = await claimant();
  const input = phoneGame([[10, 35], [10, 35]]);
  input.startedAt = "0000-01-01T00:00:00.000Z";
  input.rounds[1].savedAt = "2026-12-27T18:00:00.000Z";
  input.endedAt = "2026-12-27T17:00:00.000Z";
  assert.equal((await claimPhoneGame(db, caller, input)).ok, true);
  const game = await load(input.id);
  assert.equal(game.startedAt?.getUTCFullYear(), 2020);
  const [first, second] = game.rounds.map((round) => round.createdAt.getTime());
  assert.ok(first <= second && second <= game.endedAt!.getTime());

  const named = phoneGame([[20, 15]]);
  named.players[1].name = "B\0o";
  const result = await claimPhoneGame(db, caller, named);
  assert.equal(!result.ok && result.reason, "invalid_input");
});

test("swapping two guests' scores is a different game, unless they can't be told apart", async () => {
  const caller = await claimant();
  const threePlayers = (names: [string, string]) => {
    const input = phoneGame([[20, 15], [10, 12]]);
    const third = { id: randomUUID(), name: names[1], isHost: false };
    input.players[1].name = names[0];
    input.players.push(third);
    for (const round of input.rounds)
      round.scores.push({ guestId: third.id, totalCardsPlayed: 9, blitzPileRemaining: 2, typedScore: null });
    return input;
  };
  const swap = (input: ReturnType<typeof phoneGame>, rounds: number[]) => {
    const swapped = structuredClone(input);
    for (const index of rounds) {
      const [, second, third] = swapped.rounds[index].scores;
      [second.guestId, third.guestId] = [third.guestId, second.guestId];
    }
    return swapped;
  };

  const named = threePlayers(["Bo", "Cy"]);
  await claimPhoneGame(db, caller, named);
  assert.equal((await claimPhoneGame(db, caller, named)).ok, true);
  for (const rounds of [[0], [0, 1]]) {
    const result = await claimPhoneGame(db, caller, swap(named, rounds));
    assert.equal(!result.ok && result.reason, "saved_differently");
  }

  const twins = threePlayers(["Bo", "Bo"]);
  await claimPhoneGame(db, caller, twins);
  const result = await claimPhoneGame(db, caller, swap(twins, [0]));
  assert.equal(!result.ok && result.reason, "saved_differently");
  assert.equal((await claimPhoneGame(db, caller, swap(twins, [0, 1]))).ok, true);
});
