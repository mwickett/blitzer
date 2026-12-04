import {
  metadataCorsHandler,
  protectedResourceMetadataHandler,
} from "@clerk/mcp-tools/next";
import { mcpAuthOptions } from "@/server/mcp/config";

const handler = protectedResourceMetadataHandler({
  ...mcpAuthOptions,
  properties: { resource_name: "Blitzer" },
});
// Answers the CORS preflight of browser-based MCP clients.
const corsHandler = metadataCorsHandler();

export { handler as GET, corsHandler as OPTIONS };
