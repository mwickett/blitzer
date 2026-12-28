import {
  circleGameSchema,
  dashboardLayoutSchema,
  gameNoteSchema,
  gameTagSchema,
  pickupGameSchema,
  scoreWriteSchema,
  storyPromptSchema,
  submittedScoresSchema,
  winThresholdSchema,
} from "../validation/submissions";

/** What a rejected submission tells the player, or null when it is accepted. */
function problem(result: { success: boolean; error?: { issues: { message: string }[] } }) {
  return result.success ? null : result.error!.issues[0].message;
}

describe("a submitted round", () => {
  const blitzed = { userId: "ann", blitzPileRemaining: 0, totalCardsPlayed: 20 };
  const stuck = { userId: "bea", blitzPileRemaining: 4, totalCardsPlayed: 12 };
  const check = (scores: unknown) => problem(submittedScoresSchema.safeParse(scores));

  it("accepts cards for everyone, or a typed total for everyone", () => {
    expect(check([blitzed, stuck])).toBeNull();
    expect(check([{ userId: "ann", typedScore: 20 }, { guestId: "gran", typedScore: -20 }])).toBeNull();
  });

  it("rejects a mix of cards and typed totals", () => {
    expect(check([blitzed, { userId: "bea", typedScore: 4 }])).toBe(
      "Enter every player's round the same way.",
    );
  });

  it.each([
    ["cards without a Blitz pile", { userId: "bea", totalCardsPlayed: 12 }],
    ["a Blitz pile without cards", { userId: "bea", blitzPileRemaining: 4 }],
    ["nothing", { userId: "bea" }],
    ["cards and a total", { ...stuck, typedScore: 4 }],
    ["a Blitz pile and a total", { userId: "bea", blitzPileRemaining: 4, typedScore: 4 }],
  ])("rejects a score with %s", (_, score) => {
    expect(check([blitzed, score])).toBe(
      "Each score needs Blitz left and cards played, or a round total.",
    );
  });

  it.each([
    ["nobody", { blitzPileRemaining: 4, totalCardsPlayed: 12 }],
    ["both a player and a guest", { ...stuck, guestId: "gran" }],
  ])("rejects a score that belongs to %s", (_, score) => {
    expect(check([blitzed, score])).toBe("Each score must identify exactly one player or guest.");
  });

  it("rejects two scores for one player, but not a player and guest sharing an id", () => {
    expect(check([blitzed, { ...stuck, userId: "ann" }])).toBe("Each player must have exactly one score.");
    expect(check([blitzed, { guestId: "ann", blitzPileRemaining: 4, totalCardsPlayed: 12 }])).toBeNull();
  });

  it("passes on the reason when the round breaks a game rule", () => {
    expect(check([stuck, { ...stuck, userId: "cal" }])).toMatch(/must blitz/);
    expect(check([{ ...blitzed, totalCardsPlayed: 3 }, stuck])).toMatch(/at least 4 cards/);
  });

  it.each([
    [{ blitzPileRemaining: 10, totalCardsPlayed: 0 }, true],
    [{ blitzPileRemaining: 11, totalCardsPlayed: 0 }, false],
    [{ blitzPileRemaining: -1, totalCardsPlayed: 0 }, false],
    [{ blitzPileRemaining: 0, totalCardsPlayed: 40 }, true],
    [{ blitzPileRemaining: 0, totalCardsPlayed: 41 }, false],
    [{ blitzPileRemaining: 1, totalCardsPlayed: -1 }, false],
    [{ blitzPileRemaining: 1.5, totalCardsPlayed: 8 }, false],
  ])("limits a hand to what the deck allows: %p is allowed %p", (hand, allowed) => {
    expect(check([blitzed, { userId: "bea", ...hand }]) === null).toBe(allowed);
  });

  it.each([[-20, true], [-21, false], [40, true], [41, false], [3.5, false]])(
    "limits a typed total: %p is allowed %p",
    (typedScore, allowed) => {
      expect(check([{ userId: "ann", typedScore: 10 }, { userId: "bea", typedScore }]) === null).toBe(allowed);
    },
  );

  it.each([[1, false], [2, true], [8, true], [9, false]])("seats %p players: %p", (count, allowed) => {
    const scores = Array.from({ length: count }, (_, seat) => ({ userId: `p${seat}`, typedScore: seat }));
    expect(check(scores) === null).toBe(allowed);
  });
});

