import {
  computeBadges,
  gameMomentBadges,
  MILESTONES,
  tierName,
  type Badge,
  type BadgeGame,
  type BadgeId,
} from "@/lib/scoring/badges";
import {
  findNamedMoments,
  SHORT_FUSE_MAX_ROUNDS,
  summarizeMomentHistory,
  type NamedMomentKind,
} from "@/lib/scoring/namedMoments";

/**
 * Year in Blitz: a player's and a Circle's year of finished games, for the
 * holidays. Everything is recomputed from the same round series the badges
 * use, so nothing new is stored.
 *
 * Years turn at 10:00 UTC, the small hours of New Year's Day across North
 * America, so a New Year's Eve game that runs past midnight still counts in
 * the year it was played. Months and days use the same shifted clock.
 */
export const YEAR_TURNS_AT_UTC_HOUR = 10;
const HOUR_MS = 3_600_000;
const EARLIEST_YEAR = 2000;

/** The first instant of `year` and of the year after it. */
export function yearBounds(year: number): { start: Date; end: Date } {
  return {
    start: new Date(Date.UTC(year, 0, 1, YEAR_TURNS_AT_UTC_HOUR)),
    end: new Date(Date.UTC(year + 1, 0, 1, YEAR_TURNS_AT_UTC_HOUR)),
  };
}

/** The date on Year in Blitz's clock, read with getUTC* methods. */
function recapClock(at: Date | string): Date {
  return new Date(new Date(at).getTime() - YEAR_TURNS_AT_UTC_HOUR * HOUR_MS);
}

export function recapYearOf(at: Date | string): number {
  return recapClock(at).getUTCFullYear();
}

const DAY = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const MONTH = new Intl.DateTimeFormat("en-US", {
  month: "long",
  timeZone: "UTC",
});

/** "Dec 31" for a timestamp, on the recap clock. */
export function formatRecapDay(at: Date | string): string {
  return DAY.format(recapClock(at));
}

/** "Dec 24" for a recap-clock date, YYYY-MM-DD. */
export function formatRecapDate(date: string): string {
  return DAY.format(new Date(`${date}T00:00:00Z`));
}

/** "December" for a month index, 0 for January. */
export function monthName(month: number): string {
  return MONTH.format(new Date(Date.UTC(2000, month, 1)));
}

/** The year to show: this one from December, otherwise the last full year. */
export function currentRecapYear(now: Date): number {
  const clock = recapClock(now);
  return clock.getUTCMonth() === 11
    ? clock.getUTCFullYear()
    : clock.getUTCFullYear() - 1;
}

/**
 * From December 20 through January the app points people at their year.
 * Returns that year, or null outside the season.
 */
export function yearInBlitzSeason(now: Date): number | null {
  const clock = recapClock(now);
  if (clock.getUTCMonth() === 11 && clock.getUTCDate() >= 20) {
    return clock.getUTCFullYear();
  }
  if (clock.getUTCMonth() === 0) return clock.getUTCFullYear() - 1;
  return null;
}

export function isYearOver(year: number, now: Date): boolean {
  return now.getTime() >= yearBounds(year).end.getTime();
}

/** A year from a URL segment: whole, not before 2000, not in the future. */
export function parseRecapYear(segment: string, now: Date): number | null {
  if (!/^\d{4}$/.test(segment)) return null;
  const year = Number(segment);
  return year >= EARLIEST_YEAR && year <= recapYearOf(now) ? year : null;
}

export type YearMomentKind = NamedMomentKind | "bounce_back";

/** Names for one and for several, in the order the page lists them. */
export const YEAR_MOMENTS: { kind: YearMomentKind; one: string; many: string }[] = [
  { kind: "tornado", one: "Tornado", many: "Tornadoes" },
  { kind: "u_turn", one: "U-turn", many: "U-turns" },
  { kind: "short_fuse", one: "Short fuse", many: "Short fuses" },
  { kind: "bounce_back", one: "Bounce back", many: "Bounce backs" },
  { kind: "shortcoming", one: "Shortcoming", many: "Shortcomings" },
];

export interface YearMoment {
  kind: YearMomentKind;
  /** "Tornado" for one, "Tornadoes" for more. */
  label: string;
  count: number;
}

/**
 * Moments several players can have in one game. A game names one example of
 * each, so the year counts every player's, as the badges do.
 */
const SHARED_MOMENTS = ["u_turn", "shortcoming"] as const;
type SharedMoment = (typeof SHARED_MOMENTS)[number];
const isSharedMoment = (kind: string): kind is SharedMoment =>
  (SHARED_MOMENTS as readonly string[]).includes(kind);

