import { GAME_RULES } from "@/lib/validation/gameRules";
import { hasForecastEvidence, MIN_HISTORICAL_ROUNDS } from "./forecastInput";

const SIMULATION_COUNT = 10_000;
const MAX_FUTURE_ROUNDS = 50;
const UNRESOLVED_OUTCOME_ID = "__unresolved";

// What we expect of a player before tonight counts as up to this many rounds
// against tonight's. One round says little: scores vary far more by round than
// by player.
const HISTORY_BLEND_ROUND_CAP = 8;
// How far one player's round scores typically spread, for a table where nobody
// has history. A few similar rounds don't mean someone always scores that.
const TYPICAL_ROUND_STD = 9;
const SWING_ROUND_SCORE = 20;
export const MIN_SIMULATED_ROUND_SCORE = -20;
export const MAX_SIMULATED_ROUND_SCORE = 40;
export const MIN_SIMULATED_CARDS_PLAYED = 0;
export const MAX_SIMULATED_CARDS_PLAYED = GAME_RULES.MAX_CARDS_PLAYED;
export const MIN_SIMULATED_BLITZ_PILE_REMAINING = 1;
export const MAX_SIMULATED_BLITZ_PILE_REMAINING = GAME_RULES.MAX_BLITZ_PILE;

// Seeded PRNG (xoshiro128**) for deterministic Monte Carlo results.
// Ensures identical inputs always produce identical probabilities,
// which prevents the UI from flickering between renders.
function makeRng(seed: number) {
  let s0 = seed >>> 0 || 1;
  let s1 = (seed * 2654435761) >>> 0 || 1;
  let s2 = (seed * 2246822519) >>> 0 || 1;
  let s3 = (seed * 3266489917) >>> 0 || 1;
  return () => {
    const t = (s1 << 9) >>> 0;
    let r = (s1 * 5) >>> 0;
    r = (((r << 7) | (r >>> 25)) * 9) >>> 0;
    s2 ^= s0;
    s3 ^= s1;
    s1 ^= s2;
    s0 ^= s3;
    s2 ^= t;
    s3 = ((s3 << 11) | (s3 >>> 21)) >>> 0;
    return (r >>> 0) / 4294967296;
  };
}

// Box-Muller transform: convert two uniform randoms into a normal sample
function normalSample(mean: number, std: number, rng: () => number): number {
  let u1 = rng();
  while (u1 === 0) u1 = rng();
  const u2 = rng();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return mean + std * z;
}

export function clampRoundScore(score: number): number {
  return Math.max(
    MIN_SIMULATED_ROUND_SCORE,
    Math.min(MAX_SIMULATED_ROUND_SCORE, Math.round(score))
  );
}

function clampCardsPlayed(cardsPlayed: number): number {
  return Math.max(
    MIN_SIMULATED_CARDS_PLAYED,
    Math.min(MAX_SIMULATED_CARDS_PLAYED, Math.round(cardsPlayed))
  );
}

function clampActiveBlitzPile(blitzPileRemaining: number): number {
  return Math.max(
    MIN_SIMULATED_BLITZ_PILE_REMAINING,
    Math.min(MAX_SIMULATED_BLITZ_PILE_REMAINING, Math.round(blitzPileRemaining))
  );
}

