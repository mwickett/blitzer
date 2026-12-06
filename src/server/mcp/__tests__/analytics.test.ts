import { describeMcpClient, describeMcpTarget } from "../analytics";

describe("describeMcpClient", () => {
  it("recognises Claude and ChatGPT from the handshake or the User-Agent", () => {
    expect(describeMcpClient({ clientInfoName: "claude-ai" })).toEqual({
      client: "claude",
      client_name: "claude-ai",
    });
    expect(describeMcpClient({ userAgent: "openai-mcp/1.0.0" })).toEqual({
      client: "chatgpt",
      client_name: "openai-mcp/1.0.0",
    });
    expect(describeMcpClient({ userAgent: "Claude-User (claude.ai)" }).client).toBe("claude");
  });

  it("keeps only a short product token from anything else", () => {
    expect(
      describeMcpClient({ userAgent: "node-fetch/3.0 (+https://example.com) extra" }),
    ).toEqual({ client: "other", client_name: "node-fetch/3.0" });
    expect(describeMcpClient({})).toEqual({ client: "unknown", client_name: null });
  });
});

describe("describeMcpTarget", () => {
  it("takes the game and round from the input, or the game from the result", () => {
    expect(describeMcpTarget({ game_id: "g1", round_number: 3 }, undefined)).toEqual({
      game_id: "g1",
      round_number: 3,
    });
    expect(describeMcpTarget({ players: ["a"] }, { game_id: "g2" })).toEqual({ game_id: "g2" });
    expect(describeMcpTarget({}, null)).toEqual({});
  });
});