/** Each moment that happened in the year, labelled for its count. */
function tallyMoments(count: (kind: YearMomentKind) => number): YearMoment[] {
  return YEAR_MOMENTS.flatMap(({ kind, one, many }) => {
    const times = count(kind);
    return times > 0 ? [{ kind, label: times === 1 ? one : many, count: times }] : [];
  });
}

/** What each moment means, for a page that lists them without a game. */
export const YEAR_MOMENT_BLURBS: Record<YearMomentKind, string> = {
  tornado: "Won from dead last while the leader fell to last",
  u_turn: "Went from last to first in a single round",
  short_fuse: `Won a full-length game in ${SHORT_FUSE_MAX_ROUNDS} rounds or fewer`,
  bounce_back: "Won the very next game after a loss",
  shortcoming: "Finished a game below zero",
};

export interface YearRound {
  delta: number;
  roundNumber: number;
  gameId: string;
  /** ISO timestamp of the game's finish. */
  at: string;
}

export interface YearRival {
  id: string;
  name: string;
  /** Finished games played together. */
  games: number;
  /** Games the player finished above this rival, and below. */
  won: number;
  lost: number;
}

export interface YearBadge {
  badge: Badge;
  /** Milestones: the highest tier reached in the year. */
  tier: string | null;
  /** Times earned in the year; for milestones, tiers reached. */
  times: number;
  /** Earned for the first time (a milestone's first tier) in the year. */
  firstTime: boolean;
}

export interface PlayerYear {
  year: number;
  /** The player's name in their latest game of the year. */
  name: string | null;
  games: number;
  wins: number;
  rounds: number;
  blitzes: number;
  /** Final totals added up. */
  points: number;
  bestRound: YearRound | null;
  /** The narrowest win; a margin of 0 was decided on the tiebreak. */
  closestWin: { margin: number; gameId: string; at: string } | null;
  longestWinStreak: number;
  /** Month index on the recap clock, 0 for January. */
  busiestMonth: { month: number; games: number } | null;
  /** The opponent played most, if at least twice. */
  rival: YearRival | null;
  moments: YearMoment[];
  /** Badges earned in the year, in catalogue order. */
  badges: YearBadge[];
}

const finalTotal = (game: BadgeGame, id: string) =>
  game.scoresByRound[id]?.at(-1) ?? 0;

/** Winner's lead over the next best final total. */
function winningMargin(game: BadgeGame): number | null {
  if (!game.winnerId) return null;
  const others = game.players.filter((p) => p.id !== game.winnerId);
  if (!others.length) return null;
  return (
    finalTotal(game, game.winnerId) -
    Math.max(...others.map((p) => finalTotal(game, p.id)))
  );
}

/** 1 when `a` finished above `b`, -1 below, 0 level with no winner between. */
function placedAbove(game: BadgeGame, a: string, b: string): number {
  if (game.winnerId === a) return 1;
  if (game.winnerId === b) return -1;
  return Math.sign(finalTotal(game, a) - finalTotal(game, b));
}

function byFinish(games: BadgeGame[]): BadgeGame[] {
  return [...games].sort(
    (a, b) =>
      a.finishedAt.localeCompare(b.finishedAt) ||
      a.gameId.localeCompare(b.gameId),
  );
}

function isBetterRound(candidate: YearRound, best: YearRound | null) {
  return !best || candidate.delta > best.delta;
}

/**
 * One player's year. `history` is every finished game the badge window
 * holds for them, so badges can tell a first-ever award from a repeat.
 */
