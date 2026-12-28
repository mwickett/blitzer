import { looksLikeHost } from "../similarName";

describe("looksLikeHost", () => {
  it.each([
    ["Sam", ["samk88"]],
    ["SAM", ["sam"]],
    ["Sam K", ["sam"]],
    ["Zoé", ["zoe.r"]],
    ["Robin", ["blitzfan", "Robin"]],
    ["Robin Hale", ["blitzfan", null, "Robin Hale"]],
  ])("matches %p against %p", (guest, host) => {
    expect(looksLikeHost(guest, host)).toBe(true);
  });

  it.each([
    ["S", ["samk88"]],
    ["", ["samk88"]],
    ["Samantha", ["sam"]],
    ["Ana", ["samk88"]],
    ["Sam", [null, undefined, ""]],
  ])("leaves %p alone against %p", (guest, host) => {
    expect(looksLikeHost(guest, host)).toBe(false);
  });
});