function mean(values: number[]): number {
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function stddev(values: number[], avg: number): number {
  if (values.length < 2) return 0;
  const variance =
    values.reduce((sum, v) => sum + (v - avg) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
}

type ForecastPlayer = { id: string; score: number; roundsPlayed: number };

interface PlayerStats {
  id: string;
  currentScore: number;
  mean: number;
  std: number;
  historicalSampleCount: number;
  mechanics?: PlayerMechanicsStats;
}

interface PlayerMechanicsStats {
  blitzRate: number;
  meanCardsPlayed: number;
  stdCardsPlayed: number;
  meanActiveBlitzPileRemaining: number;
  stdActiveBlitzPileRemaining: number;
}

interface RoundOutcome {
  delta: number;
  blitzed: boolean;
  cardsPlayed?: number;
  blitzPileRemaining?: number;
}

export interface ForecastRoundSample {
  totalCardsPlayed: number;
  blitzPileRemaining: number;
}

export interface PredictionProfile {
  playerId: string;
  roundsPlayed: number;
  meanDelta: number;
  stdDelta: number;
  /**
   * Rounds with a card breakdown behind blitzRate and the means. Absent means
   * all of roundsPlayed; typed "Do math" totals have no breakdown.
   */
  breakdownRounds?: number;
  blitzRate: number;
  meanCardsPlayed: number;
  meanBlitzPileRemaining: number;
  recentDeltas: number[];
}

export type PredictionProfilesByPlayer = Record<string, PredictionProfile>;

export interface ForecastRange {
  p25: number;
  median: number;
  p75: number;
}

export type ForecastConfidence = "low" | "medium" | "high";

export interface PlayerForecast {
  id: string;
  winProbability: number;
  nextRoundWinProbability: number;
  nextRoundBlitzWinProbability: number;
  nextRoundSwingProbability: number;
  winningRound: ForecastRange | null;
}

export interface RaceForecast {
  players: Record<string, PlayerForecast>;
  gameEndRound: ForecastRange | null;
  unresolvedProbability: number;
  confidence: ForecastConfidence;
  simulationCount: number;
  usesHistoricalData: boolean;
  historicalSampleCount: number;
  usesMechanicsModel: boolean;
}

interface RaceForecastOptions {
  predictionProfiles?: PredictionProfilesByPlayer;
  roundSamplesByPlayer?: Record<string, ForecastRoundSample[]>;
}

function percentile(sortedValues: number[], percentileValue: number): number {
  if (sortedValues.length === 0) return Infinity;
  const index = Math.min(
    sortedValues.length - 1,
    Math.max(0, Math.floor((sortedValues.length - 1) * percentileValue))
  );
  return sortedValues[index];
}

function buildRange(values: number[]): ForecastRange | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return {
    p25: percentile(sorted, 0.25),
    median: percentile(sorted, 0.5),
    p75: percentile(sorted, 0.75),
  };
}

function toPercent(count: number, total: number): number {
  return Math.round((count / total) * 100);
}

function outcomeSortKey(id: string): string {
  return id === UNRESOLVED_OUTCOME_ID ? "\uffff" : id;
}

export function allocateOutcomePercents(
  counts: [string, number][],
  total: number
): Record<string, number> {
  if (total <= 0) {
    return Object.fromEntries(counts.map(([id]) => [id, 0]));
  }

  const exact = counts.map(([id, count]) => ({
    id,
    value: (count / total) * 100,
  }));
  const result = Object.fromEntries(
    exact.map(({ id, value }) => [id, Math.floor(value)])
  );
  let remainder =
    100 - Object.values(result).reduce((sum, value) => sum + value, 0);

  for (const { id } of exact
    .map((entry) => ({
      ...entry,
      fraction: entry.value - Math.floor(entry.value),
    }))
    .sort(
      (a, b) =>
        b.fraction - a.fraction ||
        outcomeSortKey(a.id).localeCompare(outcomeSortKey(b.id))
    )) {
    if (remainder <= 0) break;
    result[id]++;
    remainder--;
  }

  return result;
}

function calcConfidence(
  roundsPlayed: number,
  unresolvedProbability: number,
  minimumHistoricalDepth: number
): ForecastConfidence {
  if (roundsPlayed < 5 || unresolvedProbability >= 25) return "low";
  if (minimumHistoricalDepth >= 12 && unresolvedProbability < 10) return "high";
  if (roundsPlayed < 8 || unresolvedProbability >= 10) return "medium";
  return "high";
}

function hasUsableHistory(
  profile: PredictionProfile | undefined
): profile is PredictionProfile {
  return Boolean(profile && profile.roundsPlayed >= MIN_HISTORICAL_ROUNDS);
}

function calcCurrentWeight(
  currentRounds: number,
  historicalSampleCount: number
): number {
  const cappedHistoryRounds = Math.min(
    historicalSampleCount,
    HISTORY_BLEND_ROUND_CAP
  );
  return currentRounds / (currentRounds + cappedHistoryRounds);
}

function blendStd(
  currentMean: number,
  currentStd: number,
  historicalMean: number,
  historicalStd: number,
  currentWeight: number
): number {
  const blendedMean =
    currentMean * currentWeight + historicalMean * (1 - currentWeight);
  const variance =
    currentWeight * (currentStd ** 2 + (currentMean - blendedMean) ** 2) +
    (1 - currentWeight) *
      (historicalStd ** 2 + (historicalMean - blendedMean) ** 2);
  return Math.sqrt(variance);
}

function calcActiveBlitzPileMean(
  meanBlitzPileRemaining: number,
  blitzRate: number
): number {
  if (blitzRate >= 0.95) return MIN_SIMULATED_BLITZ_PILE_REMAINING;
  return clampActiveBlitzPile(meanBlitzPileRemaining / (1 - blitzRate));
}

function buildCurrentMechanics(
  samples: ForecastRoundSample[],
  expected: PlayerMechanicsStats
): PlayerMechanicsStats {
  const cardsPlayed = samples.map((sample) => sample.totalCardsPlayed);
  const activeBlitzPiles = samples
    .map((sample) => sample.blitzPileRemaining)
    .filter((pile) => pile > 0);
  const meanCardsPlayed = mean(cardsPlayed);
  // Someone who blitzed every round has shown nothing about their other rounds.
  const meanActiveBlitzPileRemaining =
    activeBlitzPiles.length > 0
      ? mean(activeBlitzPiles)
      : expected.meanActiveBlitzPileRemaining;

  return {
    blitzRate:
      samples.filter((sample) => sample.blitzPileRemaining === 0).length /
      samples.length,
    meanCardsPlayed,
    stdCardsPlayed: stddev(cardsPlayed, meanCardsPlayed),
    meanActiveBlitzPileRemaining,
    stdActiveBlitzPileRemaining:
      activeBlitzPiles.length > 0
        ? stddev(activeBlitzPiles, meanActiveBlitzPileRemaining)
        : expected.stdActiveBlitzPileRemaining,
  };
}

function buildHistoricalMechanics(
  profile: PredictionProfile
): PlayerMechanicsStats | undefined {
  const cardRounds = profile.breakdownRounds ?? profile.roundsPlayed;
  // A few card rounds among mostly typed totals don't describe the player.
  if (
    cardRounds < MIN_HISTORICAL_ROUNDS ||
    cardRounds < profile.roundsPlayed / 2
  )
    return undefined;

  return {
    blitzRate: profile.blitzRate,
    meanCardsPlayed: profile.meanCardsPlayed,
    stdCardsPlayed: Math.max(4, profile.stdDelta * 0.7),
    meanActiveBlitzPileRemaining: calcActiveBlitzPileMean(
      profile.meanBlitzPileRemaining,
      profile.blitzRate
    ),
    stdActiveBlitzPileRemaining: Math.max(1.5, profile.stdDelta * 0.2),
  };
}

function blendMechanics(
  current: PlayerMechanicsStats,
  historical: PlayerMechanicsStats,
  currentWeight: number
): PlayerMechanicsStats {
  return {
    blitzRate:
      current.blitzRate * currentWeight +
      historical.blitzRate * (1 - currentWeight),
    meanCardsPlayed:
      current.meanCardsPlayed * currentWeight +
      historical.meanCardsPlayed * (1 - currentWeight),
    stdCardsPlayed: blendStd(
      current.meanCardsPlayed,
      current.stdCardsPlayed,
      historical.meanCardsPlayed,
      historical.stdCardsPlayed,
      currentWeight
    ),
    meanActiveBlitzPileRemaining:
      current.meanActiveBlitzPileRemaining * currentWeight +
      historical.meanActiveBlitzPileRemaining * (1 - currentWeight),
    stdActiveBlitzPileRemaining: blendStd(
      current.meanActiveBlitzPileRemaining,
      current.stdActiveBlitzPileRemaining,
      historical.meanActiveBlitzPileRemaining,
      historical.stdActiveBlitzPileRemaining,
      currentWeight
    ),
  };
}

function buildMechanics(
  samples: ForecastRoundSample[],
  roundsPlayed: number,
  profile: PredictionProfile,
  currentWeight: number
): PlayerMechanicsStats | undefined {
  // Typed totals have no cards. Describing the player by the remaining rounds
  // would ignore the typed ones, so a mixed game uses round scores instead.
  if (samples.length < roundsPlayed) return undefined;
  const historical = buildHistoricalMechanics(profile);
  if (!historical || samples.length === 0) return historical;
  return blendMechanics(
    buildCurrentMechanics(samples, historical),
    historical,
    currentWeight
  );
}

/** How the players with history play on average, to stand in for a newcomer. */
function buildTableProfile(
  profiles: PredictionProfile[]
): PredictionProfile | undefined {
  if (profiles.length === 0) return undefined;
  const withCards = profiles.filter(
    (profile) => buildHistoricalMechanics(profile) !== undefined
  );
  const average = (
    from: PredictionProfile[],
    value: (profile: PredictionProfile) => number
  ) => (from.length > 0 ? mean(from.map(value)) : 0);
  const means = profiles.map((profile) => profile.meanDelta);
  const meanDelta = mean(means);

  return {
    playerId: "",
    roundsPlayed: MIN_HISTORICAL_ROUNDS,
    meanDelta,
    // Not knowing which of them the newcomer resembles widens the range.
    stdDelta: Math.sqrt(
      average(profiles, (profile) => profile.stdDelta ** 2) +
        stddev(means, meanDelta) ** 2
    ),
    breakdownRounds: withCards.length > 0 ? MIN_HISTORICAL_ROUNDS : 0,
    blitzRate: average(withCards, (profile) => profile.blitzRate),
    meanCardsPlayed: average(withCards, (profile) => profile.meanCardsPlayed),
    meanBlitzPileRemaining: average(
      withCards,
      (profile) => profile.meanBlitzPileRemaining
    ),
    recentDeltas: [],
  };
}

/** How the table is playing tonight, for a game where nobody has history. */
function buildTonightProfile(
  players: ForecastPlayer[],
  deltasByPlayer: Record<string, number[]> | undefined,
  roundSamplesByPlayer: Record<string, ForecastRoundSample[]> | undefined
): PredictionProfile {
  const samples = players.flatMap((p) => roundSamplesByPlayer?.[p.id] ?? []);
  const sampleMean = (value: (sample: ForecastRoundSample) => number) =>
    samples.length > 0 ? mean(samples.map(value)) : 0;

  return {
    playerId: "",
    roundsPlayed: MIN_HISTORICAL_ROUNDS,
    meanDelta: mean(players.map((p) => calcPace(p, deltasByPlayer?.[p.id]))),
    stdDelta: TYPICAL_ROUND_STD,
    breakdownRounds: samples.length > 0 ? MIN_HISTORICAL_ROUNDS : 0,
    blitzRate: sampleMean((sample) => (sample.blitzPileRemaining === 0 ? 1 : 0)),
    meanCardsPlayed: sampleMean((sample) => sample.totalCardsPlayed),
    meanBlitzPileRemaining: sampleMean((sample) => sample.blitzPileRemaining),
    recentDeltas: [],
  };
}

/** Points per round so far in this game. */
function calcPace(player: ForecastPlayer, deltas: number[] = []): number {
  if (deltas.length > 0) return mean(deltas);
  return player.roundsPlayed > 0 ? player.score / player.roundsPlayed : 0;
}

function buildPlayerStats(
  player: ForecastPlayer,
  deltas: number[] = [],
  profile: PredictionProfile | undefined,
  tableProfile: PredictionProfile,
  roundSamples: ForecastRoundSample[] = []
): PlayerStats {
  const currentRounds = deltas.length || player.roundsPlayed;
  const currentMean = calcPace(player, deltas);
  const currentStd =
    deltas.length >= 2
      ? stddev(deltas, currentMean)
      : Math.abs(currentMean) * 0.5;
  const ownProfile = hasUsableHistory(profile) ? profile : undefined;
  const expected = ownProfile ?? tableProfile;
  const currentWeight = calcCurrentWeight(
    currentRounds,
    ownProfile ? ownProfile.roundsPlayed : HISTORY_BLEND_ROUND_CAP
  );

  return {
    id: player.id,
    currentScore: player.score,
    mean: currentMean * currentWeight + expected.meanDelta * (1 - currentWeight),
    std: blendStd(
      currentMean,
      currentStd,
      expected.meanDelta,
      expected.stdDelta,
      currentWeight
    ),
    historicalSampleCount: ownProfile?.roundsPlayed ?? 0,
    mechanics: buildMechanics(
      roundSamples,
      currentRounds,
      expected,
      currentWeight
    ),
  };
}

function buildSeed(
  players: { id: string; score: number; roundsPlayed: number }[],
  winThreshold: number,
  deltasByPlayer?: Record<string, number[]>,
  predictionProfiles?: PredictionProfilesByPlayer,
  roundSamplesByPlayer?: Record<string, ForecastRoundSample[]>
): number {
  const seedText = players
    .map((p) => {
      const deltas = deltasByPlayer?.[p.id] ?? [];
      const roundSamples = roundSamplesByPlayer?.[p.id] ?? [];
      const profile = predictionProfiles?.[p.id];
      const profileText = profile
        ? `${profile.roundsPlayed}:${profile.meanDelta.toFixed(
            3
          )}:${profile.stdDelta.toFixed(3)}:${profile.recentDeltas
            .slice(0, 10)
            .join(",")}`
        : "";
      const roundSampleText = roundSamples
        .map((sample) => `${sample.totalCardsPlayed}/${sample.blitzPileRemaining}`)
        .join(",");
      return `${p.id}:${p.score}:${p.roundsPlayed}:${deltas.join(
        ","
      )}:${roundSampleText}:${profileText}`;
    })
    .sort()
    .join("|");

  let seed = winThreshold >>> 0;
  for (let i = 0; i < seedText.length; i++) {
    seed = Math.imul(seed ^ seedText.charCodeAt(i), 16777619) >>> 0;
  }
  return seed || 1;
}

function sampleRoundOutcome(
  stats: PlayerStats,
  rng: () => number
): RoundOutcome {
  if (!stats.mechanics) {
    return {
      delta: clampRoundScore(normalSample(stats.mean, stats.std, rng)),
      blitzed: false,
    };
  }

  const blitzed = rng() < stats.mechanics.blitzRate;
  const cardsPlayed = clampCardsPlayed(
    normalSample(
      stats.mechanics.meanCardsPlayed,
      stats.mechanics.stdCardsPlayed,
      rng
    )
  );
  const validCardsPlayed = blitzed
    ? Math.max(cardsPlayed, GAME_RULES.MIN_CARDS_FOR_BLITZ)
    : cardsPlayed;
  const blitzPileRemaining = blitzed
    ? 0
    : clampActiveBlitzPile(
        normalSample(
          stats.mechanics.meanActiveBlitzPileRemaining,
          stats.mechanics.stdActiveBlitzPileRemaining,
          rng
        )
      );

  return {
    delta: clampRoundScore(validCardsPlayed - 2 * blitzPileRemaining),
    blitzed,
    cardsPlayed: validCardsPlayed,
    blitzPileRemaining,
  };
}

function forceOneBlitzer(
  stats: PlayerStats[],
  outcomes: RoundOutcome[],
  rng: () => number
): RoundOutcome[] {
  const candidateIndexes = stats
    .map((stat, index) => (stat.mechanics ? index : -1))
    .filter((index) => index >= 0);
  if (candidateIndexes.length === 0) return outcomes;

  const weights = candidateIndexes.map((index) =>
    Math.max(stats[index].mechanics?.blitzRate ?? 0, 0.01)
  );
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  let pick = rng() * totalWeight;
  let forcedIndex = candidateIndexes[candidateIndexes.length - 1];

  for (let i = 0; i < candidateIndexes.length; i++) {
    pick -= weights[i];
    if (pick <= 0) {
      forcedIndex = candidateIndexes[i];
      break;
    }
  }

  const cardsPlayed = Math.max(
    outcomes[forcedIndex].cardsPlayed ?? GAME_RULES.MIN_CARDS_FOR_BLITZ,
    GAME_RULES.MIN_CARDS_FOR_BLITZ
  );

  return outcomes.map((outcome, index) =>
    index === forcedIndex
      ? {
          ...outcome,
          delta: clampRoundScore(cardsPlayed),
          blitzed: true,
          cardsPlayed,
          blitzPileRemaining: 0,
        }
      : outcome
  );
}

function sampleRoundOutcomes(
  stats: PlayerStats[],
  rng: () => number
): RoundOutcome[] {
  const hasMechanicsModel = stats.some((stat) => stat.mechanics);
  const maxAttempts = hasMechanicsModel ? 25 : 1;
  let outcomes: RoundOutcome[] = [];

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    outcomes = stats.map((stat) => sampleRoundOutcome(stat, rng));
    if (!hasMechanicsModel || outcomes.some((outcome) => outcome.blitzed)) {
      return outcomes;
    }
  }

  return forceOneBlitzer(stats, outcomes, rng);
}

