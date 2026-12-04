import { render, screen } from "@testing-library/react";
import {
  circlePictureLines,
  CircleYearPicture,
  playerPictureLines,
  PlayerYearPicture,
} from "../pictures";
import { possessive } from "../YearParts";
import { circleYear, playerYear } from "../_testFixtures";

describe("Year in Blitz pictures", () => {
  it("says whose year it is", () => {
    expect(possessive("Mike")).toBe("Mike's");
    expect(possessive("The Wicketts")).toBe("The Wicketts'");
  });

  it("lists the rival, streak, moments, first-time badges and busiest month", () => {
    expect(playerPictureLines(playerYear)).toEqual([
      { label: "Top rival", value: "Ben, 3–1 in 4 games" },
      { label: "Win streak", value: "2 in a row" },
      { label: "Moments", value: "3 Short fuses · 1 Bounce back" },
      { label: "New badges", value: "Blitzer bronze · Wire to wire" },
      { label: "Busiest month", value: "December, 3 games" },
    ]);
  });

  it("keeps the two most frequent moments so the line fits", () => {
    const lines = playerPictureLines({
      ...playerYear,
      moments: [
        { kind: "tornado", label: "Tornado", count: 1 },
        { kind: "u_turn", label: "U-turns", count: 2 },
        { kind: "bounce_back", label: "Bounce backs", count: 14 },
      ],
    });
    expect(lines.find((line) => line.label === "Moments")?.value).toBe(
      "14 Bounce backs · 2 U-turns",
    );
  });

  it("keeps two of a Circle's records, the busiest day before the closest finish", () => {
    expect(circlePictureLines(circleYear)).toEqual([
      { label: "Best round", value: "Ana, +50" },
      { label: "Busiest day", value: "Dec 24, 2 games" },
    ]);
    expect(circlePictureLines({ ...circleYear, busiestDay: null })[1]).toEqual({
      label: "Closest finish",
      value: "Ben, by 26 points",
    });
  });

  it("draws a player's year with Blitzer's address", () => {
    render(<PlayerYearPicture year={playerYear} final={false} />);
    expect(screen.getByText("Ana's 2026")).toBeInTheDocument();
    expect(screen.getByText("in Dutch Blitz, so far")).toBeInTheDocument();
    expect(screen.getByText("+44")).toBeInTheDocument();
    expect(screen.getByText("blitzer.fun")).toBeInTheDocument();
  });

  it("draws a Circle's year with its standings", () => {
    render(<CircleYearPicture year={circleYear} circleName="The Wicketts" final />);
    expect(screen.getByText("The Wicketts' 2026")).toBeInTheDocument();
    expect(screen.getByText("in Dutch Blitz")).toBeInTheDocument();
    expect(screen.getAllByText("1 win")).toHaveLength(3);
    expect(screen.getByText("Dec 24, 2 games")).toBeInTheDocument();
  });
});
