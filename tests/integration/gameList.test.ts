import assert from "node:assert/strict";
import { after, test } from "node:test";
import { readFile } from "node:fs/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";
import {
  getGameListPageForViewer,
  getHomeTableForViewer,
} from "../../src/server/queries/gameList";
import {
  GAME_LIST_PAGE_SIZE,
  GAME_PLAYER_OPTION_LIMIT,
} from "../../src/lib/gameList";

assert.equal(
  process.env.BLITZER_INTEGRATION_TEST,
  "1",
  "Use npm run test:integration",
);
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});
after(() => prisma.$disconnect());

test("game pages preserve circle/pickup scope, stable cursors, minimal DTOs, and started times", async (context) => {
  const [player, outsider] = await Promise.all(
    ["viewer", "outsider"].map((name) =>
      prisma.user.create({
        data: {
          clerk_user_id: `list-${name}`,
          username: `list-${name}`,
          email: `private-${name}@example.invalid`,
        },
      }),
    ),
  );
  const guest = await prisma.guestUser.create({
    data: {
      name: "List guest",
      createdById: player.id,
      emailSent: "private-guest@example.invalid",
      invitationSent: true,
    },
  });
  const createdAt = new Date("2026-09-05T01:00:00Z");
  const startedAt = new Date("2026-09-05T04:00:00Z");
  const visible = await Promise.all(
    Array.from({ length: 25 }, () =>
      prisma.game.create({
        data: {
          kind: "CIRCLE",
          organizationId: "list-circle",
          createdAt,
          startedAt,
          players: { create: [{ userId: player.id }, { guestId: guest.id }] },
        },
      }),
    ),
  );
  const pickup = await prisma.game.create({
    data: {
      kind: "PICKUP",
      createdAt,
      startedAt,
      joinToken: "private-token",
      joinCode: "private-code",
      players: { create: { userId: player.id } },
    },
  });
  visible.push(pickup);
  await prisma.game.create({
    data: {
      kind: "CIRCLE",
      organizationId: "other-list-circle",
      players: { create: { userId: player.id } },
    },
  });
  await prisma.game.create({
    data: { kind: "PICKUP", players: { create: { userId: outsider.id } } },
  });
  const legacy = await prisma.game.create({
    data: { kind: "LEGACY", players: { create: { userId: player.id } } },
  });
  await prisma.round.create({
    data: {
      gameId: pickup.id,
      round: 1,
      scores: {
        create: {
          userId: player.id,
          totalCardsPlayed: 10,
          blitzPileRemaining: 0,
        },
      },
    },
  });
  const viewer = { userId: player.clerk_user_id, orgId: "list-circle" };
  const first = await getGameListPageForViewer(viewer, {}, "current", prisma);
  assert.equal(first.games.length, GAME_LIST_PAGE_SIZE);
  assert.equal(first.totalMatches, 26);
  assert.equal(first.legacyCount, 1);
  assert.ok(first.nextCursor);
  const second = await getGameListPageForViewer(
    viewer,
    { cursor: first.nextCursor },
    "current",
    prisma,
  );
  assert.equal(second.games.length, 6);
  assert.equal(second.nextCursor, null);
  const all = [...first.games, ...second.games];
  assert.deepEqual(
    all.map((game) => game.id),
    visible
      .map((game) => game.id)
      .sort()
      .reverse(),
  );
  assert.equal(new Set(all.map((game) => game.id)).size, 26);
  assert.equal(all.find((game) => game.id === pickup.id)?.roundCount, 1);
  assert.equal(all[0].startedAt, startedAt.toISOString());
  const serialized = JSON.stringify(first);
  assert.doesNotMatch(
    serialized,
    /private-|clerk_user_id|email|invitation|joinToken|joinCode|scores/,
  );
  assert.deepEqual(JSON.parse(serialized), first);
  const oldPayload = await prisma.game.findMany({
    where: {
      OR: [
        { kind: "CIRCLE", organizationId: viewer.orgId },
        {
          kind: "PICKUP",
          players: { some: { user: { clerk_user_id: viewer.userId } } },
        },
      ],
    },
    include: {
      players: { include: { user: true, guestUser: true } },
      rounds: true,
    },
    orderBy: { createdAt: "desc" },
  });
  const oldBytes = Buffer.byteLength(JSON.stringify(oldPayload));
  const newBytes = Buffer.byteLength(serialized);
  assert.ok(newBytes < oldBytes);
  context.diagnostic(
    `Same synthetic history: old query returned ${oldPayload.length} games / ${oldBytes} serialized bytes; new page returned ${first.games.length} of ${first.totalMatches} games / ${newBytes} bytes, including filter options and counts.`,
  );

  // The runner owns this disposable database. Reapply the exact additive
  // migration after fixtures exist, then verify their rows are preserved.
  await prisma.$executeRawUnsafe('DROP INDEX "Game_created_at_id_idx"');
  const migration = await readFile(
    new URL(
      "../../src/server/db/migrations/20260905020000_game_list_cursor_index/migration.sql",
      import.meta.url,
    ),
    "utf8",
  );
  await prisma.$executeRawUnsafe(migration);
  assert.equal(
    await prisma.game.count({
      where: { id: { in: visible.map((game) => game.id) } },
    }),
    visible.length,
  );
  assert.deepEqual(
    (
      await getGameListPageForViewer(
        { userId: player.clerk_user_id },
        {},
        "current",
        prisma,
      )
    ).games.map((game) => game.id),
    [pickup.id],
  );
  assert.deepEqual(
    (await getGameListPageForViewer(viewer, {}, "legacy", prisma)).games.map(
      (game) => game.id,
    ),
    [legacy.id],
  );
  assert.deepEqual(
    (
      await getGameListPageForViewer(
        viewer,
        { cursor: "invalid" },
        "current",
        prisma,
      )
    ).games,
    first.games,
  );
});