export function summarizePlayerYear(
  history: BadgeGame[],
  playerId: string,
  year: number,
): PlayerYear {
  const games = byFinish(
    history.filter(
      (game) =>
        recapYearOf(game.finishedAt) === year &&
        game.players.some((p) => p.id === playerId),
    ),
  );

  let wins = 0;
  let rounds = 0;
  let blitzes = 0;
  let points = 0;
  let bestRound: YearRound | null = null;
  let closestWin: PlayerYear["closestWin"] = null;
  let streak = 0;
  let longestWinStreak = 0;
  const months = new Map<number, number>();
  const rivals = new Map<string, YearRival>();

  for (const game of games) {
    const deltas = game.deltasByRound[playerId] ?? [];
    rounds += deltas.length;
    blitzes += (game.blitzByRound[playerId] ?? []).filter((left) => left === 0)
      .length;
    points += finalTotal(game, playerId);
    deltas.forEach((delta, index) => {
      const round = {
        delta,
        roundNumber: index + 1,
        gameId: game.gameId,
        at: game.finishedAt,
      };
      if (isBetterRound(round, bestRound)) bestRound = round;
    });

    if (game.winnerId === playerId) {
      wins++;
      streak++;
      longestWinStreak = Math.max(longestWinStreak, streak);
      const margin = winningMargin(game);
      if (margin !== null && (!closestWin || margin < closestWin.margin)) {
        closestWin = { margin, gameId: game.gameId, at: game.finishedAt };
      }
    } else if (game.winnerId) {
      streak = 0;
    }

    const month = recapClock(game.finishedAt).getUTCMonth();
    months.set(month, (months.get(month) ?? 0) + 1);

    for (const other of game.players) {
      if (other.id === playerId) continue;
      const rival = rivals.get(other.id) ?? {
        id: other.id,
        name: other.name,
        games: 0,
        won: 0,
        lost: 0,
      };
      rival.name = other.name;
      rival.games++;
      const result = placedAbove(game, playerId, other.id);
      if (result > 0) rival.won++;
      if (result < 0) rival.lost++;
      rivals.set(other.id, rival);
    }
  }

  // Later months win ties: the holidays are what people remember.
  let busiestMonth: PlayerYear["busiestMonth"] = null;
  for (const [month, count] of [...months].sort((a, b) => a[0] - b[0])) {
    if (!busiestMonth || count >= busiestMonth.games) {
      busiestMonth = { month, games: count };
    }
  }

  const rival =
    [...rivals.values()]
      .filter((r) => r.games >= 2)
      .sort(
        (a, b) =>
          b.games - a.games ||
          b.won + b.lost - (a.won + a.lost) ||
          a.name.localeCompare(b.name),
      )[0] ?? null;

  const momentBadges = countMomentBadges(games, playerId);
  const { mine } = summarizeMomentHistory(games, playerId, 0);
  mine.bounce_back = bounceBacksInYear(history, playerId, year);
  for (const kind of SHARED_MOMENTS) mine[kind] = momentBadges.get(kind) ?? 0;
  const moments = tallyMoments((kind) => mine[kind]);

  return {
    year,
    name: games.at(-1)?.players.find((p) => p.id === playerId)?.name ?? null,
    games: games.length,
    wins,
    rounds,
    blitzes,
    points,
    bestRound,
    closestWin,
    longestWinStreak,
    busiestMonth,
    rival,
    moments,
    badges: badgesEarnedInYear(history, momentBadges, playerId, year),
  };
}

/**
 * Bounce backs whose win falls in the year. The loss before one can be last
 * December's, so this reads the whole history rather than the year's games.
 */
function bounceBacksInYear(
  history: BadgeGame[],
  playerId: string,
  year: number,
): number {
  const decided = byFinish(
    history.filter(
      (game) => game.winnerId && game.players.some((p) => p.id === playerId),
    ),
  );
  let count = 0;
  for (let i = 1; i < decided.length; i++) {
    if (
      decided[i].winnerId === playerId &&
      decided[i - 1].winnerId !== playerId &&
      recapYearOf(decided[i].finishedAt) === year
    ) {
      count++;
    }
  }
  return count;
}

