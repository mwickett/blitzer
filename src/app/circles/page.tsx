import type { Metadata } from "next";
import { getCircleStandings } from "@/server/queries/circleStandings";
import { getCircleRecords } from "@/server/queries/circleRecords";
import { CircleRecordBook } from "@/components/CircleRecords";
import {
  CircleHeadToHeadList,
  CircleStandingsTable,
  circlePlayerCards,
} from "@/components/CircleStandings";
import Link from "next/link";
import { Plus } from "lucide-react";
import { requireCircle } from "@/server/pageAuth";
import YearInBlitzBanner from "@/components/YearInBlitzBanner";

export const metadata: Metadata = { title: "Circle standings — Blitzer" };

export default async function CircleStandingsPage() {
  await requireCircle();
  const [{ standings, headToHead }, records] = await Promise.all([
    getCircleStandings(),
    getCircleRecords(),
  ]);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-4 md:pt-8">
      <YearInBlitzBanner scope="circle" />
      <div className="mb-5 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-[30px] font-bold leading-none tracking-[-0.02em] text-brandAccent">
            Circle standings
          </h1>
          <p className="mt-2 text-sm leading-snug text-textMuted">
            All-time results for games in your active Circle. Pickup and legacy
            games stay on your personal dashboard.
          </p>
        </div>
        {/* On a phone the tab bar's own button starts a game. */}
        <Link
          href="/games/new?type=circle"
          className="ink-key hidden h-10 shrink-0 items-center gap-1.5 rounded-xl px-4 text-sm font-bold md:flex"
        >
          <Plus aria-hidden className="h-4 w-4" strokeWidth={2.5} />
          New Circle game
        </Link>
      </div>

      <div className="space-y-8">
        <CircleStandingsTable standings={standings} />
        <CircleRecordBook records={records} />
        <CircleHeadToHeadList
          pairs={headToHead}
          cards={circlePlayerCards(standings)}
        />
      </div>
    </div>
  );
}