test("status filters distinguish waiting and expired lobbies and apply before pagination", async () => {
  const player = await prisma.user.create({
    data: {
      clerk_user_id: "list-status",
      username: "list-status",
      email: "list-status@example.invalid",
    },
  });
  const now = new Date("2026-09-05T12:00:00Z");
  const create = (data: Record<string, unknown>) =>
    prisma.game.create({
      data: {
        kind: "PICKUP",
        createdAt: now,
        players: { create: { userId: player.id } },
        ...data,
      },
    });
  const waiting = await create({ startedAt: null });
  const expired = await create({
    startedAt: null,
    createdAt: new Date("2026-09-04"),
  });
  const completed = await create({ isFinished: true, winnerId: player.id });
  const ended = await create({ endedAt: now });
  const active = await create({});
  for (const [status, game] of Object.entries({
    lobby: waiting,
    expired,
    completed,
    ended,
    active,
  })) {
    const page = await getGameListPageForViewer(
      { userId: player.clerk_user_id },
      { status },
      "current",
      prisma,
      now,
    );
    assert.deepEqual(
      page.games.map((row) => row.id),
      [game.id],
    );
    assert.equal(page.games[0].status, status);
    if (status === "lobby" || status === "expired")
      assert.equal(page.games[0].startedAt, null);
  }
});

