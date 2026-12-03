import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { badgeHref } from "@/components/BadgeShelf";
import {
  formatRecapDay,
  isYearOver,
  monthName,
  parseRecapYear,
  type PlayerYear,
} from "@/lib/scoring/yearInBlitz";
import { requireSignedIn } from "@/server/pageAuth";
import { getMyYear } from "@/server/queries/yearInBlitz";
import ShareYear from "../ShareYear";
import {
  Highlight,
  Highlights,
  integer,
  MomentList,
  NumberTiles,
  plural,
  Section,
  signed,
  TextLink,
  YearHeader,
} from "../YearParts";

type Props = { params: Promise<{ year: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const year = parseRecapYear((await params).year, new Date());
  return {
    title: year ? `Your ${year} in Blitz — Blitzer` : "Year in Blitz — Blitzer",
  };
}

function EmptyYear({ final }: { final: boolean }) {
  return (
    <div className="mt-6 rounded-xl bg-brandAccent p-5 text-brand">
      <p className="font-display text-xl font-bold">
        {final ? "No finished games this year." : "No finished games yet."}
      </p>
      {final ? null : (
        <>
          <p className="mt-1 text-sm opacity-80">
            Finish a game and your year starts filling up: wins, blitzes, your
            best round and your top rival.
          </p>
          <Link
            href="/games/new"
            className="mt-3 inline-block rounded-md bg-brand px-4 py-2 text-sm font-semibold text-brandAccent"
          >
            Start a game
          </Link>
        </>
      )}
    </div>
  );
}

function badgeNote(tier: string | null, times: number): string {
  if (tier) return `Reached ${tier.toLowerCase()}`;
  return times === 1 ? "Earned once" : `Earned ${integer.format(times)} times`;
}

function YearBody({ summary, final }: { summary: PlayerYear; final: boolean }) {
  const {
    year,
    games,
    wins,
    rounds,
    blitzes,
    points,
    bestRound,
    closestWin,
    rival,
    longestWinStreak,
    busiestMonth,
    moments,
    badges,
  } = summary;
  const firstTimes = badges.filter((b) => b.firstTime).length;

  return (
    <>
      <NumberTiles
        items={[
          {
            value: integer.format(games),
            label: games === 1 ? "Game" : "Games",
            caption: plural(rounds, "round"),
          },
          {
            value: integer.format(wins),
            label: wins === 1 ? "Win" : "Wins",
            caption: `${Math.round((wins / games) * 100)}% of your games`,
          },
          {
            value: integer.format(blitzes),
            label: blitzes === 1 ? "Blitz" : "Blitzes",
            caption: "Blitz pile emptied",
          },
          {
            value: integer.format(points),
            label: "Points",
            caption: "Final scores added up",
          },
        ]}
      />

      <Highlights>
        {bestRound ? (
          <Highlight
            title="Best round"
            value={signed(bestRound.delta)}
            detail={`Round ${bestRound.roundNumber}, ${formatRecapDay(bestRound.at)}`}
            href={`/games/${bestRound.gameId}`}
          />
        ) : null}
        {closestWin ? (
          <Highlight
            title="Closest win"
            value={
              closestWin.margin === 0
                ? "On the tiebreak"
                : `By ${plural(closestWin.margin, "point")}`
            }
            detail={
              closestWin.margin === 0
                ? `Level on points, fewer Blitz cards left, ${formatRecapDay(closestWin.at)}`
                : formatRecapDay(closestWin.at)
            }
            href={`/games/${closestWin.gameId}`}
          />
        ) : null}
        {rival ? (
          <Highlight
            title="Top rival"
            value={rival.name}
            detail={`${plural(rival.games, "game")} together. You finished ahead ${plural(rival.won, "time")}, ${rival.name} ${plural(rival.lost, "time")}.`}
          />
        ) : null}
        {longestWinStreak >= 2 ? (
          <Highlight
            title="Longest win streak"
            value={`${longestWinStreak} in a row`}
            detail="Wins with no loss between them"
          />
        ) : null}
        {busiestMonth && busiestMonth.games >= 2 ? (
          <Highlight
            title="Busiest month"
            value={monthName(busiestMonth.month)}
            detail={`${plural(busiestMonth.games, "game")} finished`}
          />
        ) : null}
      </Highlights>

      {moments.length ? (
        <Section title="Named moments" intro="The turns your table gives a name to.">
          <MomentList moments={moments} />
        </Section>
      ) : null}

      {badges.length ? (
        <Section
          title="Badges this year"
          intro={
            firstTimes
              ? `${plural(firstTimes, "badge")} for the first time ever.`
              : undefined
          }
        >
          <ul className="grid gap-2 sm:grid-cols-2">
            {badges.map(({ badge, tier, times, firstTime }) => (
              <li key={badge.id}>
                <Link
                  href={badgeHref(badge.id)}
                  className="flex items-center gap-3 rounded-lg p-2 hover:bg-surfaceSubtle"
                >
                  <span
                    aria-hidden="true"
                    className="grid size-11 shrink-0 place-items-center rounded-full border-2 border-borderWarm bg-surfaceSubtle text-xl"
                  >
                    {badge.icon}
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-2 text-sm font-semibold text-brandAccent">
                      <span className="truncate">{badge.name}</span>
                      {firstTime ? (
                        <span className="shrink-0 rounded-full bg-brandAccent px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-brand">
                          New
                        </span>
                      ) : null}
                    </span>
                    <span className="block text-xs text-textMuted">
                      {badgeNote(tier, times)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section title="Share your year">
        <ShareYear
          picturePath={`/year/${year}/picture`}
          fileName={`blitzer-${year}.png`}
          shareText={
            final
              ? `My ${year} in Dutch Blitz, scored with Blitzer.`
              : `My ${year} in Dutch Blitz so far, scored with Blitzer.`
          }
          label="Share your year"
          alt={`Your ${year} in Dutch Blitz: ${plural(games, "game")}, ${plural(wins, "win")} and ${plural(blitzes, "blitz", "blitzes")}.`}
          scope="player"
          year={year}
        />
      </Section>
    </>
  );
}

export default async function PlayerYearPage({ params }: Props) {
  const { orgId } = await requireSignedIn();
  const now = new Date();
  const year = parseRecapYear((await params).year, now);
  if (year === null) notFound();
  const final = isYearOver(year, now);
  const summary = await getMyYear(year);

  return (
    <section className="mx-auto max-w-2xl p-5">
      <YearHeader
        title={final ? `Your ${year}` : `Your ${year} so far`}
        intro={
          final
            ? `Every game you finished in ${year}, Circle and pickup alike.`
            : "Every game you've finished this year, Circle and pickup alike. It's final on January 1."
        }
      />
      {summary.games ? (
        <YearBody summary={summary} final={final} />
      ) : (
        <EmptyYear final={final} />
      )}
      <nav
        aria-label="More from your year"
        className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-sm"
      >
        {orgId ? (
          <TextLink href={`/year/${year}/circle`}>Your Circle&apos;s {year}</TextLink>
        ) : null}
        <TextLink href="/dashboard">Back to your stats</TextLink>
      </nav>
    </section>
  );
}
