import { breakTie } from "../scoring/tiebreak";

describe("breakTie", () => {
  it("returns the player with fewest blitz cards remaining", () => {
    const candidates = [
      { playerId: "a", blitzPileRemaining: 5 },
      { playerId: "b", blitzPileRemaining: 2 },
      { playerId: "c", blitzPileRemaining: 7 },
    ];
    expect(breakTie(candidates)).toBe("b");
  });

  it("returns the first player when all have equal remaining", () => {
    const candidates = [
      { playerId: "a", blitzPileRemaining: 3 },
      { playerId: "b", blitzPileRemaining: 3 },
    ];
    expect(breakTie(candidates)).toBe("a");
  });

  it("returns the single candidate when only one", () => {
    const candidates = [{ playerId: "a", blitzPileRemaining: 10 }];
    expect(breakTie(candidates)).toBe("a");
  });

  it("uses default of 10 when blitzPileRemaining is null", () => {
    const candidates = [
      { playerId: "a", blitzPileRemaining: null },
      { playerId: "b", blitzPileRemaining: 5 },
    ];
    expect(breakTie(candidates as any)).toBe("b");
  });
});
