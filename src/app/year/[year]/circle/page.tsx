import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  formatRecapDate,
  formatRecapDay,
  isYearOver,
  parseRecapYear,
  type CircleYear,
} from "@/lib/scoring/yearInBlitz";
import { requireCircle } from "@/server/pageAuth";
import { getMyCircleYear } from "@/server/queries/yearInBlitz";
import ShareYear from "../../ShareYear";
import {
  Highlight,
  Highlights,
  integer,
  MomentList,
  NumberTiles,
  plural,
  possessive,
  Section,
  signed,
  TextLink,
  YearHeader,
} from "../../YearParts";

type Props = { params: Promise<{ year: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const year = parseRecapYear((await params).year, new Date());
  return {
    title: year
      ? `Your Circle's ${year} in Blitz — Blitzer`
      : "Year in Blitz — Blitzer",
  };
}

/** Shared places on wins, then games, so ties read as ties. */
function ranks(players: CircleYear["players"]): number[] {
  return players.map(
    (p) =>
      1 +
      players.filter(
        (other) =>
          other.wins > p.wins ||
          (other.wins === p.wins && other.games > p.games),
      ).length,
  );
}

function Standings({ players }: { players: CircleYear["players"] }) {
  const places = ranks(players);
  return (
    <div
      role="group"
      aria-label="Standings table"
      tabIndex={0}
      className="relative overflow-x-auto rounded-2xl border-[1.5px] border-borderWarm bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brandAccent"
    >
      <table className="w-full text-sm">
        <thead>
          <tr className="eyebrow text-left">
            <th scope="col" className="w-full px-4 py-2.5 font-bold">
              Player
            </th>
            <th scope="col" className="px-3 py-2.5 text-right font-bold">
              Wins
            </th>
            <th scope="col" className="px-3 py-2.5 text-right font-bold">
              Games
            </th>
            <th scope="col" className="px-3 py-2.5 text-right font-bold">
              Blitzes
            </th>
          </tr>
        </thead>
        <tbody>
          {players.map((player, index) => (
            <tr key={player.id} className="border-t border-borderSoft">
              {/* Full width with no minimum: the name takes what the numbers leave. */}
              <th
                scope="row"
                className="w-full max-w-0 px-4 py-2.5 text-left font-normal"
              >
                <span className="flex items-baseline gap-2">
                  <span className="w-5 shrink-0 text-xs tabular-nums text-textMuted">
                    {places[index]}
                  </span>
                  <span className="truncate font-semibold text-brandAccent">
                    {player.name}
                  </span>
                </span>
              </th>
              <td className="figure px-3 py-2.5 text-right text-lg text-brandAccent">
                {integer.format(player.wins)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {integer.format(player.games)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {integer.format(player.blitzes)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EmptyYear({ final }: { final: boolean }) {
  return (
    <div className="mt-6 rounded-2xl bg-brandAccent p-5 text-brand">
      <p className="font-display text-xl font-bold">
        {final
          ? "No finished Circle games this year."
          : "No finished Circle games yet."}
      </p>
      {final ? null : (
        <>
          <p className="mt-1 text-sm opacity-80">
            Finish a Circle game and the year starts filling up: standings,
            records and the table&apos;s named moments.
          </p>
          <Link
            href="/games/new?type=circle"
            className="press mt-4 inline-flex h-11 items-center rounded-xl bg-brand px-5 text-sm font-bold text-brandAccent"
          >
            New Circle game
          </Link>
        </>
      )}
    </div>
  );
}

function YearBody({
  summary,
  owner,
  final,
}: {
  summary: CircleYear;
  /** Whose year the share text names: "The Wicketts'" or "Our". */
  owner: string;
  final: boolean;
}) {
  const {
    year,
    games,
    rounds,
    blitzes,
    players,
    bestRound,
    closestFinish,
    longestGame,
    busiestDay,
    moments,
  } = summary;

  return (
    <>
      <NumberTiles
        items={[
          {
            value: integer.format(games),
            label: games === 1 ? "Game" : "Games",
          },
          {
            value: integer.format(rounds),
            label: rounds === 1 ? "Round" : "Rounds",
          },
          {
            value: integer.format(blitzes),
            label: blitzes === 1 ? "Blitz" : "Blitzes",
          },
          {
            value: integer.format(players.length),
            label: players.length === 1 ? "Player" : "Players",
          },
        ]}
      />

      <Section title="Standings" intro="Most wins first, then most games.">
        <Standings players={players} />
      </Section>

      <Section title="The year's records">
        <Highlights>
          {bestRound ? (
            <Highlight
              title="Best round"
              value={signed(bestRound.delta)}
              detail={`${bestRound.name}, round ${bestRound.roundNumber}, ${formatRecapDay(bestRound.at)}`}
              href={`/games/${bestRound.gameId}`}
            />
          ) : null}
          {closestFinish ? (
            <Highlight
              title="Closest finish"
              value={
                closestFinish.margin === 0
                  ? "Tiebreak"
                  : plural(closestFinish.margin, "point")
              }
              detail={
                closestFinish.margin === 0
                  ? `${closestFinish.winnerName} won on the tiebreak, ${formatRecapDay(closestFinish.at)}`
                  : `${closestFinish.winnerName} won, ${formatRecapDay(closestFinish.at)}`
              }
              href={`/games/${closestFinish.gameId}`}
            />
          ) : null}
          {longestGame ? (
            <Highlight
              title="Longest game"
              value={plural(longestGame.rounds, "round")}
              detail={formatRecapDay(longestGame.at)}
              href={`/games/${longestGame.gameId}`}
            />
          ) : null}
          {busiestDay ? (
            <Highlight
              title="Busiest day"
              value={formatRecapDate(busiestDay.date)}
              detail={`${plural(busiestDay.games, "game")} finished`}
            />
          ) : null}
        </Highlights>
      </Section>

      {moments.length ? (
        <Section
          title="Named moments"
          intro="Every one the table saw this year."
        >
          <MomentList moments={moments} />
        </Section>
      ) : null}

      <Section title="Share the Circle's year">
        <ShareYear
          picturePath={`/year/${year}/circle/picture`}
          fileName={`blitzer-circle-${year}.png`}
          shareText={
            final
              ? `${owner} ${year} in Dutch Blitz, scored with Blitzer.`
              : `${owner} ${year} in Dutch Blitz so far, scored with Blitzer.`
          }
          label="Share the Circle's year"
          alt={`The Circle's ${year} in Dutch Blitz: ${plural(games, "game")} and the standings by wins.`}
          scope="circle"
          year={year}
        />
      </Section>
    </>
  );
}

export default async function CircleYearPage({ params }: Props) {
  await requireCircle();
  const now = new Date();
  const year = parseRecapYear((await params).year, now);
  if (year === null) notFound();
  const final = isYearOver(year, now);
  const { circleName, ...summary } = await getMyCircleYear(year);
  const title = `${possessive(circleName ?? "Your Circle")} ${year}`;

  return (
    <section className="mx-auto w-full max-w-2xl px-4 pt-6 pb-8">
      <YearHeader
        title={final ? title : `${title} so far`}
        intro={
          final
            ? `Every Circle game finished in ${year}. Pickup games count toward each player's own year.`
            : "Every Circle game finished this year. Pickup games count toward each player's own year. It's final on January 1."
        }
      />
      {summary.games ? (
        <YearBody
          summary={summary}
          owner={circleName ? possessive(circleName) : "Our"}
          final={final}
        />
      ) : (
        <EmptyYear final={final} />
      )}
      <nav
        aria-label="More from the year"
        className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-sm"
      >
        <TextLink href={`/year/${year}`}>Your own {year}</TextLink>
        <TextLink href="/circles">Circle standings</TextLink>
      </nav>
    </section>
  );
}
