import type { BadgeGame } from "@/lib/scoring/badges";
import {
  ordinal,
  percent,
  plural,
  round1,
  toPlayerGameLines,
  type PlayerGameLine,
} from "./playerGames";

/**
 * A player's form, placings, style and personal bests from their latest
 * finished games. Pure: the caller loads the games (see
 * server/queries/playerProfile.ts) and passes "now" for the 30-day window.
 */

export const RECENT_FORM_GAMES = 10;
export const MONTH_DAYS = 30;
/** Rounds 1 to 3 are the opening; later rounds are the finish. */
export const OPENING_ROUNDS = 3;
/** Fewer games than this and form is too noisy to call. */
export const MIN_FORM_GAMES = 5;

export interface StatWindow {
  games: number;
  /** Games with a recorded winner. */
  decided: number;
  wins: number;
  /** wins / decided, 0 without decided games. */
  winRate: number;
  /** Expected win rate if every seat were equal: average of 1 / seats. */
  fairShare: number;
  /** Wins minus the wins a player of average strength would expect. */
  winsAboveFair: number;
  avgPlace: number;
  pointsPerRound: number;
  /** Share of rounds with a Blitz pile where the pile hit 0. */
  blitzRate: number;
}

export type FormVerdict = "hot" | "cold" | "steady" | "too_early";

export interface Placement {
  /** Games finished in each place: index 0 is first. */
  counts: number[];
  lastPlaceRate: number;
  /** Win record by table size, smallest table first. */
  byTableSize: { seats: number; games: number; wins: number; fairShare: number }[];
}

export interface RoundRecord {
  value: number;
  gameId: string;
  roundNumber: number;
  at: string;
}

export interface Style {
  rounds: number;
  openingAverage: number | null;
  finishAverage: number | null;
  /** fast_starter or closer when opening and finish averages differ by 3 or more. */
  shape: "fast_starter" | "closer" | "even" | null;
  /** Standard deviation of round scores. */
  consistency: number;
  negativeRoundRate: number;
  bestRound: RoundRecord | null;
  worstRound: RoundRecord | null;
  avgRoundsPerGame: number;
}

export interface GameRecord {
  value: number;
  gameId: string;
  at: string;
}

export interface Bests {
  highestTotal: GameRecord | null;
  biggestWin: GameRecord | null;
  biggestComeback: GameRecord | null;
  fastestWin: GameRecord | null;
  longestWinStreak: number;
  currentStreak: { kind: "win" | "loss"; length: number } | null;
}

export interface PlayerProfile {
  sampledGames: number;
  overall: StatWindow;
  recent: StatWindow;
  month: StatWindow;
  form: FormVerdict;
  placement: Placement;
  style: Style;
  bests: Bests;
  /** Short sentences to read aloud, most interesting first. */
  summary: string[];
}

function statWindow(lines: PlayerGameLine[]): StatWindow {
  const decidedLines = lines.filter((l) => l.won !== null);
  const wins = decidedLines.filter((l) => l.won).length;
  const fairSum = decidedLines.reduce((sum, l) => sum + 1 / l.seats, 0);
  const deltas = lines.flatMap((l) => l.deltas);
  const piles = lines.flatMap((l) => l.blitzPiles).filter((p) => p !== null);
  return {
    games: lines.length,
    decided: decidedLines.length,
    wins,
    winRate: decidedLines.length ? wins / decidedLines.length : 0,
    fairShare: decidedLines.length ? fairSum / decidedLines.length : 0,
    winsAboveFair: round1(wins - fairSum),
    avgPlace: lines.length
      ? round1(lines.reduce((sum, l) => sum + l.place, 0) / lines.length)
      : 0,
    pointsPerRound: deltas.length
      ? round1(deltas.reduce((a, b) => a + b, 0) / deltas.length)
      : 0,
    blitzRate: piles.length ? piles.filter((p) => p === 0).length / piles.length : 0,
  };
}

/** Win rate relative to the fair share, so tables of any size compare. */
const strength = (w: StatWindow) => (w.fairShare ? w.winRate / w.fairShare : 0);

