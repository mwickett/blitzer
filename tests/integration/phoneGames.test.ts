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
    ...phoneGame([[10, 40], [10, 40]]),
    endedAt: "2026-12-27T19:12:00.000Z",
    winnerId: "ignored",
  };
  assert.equal((await claimPhoneGame(db, caller, input)).ok, true);
  const game = await load(input.id);
  assert.equal(game.isFinished, true);
  assert.equal(game.winnerId, input.players[1].id);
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
