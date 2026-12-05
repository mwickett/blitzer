import { BADGE_TIERS, MILESTONES, type BadgeProgress } from "@/lib/scoring/badges";
import {
  monthName,
  type CircleYear,
  type PlayerYear,
} from "@/lib/scoring/yearInBlitz";
import { plural } from "./playerGames";

/**
 * Read-aloud sentences for badges and Year in Blitz, so agents say the same
 * things the badge catalogue and /year pages show. Pure.
 */

export interface MilestoneProgress {
  name: string;
  /** Tier reached so far, null before bronze. */
  tier: string | null;
  /** The next tier and how far off it is; null once gold. */
  next: { tier: string; target: number; remaining: number } | null;
}

export function milestoneProgress(progress: BadgeProgress[]): MilestoneProgress[] {
  return progress.flatMap((p) => {
    const milestone = MILESTONES[p.badge.id];
    if (!milestone) return [];
    const total = p.total ?? 0;
    const reached = milestone.levels.filter((level) => total >= level).length;
    const target = milestone.levels[reached];
    return [
      {
        name: p.badge.name,
        tier: reached ? BADGE_TIERS[reached - 1] : null,
        next:
          target === undefined
            ? null
            : { tier: BADGE_TIERS[reached], target, remaining: target - total },
      },
    ];
  });
}

const MILESTONE_UNITS: Record<string, [string, string]> = {
  Winner: ["win", "wins"],
  Regular: ["finished game", "finished games"],
  Blitzer: ["blitz", "blitzes"],
};

export function summarizeBadges(progress: BadgeProgress[]): string[] {
  const earned = progress.filter((p) => p.count > 0);
  const lines = [`You have ${earned.length} of ${progress.length} badges.`];
  const closest = milestoneProgress(progress)
    .filter((m) => m.next)
    .sort((a, b) => a.next!.remaining - b.next!.remaining)[0];
  if (closest?.next) {
    const [one, many] = MILESTONE_UNITS[closest.name] ?? ["more", "more"];
    lines.push(
      `Closest next step: ${closest.next.remaining} more ${closest.next.remaining === 1 ? one : many} for ${closest.next.tier.toLowerCase()} ${closest.name}.`,
    );
  }
  const locked = progress.filter((p) => p.count === 0 && !MILESTONES[p.badge.id]);
  if (locked.length) {
    lines.push(
      `Still to earn: ${locked.map((p) => `${p.badge.name} (${p.badge.hint.toLowerCase()})`).join("; ")}.`,
    );
  }
  return lines;
}

export function summarizePlayerYearAloud(y: PlayerYear): string[] {
  if (!y.games) return [`You didn't finish a game in ${y.year}.`];
  const lines = [
    `In ${y.year} you finished ${plural(y.games, "game")} and won ${y.wins}, with ${plural(y.blitzes, "blitz", "blitzes")} along the way.`,
  ];
  if (y.busiestMonth) {
    lines.push(
      `Your busiest month was ${monthName(y.busiestMonth.month)}, with ${plural(y.busiestMonth.games, "game")}.`,
    );
  }
  if (y.bestRound) lines.push(`Best round of the year: ${y.bestRound.delta}.`);
  if (y.longestWinStreak >= 2) lines.push(`Longest win streak: ${y.longestWinStreak}.`);
  if (y.rival) {
    lines.push(
      `You played ${y.rival.name} most, ${plural(y.rival.games, "game")}: you finished ahead ${y.rival.won} times, behind ${y.rival.lost}.`,
    );
  }
  if (y.moments.length) {
    lines.push(`Moments: ${y.moments.map((m) => `${m.count} ${m.label}`).join(", ")}.`);
  }
  if (y.badges.length) {
    lines.push(`Badges this year: ${y.badges.map((b) => b.badge.name).join(", ")}.`);
  }
  return lines;
}

export function summarizeCircleYearAloud(y: CircleYear, circleName: string): string[] {
  if (!y.games) return [`${circleName} didn't finish a game in ${y.year}.`];
  const lines = [
    `${circleName} finished ${plural(y.games, "game")} in ${y.year}: ${plural(y.rounds, "round")} and ${plural(y.blitzes, "blitz", "blitzes")}.`,
  ];
  const top = y.players[0];
  if (top?.wins) lines.push(`${top.name} won the most: ${plural(top.wins, "game")}.`);
  if (y.bestRound) {
    lines.push(`Best round: ${y.bestRound.name} with ${y.bestRound.delta}.`);
  }
  if (y.closestFinish) {
    lines.push(
      y.closestFinish.margin
        ? `Closest finish: ${y.closestFinish.winnerName} by ${plural(y.closestFinish.margin, "point")}.`
        : `Closest finish: ${y.closestFinish.winnerName} on a tiebreak.`,
    );
  }
  if (y.longestGame) lines.push(`Longest game: ${plural(y.longestGame.rounds, "round")}.`);
  if (y.moments.length) {
    lines.push(`Moments: ${y.moments.map((m) => `${m.count} ${m.label}`).join(", ")}.`);
  }
  return lines;
}