describe("saving a round", () => {
  const scores = [{ userId: "ann", typedScore: 10 }, { userId: "bea", typedScore: 5 }];
  const accepts = (write: object) => scoreWriteSchema.safeParse({ gameId: "g1", scores, ...write }).success;

  it("numbers new rounds from 1", () => {
    expect(accepts({ kind: "create", roundNumber: 1 })).toBe(true);
    expect(accepts({ kind: "create", roundNumber: 0 })).toBe(false);
  });

  it("needs the round and the revision it is correcting", () => {
    expect(accepts({ kind: "edit", roundId: "r1", expectedRevision: 0 })).toBe(true);
    expect(accepts({ kind: "edit", roundId: "r1" })).toBe(false);
    expect(accepts({ kind: "edit", roundId: "r1", expectedRevision: -1 })).toBe(false);
    expect(accepts({ kind: "edit", roundId: "", expectedRevision: 0 })).toBe(false);
  });
});

describe("a new Circle game", () => {
  const ann = { id: "ann" };
  const check = (users: unknown[], rest = {}) => problem(circleGameSchema.safeParse({ users, ...rest }));

  it("needs 2 to 8 different players", () => {
    const table = (count: number) => Array.from({ length: count }, (_, seat) => ({ id: `p${seat}` }));
    expect(check(table(1))).toBe("A game needs at least 2 players.");
    expect(check(table(2))).toBeNull();
    expect(check(table(8))).toBeNull();
    expect(check(table(9))).toBe("A game seats up to 8 players.");
    expect(check([ann, ann])).toBe("Each player can only be included once.");
  });

  it("needs a name for a new guest but not for a returning one", () => {
    const guest = { id: "g1", isGuest: true };
    expect(check([ann, { ...guest, username: "Gran" }])).toBeNull();
    expect(check([ann, { ...guest, username: "   " }])).toBe("Guest names must contain 1–50 characters.");
    expect(check([ann, { ...guest, username: "x".repeat(51) }])).toBe(
      "Guest names must contain 1–50 characters.",
    );
    expect(check([ann, guest])).toBe("Guest names must contain 1–50 characters.");
    expect(check([ann, { ...guest, returningGuest: true }])).toBeNull();
    expect(check([ann, { id: "bea", returningGuest: true }])).toBe("Only guests can return as guests.");
  });

  it.each([["#356F9f", true], ["356f9f", false], ["#356f9", false], ["#356f9f0", false], ["#35zz9f", false], ["x#356f9f", false]])(
    "takes a six-digit hex colour: %p is allowed %p",
    (accentColor, allowed) => {
      expect(check([ann, { id: "bea", accentColor }]) === null).toBe(allowed);
    },
  );
});

describe("game settings and text", () => {
  it.each([[24, false], [25, true], [200, true], [201, false], [75.5, false]])(
    "plays to between 25 and 200 points: %p is allowed %p",
    (points, allowed) => {
      expect(winThresholdSchema.safeParse(points).success).toBe(allowed);
    },
  );

  it("starts a pickup game to 75 with no guests unless told otherwise", () => {
    expect(pickupGameSchema.parse({})).toEqual({ winThreshold: 75, guestNames: [] });
  });

  it("leaves the host a seat in a pickup game and trims guest names", () => {
    const names = (count: number) => Array.from({ length: count }, (_, seat) => ` Guest ${seat} `);
    expect(pickupGameSchema.parse({ guestNames: names(7) }).guestNames[0]).toBe("Guest 0");
    expect(pickupGameSchema.safeParse({ guestNames: names(8) }).success).toBe(false);
    expect(pickupGameSchema.safeParse({ guestNames: ["  "] }).success).toBe(false);
  });

  it.each([
    ["note", gameNoteSchema, 280],
    ["tag", gameTagSchema, 24],
    ["story style", storyPromptSchema, 280],
  ])("trims a %s, clears a blank one and caps its length", (_, schema, limit) => {
    expect(schema.parse("  snowed in  ")).toBe("snowed in");
    expect(schema.parse("   ")).toBeNull();
    expect(schema.safeParse("x".repeat(limit)).success).toBe(true);
    expect(schema.safeParse("x".repeat(limit + 1)).success).toBe(false);
  });

  it("collapses the spaces inside a tag, so two spellings stay one tag", () => {
    expect(gameTagSchema.parse("cottage \t  weekend")).toBe("cottage weekend");
  });

  it("limits the size of a saved dashboard layout", () => {
    expect(dashboardLayoutSchema.safeParse(null).success).toBe(true);
    expect(dashboardLayoutSchema.safeParse({ order: ["rivals"], hidden: [] }).success).toBe(true);
    expect(dashboardLayoutSchema.safeParse({ order: ["x".repeat(41)], hidden: [] }).success).toBe(false);
    expect(dashboardLayoutSchema.safeParse({ order: Array(51).fill("x"), hidden: [] }).success).toBe(false);
  });
});
