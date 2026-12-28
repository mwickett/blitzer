import { clerkInstrumentHandler } from "@clerk/mcp-tools/next";
import { createMcpHandler } from "mcp-handler";
import { mcpAuthOptions } from "@/server/mcp/config";
import { MCP_INSTRUCTIONS, registerBlitzerTools } from "@/server/mcp/server";

// Prisma and Clerk's backend client need Node.
export const runtime = "nodejs";

const handler = createMcpHandler(registerBlitzerTools, {
  serverInfo: { name: "blitzer", version: "1.0.0" },
  instructions: MCP_INSTRUCTIONS,
  // The tool list only changes with a deploy. Advertising live changes (the
  // SDK default) makes clients hold a subscriptions/listen stream open until
  // Vercel times the function out.
  capabilities: { tools: { listChanged: false } },
});

// Verifies each Clerk OAuth access token (issuer, expiry and this endpoint as
// audience) and reports tool calls to Clerk's MCP analytics.
const authHandler = clerkInstrumentHandler(handler, mcpAuthOptions);

// Browser-based clients such as MCP Inspector need to read the 401 challenge.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization, Content-Type, Mcp-Protocol-Version, Mcp-Method, Mcp-Name, Mcp-Session-Id",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id",
};

async function corsAuthHandler(req: Request) {
  const response = await authHandler(req);
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(corsHeaders))
    headers.set(name, value);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function preflight() {
  return new Response(null, { status: 204, headers: corsHeaders });
}

export {
  corsAuthHandler as GET,
  corsAuthHandler as POST,
  corsAuthHandler as DELETE,
  preflight as OPTIONS,
};
