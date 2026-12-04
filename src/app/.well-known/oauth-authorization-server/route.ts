import {
  authorizationServerMetadataHandler,
  metadataCorsHandler,
} from "@clerk/mcp-tools/next";

// Older MCP clients look for the authorization server on the resource's own
// origin; this relays Clerk's metadata.
const handler = authorizationServerMetadataHandler();
const corsHandler = metadataCorsHandler();

export { handler as GET, corsHandler as OPTIONS };
