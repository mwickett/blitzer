/**
 * Which assistant is calling, for analytics. MCP clients name themselves in
 * the initialize handshake (clientInfo) and in their User-Agent; neither is
 * personal data, and only a short product token is kept.
 */
export type McpClientFamily = "claude" | "chatgpt" | "other" | "unknown";

const PRODUCT_TOKEN = /^[\w.@/-]{1,60}/;

export function describeMcpClient({
  clientInfoName,
  userAgent,
}: {
  clientInfoName?: string | null;
  userAgent?: string | null;
}): { client: McpClientFamily; client_name: string | null } {
  const raw = clientInfoName?.trim() || userAgent?.trim() || "";
  const name = raw.match(PRODUCT_TOKEN)?.[0] ?? null;
  const haystack = `${clientInfoName ?? ""} ${userAgent ?? ""}`;
  const client: McpClientFamily = /claude|anthropic/i.test(haystack)
    ? "claude"
    : /openai|chatgpt/i.test(haystack)
      ? "chatgpt"
      : haystack.trim()
        ? "other"
        : "unknown";
  return { client, client_name: name };
}

/** The game and round a tool call was about, from its input or result. */
export function describeMcpTarget(input: unknown, result: unknown) {
  const read = (value: unknown, key: string) =>
    value && typeof value === "object" && key in value
      ? (value as Record<string, unknown>)[key]
      : undefined;
  const gameId = read(input, "game_id") ?? read(result, "game_id");
  const roundNumber = read(input, "round_number");
  return {
    ...(typeof gameId === "string" ? { game_id: gameId } : {}),
    ...(typeof roundNumber === "number" ? { round_number: roundNumber } : {}),
  };
}