/** How many of the year's games earned the player each moment badge. */
function countMomentBadges(
  games: BadgeGame[],
  playerId: string,
): Map<BadgeId, number> {
  const counts = new Map<BadgeId, number>();
  for (const game of games) {
    for (const id of gameMomentBadges(game, playerId)) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return counts;
}

function badgesEarnedInYear(
  history: BadgeGame[],
  timesThisYear: Map<BadgeId, number>,
  playerId: string,
  year: number,
): YearBadge[] {
  const inYear = (at: string | null) => !!at && recapYearOf(at) === year;

  return computeBadges(history, playerId).flatMap<YearBadge>((progress) => {
    const { badge } = progress;
    if (MILESTONES[badge.id]) {
      const reached = progress.tiers.filter((tier) => inYear(tier.at));
      if (!reached.length) return [];
      return [
        {
          badge,
          tier: tierName(progress.tiers.indexOf(reached.at(-1)!) + 1),
          times: reached.length,
          firstTime: inYear(progress.tiers[0]?.at ?? null),
        },
      ];
    }
    const times = timesThisYear.get(badge.id) ?? 0;
    if (!times) return [];
    return [{ badge, tier: null, times, firstTime: inYear(progress.firstAt) }];
  });
}

export interface CirclePlayerYear {
  id: string;
  name: string;
  games: number;
  wins: number;
  blitzes: number;
}

export interface CircleYear {
  year: number;
  games: number;
  rounds: number;
  blitzes: number;
  /** Most wins first, then most games, then name. */
  players: CirclePlayerYear[];
  bestRound: (YearRound & { name: string }) | null;
  closestFinish: {
    margin: number;
    winnerName: string;
    gameId: string;
    at: string;
  } | null;
  longestGame: { rounds: number; gameId: string; at: string } | null;
  /** The recap-clock date (YYYY-MM-DD) with the most finished games. */
  busiestDay: { date: string; games: number } | null;
  /** Named moments across the table; bounce backs are a player's own. */
  moments: YearMoment[];
}

/** A Circle's year from its finished Circle games in that year. */
export function summarizeCircleYear(
  history: BadgeGame[],
  year: number,
): CircleYear {
  const games = byFinish(
    history.filter((game) => recapYearOf(game.finishedAt) === year),
  );
  const players = new Map<string, CirclePlayerYear>();
  const days = new Map<string, number>();
  const momentCounts = new Map<NamedMomentKind, number>();
  let rounds = 0;
  let blitzes = 0;
  let bestRound: CircleYear["bestRound"] = null;
  let closestFinish: CircleYear["closestFinish"] = null;
  let longestGame: CircleYear["longestGame"] = null;

  for (const game of games) {
    const roundCount = Math.max(
      0,
      ...game.players.map((p) => game.deltasByRound[p.id]?.length ?? 0),
    );
    rounds += roundCount;
    if (!longestGame || roundCount > longestGame.rounds) {
      longestGame = {
        rounds: roundCount,
        gameId: game.gameId,
        at: game.finishedAt,
      };
    }

    for (const p of game.players) {
      const entry = players.get(p.id) ?? {
        id: p.id,
        name: p.name,
        games: 0,
        wins: 0,
        blitzes: 0,
      };
      entry.name = p.name;
      entry.games++;
      if (game.winnerId === p.id) entry.wins++;
      const blitzed = (game.blitzByRound[p.id] ?? []).filter(
        (left) => left === 0,
      ).length;
      entry.blitzes += blitzed;
      blitzes += blitzed;
      players.set(p.id, entry);

      (game.deltasByRound[p.id] ?? []).forEach((delta, index) => {
        const round = {
          delta,
          roundNumber: index + 1,
          gameId: game.gameId,
          at: game.finishedAt,
        };
        if (isBetterRound(round, bestRound)) {
          bestRound = { ...round, name: p.name };
        }
      });
    }

    const margin = winningMargin(game);
    if (margin !== null && (!closestFinish || margin < closestFinish.margin)) {
      closestFinish = {
        margin,
        winnerName:
          game.players.find((p) => p.id === game.winnerId)?.name ?? "Someone",
        gameId: game.gameId,
        at: game.finishedAt,
      };
    }

    const day = recapClock(game.finishedAt).toISOString().slice(0, 10);
    days.set(day, (days.get(day) ?? 0) + 1);

    if (game.winnerId) {
      for (const moment of findNamedMoments({
        players: game.players,
        winnerId: game.winnerId,
        scoresByRound: game.scoresByRound,
        winThreshold: game.winThreshold,
      })) {
        if (isSharedMoment(moment.kind)) continue;
        momentCounts.set(moment.kind, (momentCounts.get(moment.kind) ?? 0) + 1);
      }
      for (const player of game.players) {
        for (const id of gameMomentBadges(game, player.id)) {
          if (isSharedMoment(id)) momentCounts.set(id, (momentCounts.get(id) ?? 0) + 1);
        }
      }
    }
  }

  let busiestDay: CircleYear["busiestDay"] = null;
  for (const [date, count] of [...days].sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    if (count > 1 && (!busiestDay || count >= busiestDay.games)) {
      busiestDay = { date, games: count };
    }
  }

  return {
    year,
    games: games.length,
    rounds,
    blitzes,
    players: [...players.values()].sort(
      (a, b) =>
        b.wins - a.wins || b.games - a.games || a.name.localeCompare(b.name),
    ),
    bestRound,
    closestFinish,
    longestGame,
    busiestDay,
    moments: tallyMoments((kind) =>
      kind === "bounce_back" ? 0 : (momentCounts.get(kind) ?? 0),
    ),
  };
}