function formVerdict(recent: StatWindow, overall: StatWindow): FormVerdict {
  if (recent.games < MIN_FORM_GAMES || overall.games < 2 * MIN_FORM_GAMES) {
    return "too_early";
  }
  const pointsGap = recent.pointsPerRound - overall.pointsPerRound;
  const strengthGap = strength(recent) - strength(overall);
  if (pointsGap >= 1.5 || strengthGap >= 0.4) return "hot";
  if (pointsGap <= -1.5 || strengthGap <= -0.4) return "cold";
  return "steady";
}

function placement(lines: PlayerGameLine[]): Placement {
  const counts: number[] = [];
  let last = 0;
  const bySeats = new Map<number, { games: number; wins: number }>();
  for (const line of lines) {
    counts[line.place - 1] = (counts[line.place - 1] ?? 0) + 1;
    if (line.seats > 1 && line.place === line.seats) last++;
    if (line.won === null) continue;
    const entry = bySeats.get(line.seats) ?? { games: 0, wins: 0 };
    entry.games++;
    if (line.won) entry.wins++;
    bySeats.set(line.seats, entry);
  }
  return {
    counts: Array.from(counts, (c) => c ?? 0),
    lastPlaceRate: lines.length ? last / lines.length : 0,
    byTableSize: [...bySeats.entries()]
      .sort(([a], [b]) => a - b)
      .map(([seats, e]) => ({ seats, ...e, fairShare: 1 / seats })),
  };
}

