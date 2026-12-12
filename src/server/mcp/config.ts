import type { McpAuthOptions } from "@clerk/mcp-tools/next";
import { SITE_URL } from "@/lib/siteMetadata";

/**
 * The exact URL MCP clients connect to. Clerk checks each OAuth token's
 * audience against it, and the protected resource metadata advertises it, so
 * it must match the URL registered under Agents > MCP servers in Clerk.
 */
export function mcpResourceUrl(env: NodeJS.ProcessEnv = process.env) {
  if (env.MCP_RESOURCE_URL) return env.MCP_RESOURCE_URL;
  return new URL("/mcp", env.NEXT_PUBLIC_APP_URL || SITE_URL).toString();
}

/**
 * Shared by the MCP route and its protected resource metadata route. The
 * metadata route ignores `reporting`.
 */
export const mcpAuthOptions = {
  resourceUrl: mcpResourceUrl(),
  requiredScopes: ["profile"],
  // Every tool acts as a player, so nothing is listed or called without a token.
  discoverable: false,
  // Reports tool calls (name, outcome, duration; never arguments or results)
  // and auth failures to Clerk's MCP analytics, using CLERK_SECRET_KEY.
  reporting: true,
} satisfies McpAuthOptions;