/**
 * Monte Carlo race forecast.
 *
 * For each simulation we sample future round scores from a normal distribution
 * fitted to each player's current-game per-round deltas, then check who crosses
 * the win threshold first. All returned forecast facts come from the same
 * simulation pass so the percentages and round ranges stay coherent.
 *
 * When per-round deltas are available the model captures both scoring pace *and*
 * variance, which the old pace-ratio approach ignored entirely.
 *
 * Falls back to aggregate score + roundsPlayed when deltas are unavailable.
 */
export function calcRaceForecast(
  players: { id: string; score: number; roundsPlayed: number }[],
  winThreshold: number,
  deltasByPlayer?: Record<string, number[]>,
  options: RaceForecastOptions = {}
): RaceForecast | null {
  if (!hasForecastEvidence({ players, winThreshold, deltasByPlayer, options })) return null;
  const roundsPlayed = players[0].roundsPlayed;

  const orderedPlayers = [...players].sort((a, b) => a.id.localeCompare(b.id));

  const tableProfile =
    buildTableProfile(
      orderedPlayers
        .map((p) => options.predictionProfiles?.[p.id])
        .filter(hasUsableHistory)
    ) ??
    buildTonightProfile(
      orderedPlayers,
      deltasByPlayer,
      options.roundSamplesByPlayer
    );
  const playerStats = orderedPlayers.map((p) =>
    buildPlayerStats(
      p,
      deltasByPlayer?.[p.id],
      options.predictionProfiles?.[p.id],
      tableProfile,
      options.roundSamplesByPlayer?.[p.id]
    )
  );
  // Someone blitzes every simulated round, so the card model needs everyone's
  // cards; otherwise only the players who have them would ever blitz.
  const everyoneHasCards = playerStats.every((stat) => stat.mechanics);
  const stats: PlayerStats[] = everyoneHasCards
    ? playerStats
    : playerStats.map((stat) => ({ ...stat, mechanics: undefined }));
  const historicalSampleCount = stats.reduce(
    (sum, stat) => sum + stat.historicalSampleCount,
    0
  );
  const usesHistoricalData = historicalSampleCount > 0;
  const historicalDepths = stats
    .map((stat) => stat.historicalSampleCount)
    .filter((count) => count > 0);
  const minimumHistoricalDepth =
    historicalDepths.length === stats.length ? Math.min(...historicalDepths) : 0;
  const usesMechanicsModel = stats.some((stat) => stat.mechanics);

  const rng = makeRng(
    buildSeed(
      players,
      winThreshold,
      deltasByPlayer,
      options.predictionProfiles,
      options.roundSamplesByPlayer
    )
  );

  const wins: Record<string, number> = {};
  const nextRoundWins: Record<string, number> = {};
  const nextRoundBlitzWins: Record<string, number> = {};
  const nextRoundSwings: Record<string, number> = {};
  const winningRounds: Record<string, number[]> = {};
  for (const p of players) wins[p.id] = 0;
  for (const p of players) nextRoundWins[p.id] = 0;
  for (const p of players) nextRoundBlitzWins[p.id] = 0;
  for (const p of players) nextRoundSwings[p.id] = 0;
  for (const p of players) winningRounds[p.id] = [];
  const gameEndRounds: number[] = [];
  let unresolvedCount = 0;

  for (let sim = 0; sim < SIMULATION_COUNT; sim++) {
    const scores = stats.map((s) => s.currentScore);
    let winnerIndexes: number[] = [];
    let winningRound: number | null = null;
    let winningOutcomes: RoundOutcome[] | null = null;

    for (let r = 0; r < MAX_FUTURE_ROUNDS; r++) {
      const outcomes = sampleRoundOutcomes(stats, rng);
      for (let i = 0; i < stats.length; i++) {
        scores[i] += outcomes[i].delta;
        if (r === 0 && outcomes[i].delta >= SWING_ROUND_SCORE) {
          nextRoundSwings[stats[i].id]++;
        }
      }
      // Check if any player crossed the threshold this round
      let bestScore = -Infinity;
      const crossingIndexes: number[] = [];
      for (let i = 0; i < stats.length; i++) {
        if (scores[i] < winThreshold) continue;
        if (scores[i] > bestScore) {
          bestScore = scores[i];
          crossingIndexes.length = 0;
          crossingIndexes.push(i);
        } else if (scores[i] === bestScore) {
          crossingIndexes.push(i);
        }
      }
      if (crossingIndexes.length > 0) {
        winnerIndexes = crossingIndexes;
        winningRound = roundsPlayed + r + 1;
        winningOutcomes = outcomes;
        break;
      }
    }

    if (winnerIndexes.length > 0 && winningRound !== null) {
      const splitWeight = 1 / winnerIndexes.length;

      for (const winnerIndex of winnerIndexes) {
        const winnerId = stats[winnerIndex].id;
        wins[winnerId] += splitWeight;
        winningRounds[winnerId].push(winningRound);
        if (winningRound === roundsPlayed + 1) {
          nextRoundWins[winnerId] += splitWeight;
          if (winningOutcomes?.[winnerIndex].blitzed) {
            nextRoundBlitzWins[winnerId] += splitWeight;
          }
        }
      }

      gameEndRounds.push(winningRound);
    } else {
      unresolvedCount++;
    }
  }

  const outcomePercents = allocateOutcomePercents(
    [
      ...players.map((p) => [p.id, wins[p.id]] as [string, number]),
      [UNRESOLVED_OUTCOME_ID, unresolvedCount],
    ],
    SIMULATION_COUNT
  );
  const unresolvedProbability = outcomePercents[UNRESOLVED_OUTCOME_ID] ?? 0;
  const forecastPlayers: Record<string, PlayerForecast> = {};

  for (const p of players) {
    const winProbability = outcomePercents[p.id] ?? 0;
    forecastPlayers[p.id] = {
      id: p.id,
      winProbability,
      nextRoundWinProbability: Math.min(
        toPercent(nextRoundWins[p.id], SIMULATION_COUNT),
        winProbability
      ),
      nextRoundBlitzWinProbability: Math.min(
        toPercent(nextRoundBlitzWins[p.id], SIMULATION_COUNT),
        winProbability
      ),
      nextRoundSwingProbability: toPercent(
        nextRoundSwings[p.id],
        SIMULATION_COUNT
      ),
      winningRound: buildRange(winningRounds[p.id]),
    };
  }

  return {
    players: forecastPlayers,
    gameEndRound: buildRange(gameEndRounds),
    unresolvedProbability,
    confidence: calcConfidence(
      roundsPlayed,
      unresolvedProbability,
      minimumHistoricalDepth
    ),
    simulationCount: SIMULATION_COUNT,
    usesHistoricalData,
    historicalSampleCount,
    usesMechanicsModel,
  };
}

export function calcWinProbabilities(
  players: { id: string; score: number; roundsPlayed: number }[],
  winThreshold: number,
  deltasByPlayer?: Record<string, number[]>,
  options: RaceForecastOptions = {}
): Record<string, number> | null {
  const forecast = calcRaceForecast(
    players,
    winThreshold,
    deltasByPlayer,
    options
  );
  if (!forecast) return null;
  return Object.fromEntries(
    Object.values(forecast.players).map((player) => [
      player.id,
      player.winProbability,
    ])
  );
}
