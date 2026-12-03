import assert from "node:assert/strict";
import { after, test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";
import {
  getCircleYearGames,
  getYearHistoryForUser,
} from "../../src/server/queries/yearInBlitz";

assert.equal(process.env.BLITZER_INTEGRATION_TEST, "1", "Use npm run test:integration");
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});
after(() => prisma.$disconnect());

test("Year in Blitz loads a year's games on the year's own clock", async () => {
  const orgId = "org_year_test";
  const ana = await prisma.user.create({
    data: { clerk_user_id: "year-ana", email: "year-ana@example.invalid", username: "year-ana" },
  });
  const ben = await prisma.user.create({
    data: { clerk_user_id: "year-ben", email: "year-ben@example.invalid", username: "year-ben" },
  });
  const seats = [{ userId: ana.id }, { userId: ben.id }];

  async function finished(
    label: string,
    endedAt: string,
    { kind = "CIRCLE", org = orgId, done = true }: { kind?: "CIRCLE" | "PICKUP"; org?: string; done?: boolean } = {},
  ) {
    const game = await prisma.game.create({
      data: {
        kind,
        organizationId: kind === "CIRCLE" ? org : null,
        isFinished: done,
        winnerId: done ? ana.id : null,
        endedAt: done ? new Date(endedAt) : null,
        createdAt: new Date(endedAt),
        players: { create: seats },
        rounds: {
          create: {
            round: 1,
            scores: {
              create: [
                { userId: ana.id, totalCardsPlayed: 40, blitzPileRemaining: 0 },
                { userId: ben.id, totalCardsPlayed: 20, blitzPileRemaining: 3 },
              ],
            },
          },
        },
      },
    });
    return [label, game.id] as const;
  }

  const ids = Object.fromEntries(
    await Promise.all([
      finished("lastYear", "2026-01-01T09:59:00Z"),
      finished("firstOfYear", "2026-01-01T10:00:00Z"),
      finished("summerPickup", "2026-07-04T20:00:00Z", { kind: "PICKUP" }),
      // 11:30 p.m. on New Year's Eve in Toronto.
      finished("newYearsEve", "2027-01-01T04:30:00Z"),
      finished("nextYear", "2027-01-01T10:00:00Z"),
      finished("otherCircle", "2026-05-01T20:00:00Z", { org: "org_year_other" }),
      finished("unfinished", "2026-05-02T20:00:00Z", { done: false }),
    ]),
  );

  const circle = (await getCircleYearGames(orgId, 2026, prisma)).map((g) => g.gameId).sort();
  assert.deepEqual(circle, [ids.firstOfYear, ids.newYearsEve].sort());

  // A player's history runs up to the year's end, earlier years included,
  // so badges can tell a first award from a repeat.
  const history = await getYearHistoryForUser(ana.id, 2026, prisma);
  assert.deepEqual(
    history.map((g) => g.gameId).sort(),
    [ids.lastYear, ids.firstOfYear, ids.summerPickup, ids.newYearsEve, ids.otherCircle].sort(),
  );
  const eve = history.find((g) => g.gameId === ids.newYearsEve)!;
  assert.equal(eve.finishedAt, "2027-01-01T04:30:00.000Z");
  assert.deepEqual(eve.deltasByRound[ben.id], [14]);
  assert.deepEqual(eve.blitzByRound[ana.id], [0]);
});