test("bounded player options search all visible games and filters require every selected player", async () => {
  const player = await prisma.user.create({
    data: {
      clerk_user_id: "list-options",
      username: "list-options",
      email: "list-options@example.invalid",
    },
  });
  const guests = await Promise.all(
    Array.from({ length: 60 }, (_, index) =>
      prisma.guestUser.create({
        data: {
          name:
            index === 0
              ? "Zebra rare guest"
              : `Guest ${String(index).padStart(2, "0")}`,
          createdById: player.id,
        },
      }),
    ),
  );
  const games = await Promise.all(
    guests.map((guest, index) =>
      prisma.game.create({
        data: {
          kind: "PICKUP",
          createdAt: new Date(2026, 0, index + 1),
          players: { create: [{ userId: player.id }, { guestId: guest.id }] },
        },
      }),
    ),
  );
  const viewer = { userId: player.clerk_user_id };
  const first = await getGameListPageForViewer(viewer, {}, "current", prisma);
  assert.equal(first.games.length, GAME_LIST_PAGE_SIZE);
  assert.equal(first.playerOptions.length, GAME_PLAYER_OPTION_LIMIT);
  assert.equal(first.hasMorePlayerOptions, true);
  assert.ok(!first.games.some((game) => game.id === games[0].id));
  const search = await getGameListPageForViewer(
    viewer,
    { search: "zebra" },
    "current",
    prisma,
  );
  assert.deepEqual(search.playerOptions, [
    { key: `guest:${guests[0].id}`, name: "Zebra rare guest" },
  ]);
  const matching = await getGameListPageForViewer(
    viewer,
    {
      player: [`user:${player.id}`, `guest:${guests[0].id}`],
      search: "Guest 59",
    },
    "current",
    prisma,
  );
  assert.deepEqual(
    matching.games.map((game) => game.id),
    [games[0].id],
  );
  assert.equal(matching.totalMatches, 1);
  assert.ok(
    matching.playerOptions.some(
      (option) => option.key === `guest:${guests[0].id}`,
    ),
  );
  assert.ok(
    matching.playerOptions.some(
      (option) => option.key === `guest:${guests[59].id}`,
    ),
  );
  const nobody = await getGameListPageForViewer(
    viewer,
    { player: [`guest:${guests[0].id}`, `guest:${guests[1].id}`] },
    "current",
    prisma,
  );
  assert.equal(nobody.totalMatches, 0);
  const tooMany = await getGameListPageForViewer(
    viewer,
    { player: guests.slice(0, 9).map((guest) => `guest:${guest.id}`) },
    "current",
    prisma,
  );
  assert.equal(tooMany.totalMatches, 0);
});

test("the tag filter matches case-insensitively within the viewer's games", async () => {
  const viewer = await prisma.user.create({
    data: {
      clerk_user_id: "tag-viewer",
      username: "tag-viewer",
      email: "tag-viewer@example.invalid",
    },
  });
  const game = (tag: string | null, organizationId = "tag-circle") =>
    prisma.game.create({
      data: {
        kind: "CIRCLE",
        organizationId,
        tag,
        players: { create: [{ userId: viewer.id }] },
      },
    });
  const [tagged] = await Promise.all([
    game("Stoned"),
    game("sober"),
    game(null),
    game("stoned", "another-circle"),
  ]);
  const page = await getGameListPageForViewer(
    { userId: "tag-viewer", orgId: "tag-circle" },
    { tag: "STONED" },
    "current",
    prisma,
  );
  assert.deepEqual(
    page.games.map((item) => [item.id, item.tag]),
    [[tagged.id, "Stoned"]],
  );
  assert.equal(page.filters.tag, "STONED");
});

