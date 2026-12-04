/** Year summaries shared by the Year in Blitz page and picture tests. */
import { BADGES } from "@/lib/scoring/badges";
import type { CircleYear, PlayerYear } from "@/lib/scoring/yearInBlitz";

const badge = (id: string) => BADGES.find((b) => b.id === id)!;

export const playerYear: PlayerYear = {
  year: 2026,
  name: "Ana",
  games: 4,
  wins: 3,
  rounds: 10,
  blitzes: 7,
  points: 256,
  // 11:30 p.m. on New Year's Eve in Toronto.
  bestRound: { delta: 44, roundNumber: 1, gameId: "g4", at: "2027-01-01T04:30:00Z" },
  closestWin: { margin: 0, gameId: "g3", at: "2026-12-25T03:00:00Z" },
  longestWinStreak: 2,
  busiestMonth: { month: 11, games: 3 },
  rival: { id: "ben", name: "Ben", games: 4, won: 3, lost: 1 },
  moments: [
    { kind: "short_fuse", label: "Short fuses", count: 3 },
    { kind: "bounce_back", label: "Bounce back", count: 1 },
  ],
  badges: [
    { badge: badge("blitzer"), tier: "Bronze", times: 1, firstTime: true },
    { badge: badge("short_fuse"), tier: null, times: 3, firstTime: false },
    { badge: badge("wire_to_wire"), tier: null, times: 1, firstTime: true },
  ],
};

export const emptyPlayerYear: PlayerYear = {
  year: 2026,
  name: null,
  games: 0,
  wins: 0,
  rounds: 0,
  blitzes: 0,
  points: 0,
  bestRound: null,
  closestWin: null,
  longestWinStreak: 0,
  busiestMonth: null,
  rival: null,
  moments: [],
  badges: [],
};

export const circleYear: CircleYear = {
  year: 2026,
  games: 3,
  rounds: 7,
  blitzes: 8,
  players: [
    { id: "ana", name: "Ana", games: 3, wins: 1, blitzes: 4 },
    { id: "ben", name: "Ben", games: 3, wins: 1, blitzes: 4 },
    { id: "nana", name: "Nana", games: 2, wins: 1, blitzes: 0 },
    { id: "kit", name: "Kit", games: 1, wins: 0, blitzes: 0 },
  ],
  bestRound: { name: "Ana", delta: 50, roundNumber: 1, gameId: "c3", at: "2026-08-02T01:00:00Z" },
  closestFinish: { margin: 26, winnerName: "Ben", gameId: "c2", at: "2026-12-25T03:00:00Z" },
  longestGame: { rounds: 3, gameId: "c2", at: "2026-12-25T03:00:00Z" },
  busiestDay: { date: "2026-12-24", games: 2 },
  moments: [{ kind: "shortcoming", label: "Shortcoming", count: 1 }],
};
