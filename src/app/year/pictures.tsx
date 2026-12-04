import {
  formatRecapDate,
  monthName,
  type CircleYear,
  type PlayerYear,
} from "@/lib/scoring/yearInBlitz";
import { possessive } from "./YearParts";

/**
 * The pictures behind "Share your year": portrait, the shape phones show
 * largest in a chat or a story. They are drawn for the signed-in viewer
 * only and never published at an address of their own.
 */
export const PICTURE_SIZE = { width: 1080, height: 1350 };

const INK = "#290806";
const CREAM = "#fff7ea";
const FAINT = "rgba(255,247,234,0.22)";
const integer = new Intl.NumberFormat("en-US");

/** Long names end in an ellipsis rather than pushing the layout. */
const clip = {
  display: "block",
  overflow: "hidden",
  whiteSpace: "nowrap",
  textOverflow: "ellipsis",
} as const;

function titleSize(title: string): number {
  if (title.length <= 12) return 104;
  if (title.length <= 18) return 80;
  return 60;
}

/** A signed number with an ASCII minus, which every font has. */
function signed(value: number): string {
  return value > 0 ? `+${value}` : `${value}`;
}

function Frame({
  year,
  title,
  final,
  children,
}: {
  year: number;
  title: string;
  final: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        padding: "84px 88px 72px",
        background: INK,
        color: CREAM,
      }}
    >
      <div
        style={{
          fontSize: 28,
          letterSpacing: 4,
          textTransform: "uppercase",
          opacity: 0.7,
        }}
      >
        {`Year in Blitz · ${year}`}
      </div>
      <div
        style={{
          ...clip,
          fontSize: titleSize(title),
          fontWeight: 700,
          lineHeight: 1.1,
          marginTop: 28,
        }}
      >
        {title}
      </div>
      <div style={{ fontSize: 40, opacity: 0.8, marginTop: 8 }}>
        {final ? "in Dutch Blitz" : "in Dutch Blitz, so far"}
      </div>
      <div
        style={{ display: "flex", flexDirection: "column", flex: 1, marginTop: 56 }}
      >
        {children}
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          borderTop: `2px solid ${FAINT}`,
          paddingTop: 28,
          fontSize: 30,
        }}
      >
        <span style={{ opacity: 0.8 }}>Scored with Blitzer</span>
        <span style={{ fontWeight: 700 }}>blitzer.fun</span>
      </div>
    </div>
  );
}

function Numbers({ items }: { items: { value: string; label: string }[] }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", rowGap: 40 }}>
      {items.map((item) => (
        <div
          key={item.label}
          style={{
            display: "flex",
            flexDirection: "column",
            width: items.length === 3 ? "33.3%" : "50%",
          }}
        >
          <div style={{ fontSize: 112, fontWeight: 700, lineHeight: 1 }}>
            {item.value}
          </div>
          <div style={{ fontSize: 34, opacity: 0.8, marginTop: 10 }}>
            {item.label}
          </div>
        </div>
      ))}
    </div>
  );
}

