import { playerMarkLabels } from "../scoring/playerMarks";

describe("playerMarkLabels", () => {
  it("keeps single initials when they are already unique", () => {
    expect(playerMarkLabels(["mike", "Anna", "Zoë"])).toEqual(["M", "A", "Z"]);
  });

  it("adds a second letter for players who share an initial", () => {
    expect(playerMarkLabels(["Mike", "Mary", "Anna"])).toEqual([
      "Mi",
      "Ma",
      "A",
    ]);
  });

  it("prefers the next word's initial", () => {
    expect(playerMarkLabels(["Mike W", "Mike S"])).toEqual(["MW", "MS"]);
  });

  it("finds another letter when the next one is taken", () => {
    expect(playerMarkLabels(["Mike", "Mika", "Mike"])).toEqual([
      "Mi",
      "Mk",
      "Me",
    ]);
  });

  it("numbers players when letters run out", () => {
    expect(playerMarkLabels(["M", "M."])).toEqual(["M1", "M2"]);
  });

  it("gives every player of an 8-player game a different card", () => {
    const labels = playerMarkLabels([
      "Sam", "Sara", "Steve", "Sue", "Sophie", "Sid", "Stan", "Sky",
    ]);
    expect(new Set(labels).size).toBe(8);
  });

  it("gives blank names no mark, so they don't count up", () => {
    expect(playerMarkLabels(["", ""])).toEqual(["", ""]);
    expect(playerMarkLabels(["Ana", "", " "])).toEqual(["A", "", ""]);
  });
});