const mean = (values: number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

function style(lines: PlayerGameLine[]): Style {
  const all: number[] = [];
  const opening: number[] = [];
  const finish: number[] = [];
  let bestRound: RoundRecord | null = null;
  let worstRound: RoundRecord | null = null;
  // Oldest first, so the first game to set a record keeps it.
  for (const line of [...lines].reverse()) {
    line.deltas.forEach((value, i) => {
      all.push(value);
      (i < OPENING_ROUNDS ? opening : finish).push(value);
      const record = { value, gameId: line.gameId, roundNumber: i + 1, at: line.finishedAt };
      if (!bestRound || value > bestRound.value) bestRound = record;
      if (!worstRound || value < worstRound.value) worstRound = record;
    });
  }
  const avg = mean(all) ?? 0;
  const openingAverage = mean(opening);
  const finishAverage = mean(finish);
  let shape: Style["shape"] = null;
  if (openingAverage !== null && finishAverage !== null) {
    const gap = openingAverage - finishAverage;
    shape = gap >= 3 ? "fast_starter" : gap <= -3 ? "closer" : "even";
  }
  return {
    rounds: all.length,
    openingAverage: openingAverage === null ? null : round1(openingAverage),
    finishAverage: finishAverage === null ? null : round1(finishAverage),
    shape,
    consistency: all.length
      ? round1(Math.sqrt(all.reduce((s, v) => s + (v - avg) ** 2, 0) / all.length))
      : 0,
    negativeRoundRate: all.length ? all.filter((v) => v < 0).length / all.length : 0,
    bestRound,
    worstRound,
    avgRoundsPerGame: lines.length ? round1(all.length / lines.length) : 0,
  };
}

function bests(lines: PlayerGameLine[]): Bests {
  const oldestFirst = [...lines].reverse();
  const best = (
    pick: (l: PlayerGameLine) => number | null,
    better: (a: number, b: number) => boolean,
  ): GameRecord | null => {
    let record: GameRecord | null = null;
    for (const line of oldestFirst) {
      const value = pick(line);
      if (value === null) continue;
      if (!record || better(value, record.value)) {
        record = { value, gameId: line.gameId, at: line.finishedAt };
      }
    }
    return record;
  };

  const decided = lines.filter((l) => l.won !== null);
  let longestWinStreak = 0;
  let run = 0;
  for (const line of [...decided].reverse()) {
    run = line.won ? run + 1 : 0;
    longestWinStreak = Math.max(longestWinStreak, run);
  }
  let currentStreak: Bests["currentStreak"] = null;
  if (decided[0]) {
    const won = decided[0].won;
    const end = decided.findIndex((l) => l.won !== won);
    currentStreak = {
      kind: won ? "win" : "loss",
      length: end === -1 ? decided.length : end,
    };
  }

  return {
    highestTotal: best((l) => l.total, (a, b) => a > b),
    biggestWin: best((l) => (l.won ? l.margin : null), (a, b) => a > b),
    biggestComeback: best(
      (l) => (l.won && l.maxDeficit > 0 ? l.maxDeficit : null),
      (a, b) => a > b,
    ),
    fastestWin: best((l) => (l.won ? l.deltas.length : null), (a, b) => a < b),
    longestWinStreak,
    currentStreak,
  };
}

function summarize(p: Omit<PlayerProfile, "summary">): string[] {
  if (!p.sampledGames) return ["You haven't finished a game yet."];
  const lines: string[] = [];
  const { overall, recent, month, style: s, bests: b } = p;

  if (p.form === "hot") {
    lines.push(
      `You're on form: ${recent.pointsPerRound} points a round over your last ${plural(recent.games, "game")}, against ${overall.pointsPerRound} usually.`,
    );
  } else if (p.form === "cold") {
    lines.push(
      `It's been a quiet stretch: ${recent.pointsPerRound} points a round over your last ${plural(recent.games, "game")}, against ${overall.pointsPerRound} usually.`,
    );
  }

  if (overall.decided) {
    const fair = overall.winsAboveFair;
    const verdict =
      fair >= 1
        ? `${plural(Math.round(fair), "win")} more than an even share`
        : fair <= -1
          ? `${plural(Math.round(-fair), "win")} short of an even share`
          : "right about an even share";
    lines.push(
      `You've won ${overall.wins} of ${overall.decided} games, ${percent(overall.winRate)}. For the table sizes you play, that's ${verdict}.`,
    );
  }

  if (b.currentStreak && b.currentStreak.length >= 2) {
    lines.push(
      b.currentStreak.kind === "win"
        ? `You've won your last ${b.currentStreak.length} games.`
        : `You've lost your last ${b.currentStreak.length}; a win is overdue.`,
    );
  }

  if (month.games && month.games !== overall.games) {
    lines.push(
      `In the last ${MONTH_DAYS} days: ${plural(month.games, "game")}, ${plural(month.wins, "win")}.`,
    );
  }

  if (s.shape === "fast_starter") {
    lines.push(
      `You start fast: ${s.openingAverage} a round in the first ${OPENING_ROUNDS} rounds, ${s.finishAverage} after that.`,
    );
  } else if (s.shape === "closer") {
    lines.push(
      `You're a closer: ${s.finishAverage} a round after the first ${OPENING_ROUNDS}, against ${s.openingAverage} early on.`,
    );
  }

  if (overall.blitzRate) {
    lines.push(`You blitz in ${percent(overall.blitzRate)} of rounds.`);
  }
  if (b.highestTotal) {
    lines.push(`Your best finish was ${b.highestTotal.value} points.`);
  }
  if (b.biggestComeback && b.biggestComeback.value >= 10) {
    lines.push(
      `Your biggest comeback: you were ${b.biggestComeback.value} behind and still won.`,
    );
  }
  if (p.placement.counts.length > 1 && overall.games >= MIN_FORM_GAMES) {
    lines.push(`On average you finish ${ordinal(Math.round(overall.avgPlace))}.`);
  }
  return lines;
}

export function computePlayerProfile(
  games: BadgeGame[],
  playerId: string,
  now: Date,
): PlayerProfile {
  const lines = toPlayerGameLines(games, playerId);
  const monthStart = new Date(now.getTime() - MONTH_DAYS * 86_400_000).toISOString();
  const overall = statWindow(lines);
  const recent = statWindow(lines.slice(0, RECENT_FORM_GAMES));
  const profile = {
    sampledGames: lines.length,
    overall,
    recent,
    month: statWindow(lines.filter((l) => l.finishedAt >= monthStart)),
    form: formVerdict(recent, overall),
    placement: placement(lines),
    style: style(lines),
    bests: bests(lines),
  };
  return { ...profile, summary: summarize(profile) };
}