function Lines({ lines }: { lines: { label: string; value: string }[] }) {
  if (!lines.length) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", marginTop: "auto" }}>
      {lines.map((line) => (
        <div
          key={line.label}
          style={{
            display: "flex",
            gap: 24,
            borderTop: `2px solid ${FAINT}`,
            padding: "18px 0",
            fontSize: 34,
          }}
        >
          <span style={{ width: 250, flexShrink: 0, opacity: 0.75 }}>
            {line.label}
          </span>
          <span style={{ ...clip, flex: 1, fontWeight: 700 }}>{line.value}</span>
        </div>
      ))}
    </div>
  );
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${integer.format(count)} ${count === 1 ? one : many}`;
}

/** The lines under a player's numbers, most personal first. */
export function playerPictureLines(
  year: PlayerYear,
): { label: string; value: string }[] {
  const lines: { label: string; value: string }[] = [];
  if (year.rival) {
    const { name, won, lost, games } = year.rival;
    lines.push({
      label: "Top rival",
      value: `${name}, ${won}–${lost} in ${plural(games, "game")}`,
    });
  }
  if (year.longestWinStreak >= 2) {
    lines.push({
      label: "Win streak",
      value: `${year.longestWinStreak} in a row`,
    });
  }
  if (year.moments.length) {
    // The two most frequent, so the line fits.
    const top = [...year.moments].sort((a, b) => b.count - a.count).slice(0, 2);
    lines.push({
      label: "Moments",
      value: top.map((m) => `${m.count} ${m.label}`).join(" · "),
    });
  }
  const badges = year.badges.filter((b) => b.firstTime);
  if (badges.length) {
    lines.push({
      label: badges.length === 1 ? "New badge" : "New badges",
      // Milestones name their tier: "Blitzer bronze".
      value: badges
        .map((b) =>
          b.tier ? `${b.badge.name} ${b.tier.toLowerCase()}` : b.badge.name,
        )
        .join(" · "),
    });
  }
  if (year.busiestMonth && year.busiestMonth.games >= 2) {
    lines.push({
      label: "Busiest month",
      value: `${monthName(year.busiestMonth.month)}, ${plural(year.busiestMonth.games, "game")}`,
    });
  }
  return lines.slice(0, 5);
}

export function PlayerYearPicture({
  year,
  final,
}: {
  year: PlayerYear;
  final: boolean;
}) {
  const title = year.name ? `${possessive(year.name)} ${year.year}` : `My ${year.year}`;
  return (
    <Frame year={year.year} title={title} final={final}>
      <Numbers
        items={[
          { value: integer.format(year.games), label: year.games === 1 ? "game" : "games" },
          { value: integer.format(year.wins), label: year.wins === 1 ? "win" : "wins" },
          {
            value: integer.format(year.blitzes),
            label: year.blitzes === 1 ? "blitz" : "blitzes",
          },
          {
            value: year.bestRound ? signed(year.bestRound.delta) : "0",
            label: "best round",
          },
        ]}
      />
      <Lines lines={playerPictureLines(year)} />
    </Frame>
  );
}

const MAX_ROWS = 5;

/** Two of the year's records, as many as fit under five standings rows. */
export function circlePictureLines(
  year: CircleYear,
): { label: string; value: string }[] {
  const lines: { label: string; value: string }[] = [];
  if (year.bestRound) {
    lines.push({
      label: "Best round",
      value: `${year.bestRound.name}, ${signed(year.bestRound.delta)}`,
    });
  }
  if (year.busiestDay) {
    lines.push({
      label: "Busiest day",
      value: `${formatRecapDate(year.busiestDay.date)}, ${plural(year.busiestDay.games, "game")}`,
    });
  }
  if (year.closestFinish) {
    const { winnerName, margin } = year.closestFinish;
    lines.push({
      label: "Closest finish",
      value:
        margin === 0
          ? `${winnerName}, on the tiebreak`
          : `${winnerName}, by ${plural(margin, "point")}`,
    });
  }
  return lines.slice(0, 2);
}

export function CircleYearPicture({
  year,
  circleName,
  final,
}: {
  year: CircleYear;
  circleName: string | null;
  final: boolean;
}) {
  const title = circleName ? `${possessive(circleName)} ${year.year}` : `Our ${year.year}`;
  const rows = year.players.slice(0, MAX_ROWS);
  const top = Math.max(1, ...rows.map((p) => p.wins));
  const records = circlePictureLines(year);

  return (
    <Frame year={year.year} title={title} final={final}>
      <Numbers
        items={[
          { value: integer.format(year.games), label: year.games === 1 ? "game" : "games" },
          { value: integer.format(year.rounds), label: year.rounds === 1 ? "round" : "rounds" },
          {
            value: integer.format(year.blitzes),
            label: year.blitzes === 1 ? "blitz" : "blitzes",
          },
        ]}
      />
      <div style={{ display: "flex", flexDirection: "column", gap: 18, marginTop: 52 }}>
        {rows.map((player) => (
          <div key={player.id} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: 32,
              }}
            >
              <span style={{ ...clip, maxWidth: 640 }}>{player.name}</span>
              <span style={{ marginLeft: 16, fontWeight: 700 }}>
                {plural(player.wins, "win")}
              </span>
            </div>
            <div style={{ display: "flex", height: 14, borderRadius: 7, background: FAINT }}>
              <div
                style={{
                  width: `${(player.wins / top) * 100}%`,
                  height: 14,
                  borderRadius: 7,
                  background: CREAM,
                }}
              />
            </div>
          </div>
        ))}
        {year.players.length > rows.length ? (
          <div style={{ fontSize: 26, opacity: 0.7 }}>
            {`+ ${year.players.length - rows.length} more`}
          </div>
        ) : null}
      </div>
      <Lines lines={records} />
    </Frame>
  );
}

/** For a year with no games: still a picture, never an error. */
export function EmptyYearPicture({ year }: { year: number }) {
  return (
    <Frame year={year} title={`${year}`} final>
      <div style={{ fontSize: 44, opacity: 0.85 }}>No finished games yet.</div>
    </Frame>
  );
}