test("Home leads with the viewer's game in progress, else their Circle's last finished table", async () => {
  const [viewer, friend] = await Promise.all(
    ["home-viewer", "home-friend"].map((name) =>
      prisma.user.create({
        data: {
          clerk_user_id: name,
          username: name,
          email: `private-${name}@example.invalid`,
        },
      }),
    ),
  );
  const guest = await prisma.guestUser.create({
    data: { name: "Home guest", createdById: viewer.id },
  });
  const now = new Date("2026-12-06T12:00:00Z");
  const daysAgo = (days: number) =>
    new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  const roster = [
    { userId: viewer.id },
    { userId: friend.id },
    { guestId: guest.id },
  ];
  const who = { userId: "home-viewer", orgId: "home-circle" };

  // Nothing played yet.
  assert.equal(await getHomeTableForViewer(who, prisma, now), null);

  const finished = await prisma.game.create({
    data: {
      kind: "CIRCLE",
      organizationId: "home-circle",
      createdAt: daysAgo(3),
      startedAt: daysAgo(3),
      endedAt: daysAgo(3),
      isFinished: true,
      winnerId: friend.id,
      players: { create: roster },
    },
  });
  // Not the viewer's to resume or replay: another Circle's games, a
  // stranger's pickup game, a game left mid-way a month ago, a lobby that
  // has not started, and a game that was ended early.
  await prisma.game.create({
    data: {
      kind: "CIRCLE",
      organizationId: "another-home-circle",
      createdAt: daysAgo(1),
      startedAt: daysAgo(1),
      players: { create: [{ userId: viewer.id }] },
    },
  });
  await prisma.game.create({
    data: {
      kind: "CIRCLE",
      organizationId: "another-home-circle",
      createdAt: daysAgo(1),
      isFinished: true,
      players: { create: [{ userId: viewer.id }] },
    },
  });
  await prisma.game.create({
    data: {
      kind: "PICKUP",
      createdAt: daysAgo(1),
      startedAt: daysAgo(1),
      players: { create: [{ userId: friend.id }] },
    },
  });
  await prisma.game.create({
    data: {
      kind: "CIRCLE",
      organizationId: "home-circle",
      createdAt: daysAgo(30),
      startedAt: daysAgo(30),
      players: { create: roster },
    },
  });
  await prisma.game.create({
    data: {
      kind: "PICKUP",
      createdAt: now,
      startedAt: null,
      players: { create: [{ userId: viewer.id }] },
    },
  });
  await prisma.game.create({
    data: {
      kind: "CIRCLE",
      organizationId: "home-circle",
      createdAt: daysAgo(2),
      startedAt: daysAgo(2),
      endedAt: daysAgo(2),
      players: { create: roster },
    },
  });

  const last = await getHomeTableForViewer(who, prisma, now);
  assert.equal(last?.kind, "last");
  assert.equal(last.game.id, finished.id);
  assert.equal(last.game.winnerName, "home-friend");
  assert.equal(last.endedAt, daysAgo(3).toISOString());
  assert.deepEqual(
    last.game.players.map((player) => player.name).sort(),
    ["Home guest", "home-friend", "home-viewer"],
  );
  // Without a Circle there is no table to seat again.
  assert.equal(
    await getHomeTableForViewer({ userId: "home-viewer" }, prisma, now),
    null,
  );

  const active = await prisma.game.create({
    data: {
      kind: "CIRCLE",
      organizationId: "home-circle",
      winThreshold: 100,
      createdAt: daysAgo(0.1),
      startedAt: daysAgo(0.1),
      players: { create: roster },
    },
  });
  const waiting = await getHomeTableForViewer(who, prisma, now);
  assert.equal(waiting?.kind, "active");
  assert.equal(waiting.game.id, active.id);
  assert.equal(waiting.game.roundCount, 0);
  assert.deepEqual(
    waiting.standings.map((player) => player.score),
    [0, 0, 0],
  );

  // Round 1 by cards, round 2 by typed totals: both count.
  await prisma.round.create({
    data: {
      gameId: active.id,
      round: 1,
      scores: {
        create: [
          { userId: viewer.id, totalCardsPlayed: 12, blitzPileRemaining: 4 },
          { userId: friend.id, totalCardsPlayed: 20, blitzPileRemaining: 0 },
          { guestId: guest.id, totalCardsPlayed: 3, blitzPileRemaining: 9 },
        ],
      },
    },
  });
  await prisma.round.create({
    data: {
      gameId: active.id,
      round: 2,
      scores: {
        create: [
          { userId: viewer.id, typedScore: 25 },
          { userId: friend.id, typedScore: -2 },
          { guestId: guest.id, typedScore: 4 },
        ],
      },
    },
  });
  const table = await getHomeTableForViewer(who, prisma, now);
  assert.equal(table?.kind, "active");
  assert.equal(table.winThreshold, 100);
  assert.equal(table.game.roundCount, 2);
  assert.deepEqual(
    table.standings.map((player) => [player.name, player.score]),
    [
      ["home-viewer", 29],
      ["home-friend", 18],
      ["Home guest", -11],
    ],
  );
  assert.equal(new Set(table.standings.map((player) => player.color)).size, 3);
  const serialized = JSON.stringify(table);
  assert.doesNotMatch(serialized, /private-|clerk_user_id|email|joinToken/);
  assert.deepEqual(JSON.parse(serialized), table);

  // A pickup game the viewer started later is the one to go back to.
  const pickup = await prisma.game.create({
    data: {
      kind: "PICKUP",
      createdAt: now,
      startedAt: now,
      players: { create: [{ userId: viewer.id }, { guestId: guest.id }] },
    },
  });
  const resumed = await getHomeTableForViewer(
    { userId: "home-viewer" },
    prisma,
    now,
  );
  assert.equal(resumed?.kind, "active");
  assert.equal(resumed.game.id, pickup.id);
});
