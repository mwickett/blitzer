import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSignedIn } from "@/server/pageAuth";
import { getMyHeadToHead } from "@/server/queries/playerProfile";
import type { Meeting } from "@/lib/stats/headToHead";
import { BADGE_GAMES_WINDOW } from "@/server/queries/badges";
import { StatRow } from "@/app/dashboard/_components/StatCard";
import { PlayerMark } from "@/components/scoring/PlayerMark";
import { ACCENT_COLORS } from "@/lib/scoring/colors";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Head to head — Blitzer" };

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

function MeetingRow({ meeting, name }: { meeting: Meeting; name: string }) {
  const margin = meeting.myTotal - meeting.theirTotal;
  return (
    <li className="border-t border-borderSoft first:border-t-0">
      <Link
        href={`/games/${meeting.gameId}`}
        className="flex items-center gap-3 px-4 py-2.5 text-sm active:bg-well hover:bg-surfaceSubtle"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-brandAccent">
            You {meeting.myTotal}, {name} {meeting.theirTotal}
            {meeting.winnerIsMe === true
              ? " · you won"
              : meeting.winnerIsMe === false
                ? ` · ${name} won`
                : ""}
          </span>
          <span className="block text-xs text-textMuted">
            {day(meeting.at)}
          </span>
        </span>
        <span
          className={cn(
            "figure shrink-0 text-lg",
            margin > 0 && "text-gain",
            margin < 0 && "text-loss",
            margin === 0 && "text-textMuted",
          )}
        >
          {margin > 0 ? `+${margin}` : margin < 0 ? `−${-margin}` : "0"}
        </span>
      </Link>
    </li>
  );
}

export default async function HeadToHeadPage({
  params,
}: {
  params: Promise<{ playerId: string }>;
}) {
  await requireSignedIn();
  const { playerId } = await params;
  const h = await getMyHeadToHead(playerId);
  if (!h) notFound();
  const name = h.opponent.name;
  const decided = h.aheadCount + h.behindCount;
  const myShare = decided ? (h.aheadCount / decided) * 100 : 50;

  return (
    <section className="mx-auto w-full max-w-2xl px-4 pt-6 pb-8">
      <p className="eyebrow">
        Head to head · {h.gamesTogether}{" "}
        {h.gamesTogether === 1 ? "game" : "games"} together
      </p>
      <h1 className="mt-1.5 font-display text-[32px] font-bold leading-[1.05] text-brandAccent">
        You vs {name}
      </h1>

      <div className="mt-4 overflow-hidden rounded-2xl border-[1.5px] border-borderWarm bg-white">
        <div className="px-4 pt-5 pb-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <PlayerMark
                name={h.myName}
                color={ACCENT_COLORS[0].value}
                size="lg"
              />
              <span className="figure text-[56px] tracking-[-0.02em] text-brandAccent">
                {h.aheadCount}
              </span>
            </div>
            <span className="eyebrow">ahead</span>
            <div className="flex min-w-0 items-center gap-3">
              <span className="figure text-[56px] tracking-[-0.02em] text-brandAccent">
                {h.behindCount}
              </span>
              <PlayerMark
                name={name}
                color={ACCENT_COLORS[1].value}
                size="lg"
              />
            </div>
          </div>
          <div
            aria-hidden="true"
            className="mt-4 flex h-2 overflow-hidden rounded-full bg-well"
          >
            <span
              className="h-full"
              style={{
                width: `${myShare}%`,
                backgroundColor: ACCENT_COLORS[0].value,
              }}
            />
            <span
              className="h-full flex-1"
              style={{ backgroundColor: ACCENT_COLORS[1].value }}
            />
          </div>
          <p className="mt-3 text-sm leading-snug text-textBody">
            Who finished with more points, across {h.gamesTogether}{" "}
            {h.gamesTogether === 1 ? "game" : "games"} together
            {h.tiedCount ? ` (${h.tiedCount} tied)` : ""}.
          </p>
        </div>
        <div className="border-t border-borderSoft px-4 py-2">
          <StatRow
            label="Outright wins"
            value={`You ${h.myWins}, ${name} ${h.theirWins}`}
          />
          <StatRow
            label="Average margin"
            value={
              h.averageMargin > 0
                ? `You by ${h.averageMargin}`
                : h.averageMargin < 0
                  ? `${name} by ${-h.averageMargin}`
                  : "Dead even"
            }
          />
          {h.currentRun && h.currentRun.length >= 2 ? (
            <StatRow
              label="Current run"
              value={`${h.currentRun.leaderIsMe ? "You" : name}, ${h.currentRun.length} straight`}
            />
          ) : null}
          {h.myBiggestWin ? (
            <StatRow
              label="Your biggest margin"
              value={
                <Link
                  href={`/games/${h.myBiggestWin.gameId}`}
                  className="underline decoration-borderWarm decoration-2 underline-offset-4"
                >
                  +{h.myBiggestWin.myTotal - h.myBiggestWin.theirTotal}
                </Link>
              }
            />
          ) : null}
          {h.theirBiggestWin ? (
            <StatRow
              label={`${name}'s biggest margin`}
              value={
                <Link
                  href={`/games/${h.theirBiggestWin.gameId}`}
                  className="underline decoration-borderWarm decoration-2 underline-offset-4"
                >
                  +{h.theirBiggestWin.theirTotal - h.theirBiggestWin.myTotal}
                </Link>
              }
            />
          ) : null}
        </div>
      </div>

      {h.recentMeetings.length ? (
        <div className="mt-7">
          <h2 className="eyebrow">Recent games together</h2>
          <ol className="mt-2 overflow-hidden rounded-2xl border-[1.5px] border-borderWarm bg-white">
            {h.recentMeetings.map((meeting) => (
              <MeetingRow key={meeting.gameId} meeting={meeting} name={name} />
            ))}
          </ol>
        </div>
      ) : null}

      <p className="mt-5 text-xs text-textMuted">
        From your latest {BADGE_GAMES_WINDOW} finished games.{" "}
        <Link
          href="/dashboard"
          className="font-semibold text-brandAccent underline decoration-borderWarm decoration-2 underline-offset-4"
        >
          Back to your stats
        </Link>
      </p>
    </section>
  );
}
