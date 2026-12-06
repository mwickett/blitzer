import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSignedIn } from "@/server/pageAuth";
import { getMyHeadToHead } from "@/server/queries/playerProfile";
import type { Meeting } from "@/lib/stats/headToHead";
import { BADGE_GAMES_WINDOW } from "@/server/queries/badges";
import { StatRow } from "@/app/dashboard/_components/StatCard";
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
    <li>
      <Link
        href={`/games/${meeting.gameId}`}
        className="flex items-center justify-between gap-3 py-2 text-sm"
      >
        <span className="shrink-0 text-textMuted">{day(meeting.at)}</span>
        <span className="min-w-0 flex-1 truncate text-textBody">
          You {meeting.myTotal}, {name} {meeting.theirTotal}
          {meeting.winnerIsMe === true ? " · you won" : meeting.winnerIsMe === false ? ` · ${name} won` : ""}
        </span>
        <span
          className={cn(
            "shrink-0 font-semibold",
            margin > 0 && "text-[#2a6517]",
            margin < 0 && "text-[#b91c1c]",
            margin === 0 && "text-textMuted",
          )}
        >
          {margin > 0 ? `+${margin}` : margin}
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

  return (
    <section className="mx-auto w-full max-w-2xl p-5">
      <p className="text-sm">
        <Link
          href="/dashboard"
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          Back to your stats
        </Link>
      </p>
      <h1 className="mt-2 font-display text-2xl font-bold text-brandAccent">You vs {name}</h1>

      <div className="mt-4 rounded-xl border-[1.5px] border-borderWarm bg-surfaceRaised p-4">
        <div className="font-display text-5xl font-bold leading-none tracking-[-0.02em] text-brandAccent">
          {h.aheadCount}
          <span className="px-2 text-textMuted">–</span>
          {h.behindCount}
        </div>
        <p className="mt-2 text-sm text-textBody">
          Who finished with more points, across {h.gamesTogether}{" "}
          {h.gamesTogether === 1 ? "game" : "games"} together
          {h.tiedCount ? ` (${h.tiedCount} tied)` : ""}.
        </p>
        <div className="mt-3">
          <StatRow label="Outright wins" value={`You ${h.myWins}, ${name} ${h.theirWins}`} />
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
                <Link href={`/games/${h.myBiggestWin.gameId}`} className="underline-offset-4 hover:underline">
                  +{h.myBiggestWin.myTotal - h.myBiggestWin.theirTotal}
                </Link>
              }
            />
          ) : null}
          {h.theirBiggestWin ? (
            <StatRow
              label={`${name}'s biggest margin`}
              value={
                <Link href={`/games/${h.theirBiggestWin.gameId}`} className="underline-offset-4 hover:underline">
                  +{h.theirBiggestWin.theirTotal - h.theirBiggestWin.myTotal}
                </Link>
              }
            />
          ) : null}
        </div>
      </div>

      {h.recentMeetings.length ? (
        <div className="mt-6">
          <h2 className="font-display text-lg font-bold text-brandAccent">Recent games together</h2>
          <ol className="mt-1 divide-y divide-borderWarm/60">
            {h.recentMeetings.map((meeting) => (
              <MeetingRow key={meeting.gameId} meeting={meeting} name={name} />
            ))}
          </ol>
        </div>
      ) : null}

      <p className="mt-6 text-xs text-textMuted">
        From your latest {BADGE_GAMES_WINDOW} finished games.
      </p>
    </section>
  );
}
