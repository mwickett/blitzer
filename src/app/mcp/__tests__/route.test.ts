import { generateKeyPairSync } from "node:crypto";
import { SignJWT, importPKCS8 } from "jose";

// Fake Clerk instance for these tests only: not real keys.
const RESOURCE = "https://www.blitzer.fun/mcp";
const API_URL = "https://api.clerk.test";
const FRONTEND_API = "clerk.blitzer.fun";
const USER_ID = "user_2abcdefghijklmnopqrstuvwxyz".slice(0, 32);
const CLIENT_ID = "oauth_client_test";

process.env.MCP_RESOURCE_URL = RESOURCE;
process.env.CLERK_SECRET_KEY = "sk_test_fake_for_jest";
process.env.CLERK_API_URL = API_URL;
process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = `pk_test_${Buffer.from(
  `${FRONTEND_API}$`,
).toString("base64")}`;

const { publicKey, privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

jest.mock("@clerk/nextjs/server", () => {
  const { createClerkClient } = jest.requireActual("@clerk/backend");
  const client = createClerkClient({
    secretKey: "sk_test_fake_for_jest",
    apiUrl: "https://api.clerk.test",
    publishableKey: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
    jwtKey: publicKey,
  });
  return { clerkClient: async () => client };
});

const capture = jest.fn();
jest.mock("@/app/posthog", () => ({
  __esModule: true,
  default: () => ({ capture }),
}));

const listCirclesMock = jest.fn();
jest.mock("@/server/mcp/tools", () => {
  class ToolError extends Error {}
  return {
    ToolError,
    resolveMcpCaller: jest.fn(async (clerkUserId: string) => ({
      clerkUserId,
      user: { id: "u1", username: "mike" },
      circles: [{ id: "org_1", name: "Family" }],
      posthog: {},
    })),
    listCircles: (...args: unknown[]) => listCirclesMock(...args),
  };
});

// Fake Clerk Backend API: opaque OAuth token verification and the MCP
// analytics ingest endpoint.
type OpaqueToken = { aud: string[]; expired?: boolean; subject?: string };
const opaqueTokens: Record<string, OpaqueToken> = {
  oat_good: { aud: [RESOURCE] },
  oat_other_resource: { aud: ["https://other.example/mcp"] },
  oat_expired: { aud: [RESOURCE], expired: true },
};
const reports: { events: { [key: string]: unknown }[] }[] = [];
const verifyCalls: string[] = [];

function clerkApiError(status: number, message: string) {
  return new Response(
    JSON.stringify({ errors: [{ code: "not_found", message, long_message: message }] }),
    { status, headers: { "content-type": "application/json" } },
  );
}

// Clerk's reporter batches events and sends them on its own timer. Fake that
// timer, and send what each test queued before the next one starts.
beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ["nextTick", "queueMicrotask", "setImmediate"] });
});
afterEach(async () => {
  await jest.runOnlyPendingTimersAsync();
});

const realFetch = global.fetch;
beforeAll(() => {
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const path = url.pathname.replace(/^\/v1\//, "/");
    const body = init?.body ?? (input instanceof Request ? await input.text() : undefined);
    if (url.origin !== API_URL) throw new Error(`unexpected fetch ${url}`);
    if (path === "/oauth_applications/access_tokens/verify") {
      const { access_token } = JSON.parse(String(body));
      verifyCalls.push(access_token);
      const token = opaqueTokens[access_token];
      // Clerk answers expired or unknown tokens with a 404.
      if (!token || token.expired) return clerkApiError(404, "OAuth token not found");
      const now = Date.now();
      return Response.json({
        object: "clerk_idp_oauth_access_token",
        id: "oat_id_1",
        client_id: CLIENT_ID,
        type: "oauth_token",
        subject: token.subject ?? USER_ID,
        scopes: ["profile"],
        revoked: false,
        revocation_reason: null,
        expired: false,
        expiration: now + 60_000,
        created_at: now,
        updated_at: now,
        aud: token.aud,
      });
    }
    if (path === "/mcp_events") {
      reports.push(JSON.parse(String(body)));
      return new Response(null, { status: 202 });
    }
    throw new Error(`unexpected Clerk API call ${url.pathname}`);
  }) as typeof fetch;
});
afterAll(() => {
  global.fetch = realFetch;
});

beforeEach(() => {
  listCirclesMock.mockReset();
  listCirclesMock.mockResolvedValue([{ circle_id: "org_1", name: "Family", members: [] }]);
  capture.mockClear();
  verifyCalls.length = 0;
});

async function signOAuthJwt(claims: Record<string, unknown>, typ = "at+jwt") {
  const key = await importPKCS8(privateKey, "RS256");
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({
    client_id: CLIENT_ID,
    scp: ["profile"],
    jti: "oat_jwt_1",
    iss: `https://${FRONTEND_API}`,
    sub: USER_ID,
    iat: now - 900,
    exp: now + 600,
    ...claims,
  })
    .setProtectedHeader({ alg: "RS256", typ, kid: "ins_test" })
    .sign(key);
}

function mcpRequest(token: string | undefined, body: unknown) {
  return new Request(RESOURCE, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-06-18",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

let nextId = 1;
function callTool(token: string | undefined, name = "list_circles") {
  return mcpRequest(token, {
    jsonrpc: "2.0",
    id: nextId++,
    method: "tools/call",
    params: { name, arguments: {} },
  });
}

/** Reads a JSON-RPC response from a JSON or single-event SSE body. */
async function rpcResult(response: Response) {
  const text = await response.text();
  const json = text.startsWith("{")
    ? text
    : text
        .split("\n")
        .filter((line) => line.startsWith("data: "))
        .map((line) => line.slice(6))
        .join("");
  return JSON.parse(json);
}

function expectChallenge(response: Response) {
  expect(response.status).toBe(401);
  const challenge = response.headers.get("www-authenticate") ?? "";
  expect(challenge).toMatch(/^Bearer /);
  expect(challenge).toContain(
    'resource_metadata="https://www.blitzer.fun/.well-known/oauth-protected-resource/mcp"',
  );
  // Browser clients read the challenge through CORS.
  expect(response.headers.get("access-control-expose-headers")).toContain(
    "WWW-Authenticate",
  );
}

async function loadRoute() {
  return import("../route");
}

describe("protected resource metadata", () => {
  it("advertises the exact MCP resource and Clerk as its authorization server", async () => {
    const { GET } = await import(
      "../../.well-known/oauth-protected-resource/mcp/route"
    );
    const response = await GET(
      new Request("https://www.blitzer.fun/.well-known/oauth-protected-resource/mcp"),
    );
    expect(response.status).toBe(200);
    const metadata = await response.json();
    expect(metadata.resource).toBe(RESOURCE);
    expect(metadata.authorization_servers).toEqual([`https://${FRONTEND_API}`]);
    expect(metadata.scopes_supported).toContain("profile");
    expect(metadata.resource_name).toBe("Blitzer");
  });
});

describe("MCP route authentication", () => {
  it("challenges a request without a token", async () => {
    const { POST } = await loadRoute();
    expectChallenge(await POST(callTool(undefined)));
    expect(listCirclesMock).not.toHaveBeenCalled();
  });

  it("rejects an expired token", async () => {
    const { POST } = await loadRoute();
    expectChallenge(await POST(callTool("oat_expired")));
    expect(verifyCalls).toContain("oat_expired");
    expect(listCirclesMock).not.toHaveBeenCalled();
  });

  it("rejects a token issued for another resource", async () => {
    const { POST } = await loadRoute();
    expectChallenge(await POST(callTool("oat_other_resource")));
    expect(listCirclesMock).not.toHaveBeenCalled();
  });

  it("rejects an unknown opaque token", async () => {
    const { POST } = await loadRoute();
    expectChallenge(await POST(callTool("oat_never_issued")));
  });

  it("rejects an expired OAuth JWT", async () => {
    const { POST } = await loadRoute();
    const now = Math.floor(Date.now() / 1000);
    const token = await signOAuthJwt({ aud: RESOURCE, exp: now - 120 });
    expectChallenge(await POST(callTool(token)));
  });

  it("rejects an OAuth JWT for another audience", async () => {
    const { POST } = await loadRoute();
    const token = await signOAuthJwt({ aud: "https://other.example/mcp" });
    expectChallenge(await POST(callTool(token)));
  });

  it("rejects an OAuth JWT signed by someone else", async () => {
    const { POST } = await loadRoute();
    const other = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
      publicKeyEncoding: { type: "spki", format: "pem" },
    });
    const key = await importPKCS8(other.privateKey, "RS256");
    const token = await new SignJWT({ aud: RESOURCE, client_id: CLIENT_ID })
      .setProtectedHeader({ alg: "RS256", typ: "at+jwt" })
      .setIssuer(`https://${FRONTEND_API}`)
      .setSubject(USER_ID)
      .setIssuedAt()
      .setExpirationTime("10m")
      .sign(key);
    expectChallenge(await POST(callTool(token)));
  });

  it("rejects a Clerk session token used as an access token", async () => {
    const { POST } = await loadRoute();
    // Session tokens are plain JWTs from the same instance key, with no at+jwt type.
    const token = await signOAuthJwt({ aud: RESOURCE, sid: "sess_1" }, "JWT");
    expectChallenge(await POST(callTool(token)));
    expect(listCirclesMock).not.toHaveBeenCalled();
  });

  it("answers a tool call with a valid opaque token as that player", async () => {
    const { POST } = await loadRoute();
    const response = await POST(callTool("oat_good"));
    expect(response.status).toBe(200);
    const message = await rpcResult(response);
    expect(message.result.isError).toBeUndefined();
    expect(JSON.parse(message.result.content[0].text)).toEqual([
      { circle_id: "org_1", name: "Family", members: [] },
    ]);
    expect(listCirclesMock).toHaveBeenCalledWith(
      expect.objectContaining({ clerkUserId: USER_ID }),
    );
    // The existing PostHog tool event still fires.
    expect(capture).toHaveBeenCalledWith(
      expect.objectContaining({
        distinctId: USER_ID,
        event: "mcp_tool_called",
        properties: expect.objectContaining({ tool: "list_circles", ok: true }),
      }),
    );
  });

  it("answers a tool call with a valid OAuth JWT", async () => {
    const { POST } = await loadRoute();
    const token = await signOAuthJwt({ aud: RESOURCE });
    const response = await POST(callTool(token));
    expect(response.status).toBe(200);
    const message = await rpcResult(response);
    expect(message.result.isError).toBeUndefined();
    expect(listCirclesMock).toHaveBeenCalledTimes(1);
  });

  it("serves repeated and concurrent calls, each on its own server", async () => {
    const { POST } = await loadRoute();
    for (let i = 0; i < 3; i++) {
      const response = await POST(callTool("oat_good"));
      expect(response.status).toBe(200);
      expect((await rpcResult(response)).result.isError).toBeUndefined();
    }
    const concurrent = await Promise.all(
      Array.from({ length: 8 }, () => POST(callTool("oat_good"))),
    );
    const messages = await Promise.all(concurrent.map(rpcResult));
    for (const [i, response] of concurrent.entries()) {
      expect(response.status).toBe(200);
      expect(messages[i].result.isError).toBeUndefined();
    }
    const ids = messages.map((m) => m.id);
    expect(new Set(ids).size).toBe(8);
    expect(listCirclesMock).toHaveBeenCalledTimes(11);
  });

  it("lists the Blitzer tools", async () => {
    const { POST } = await loadRoute();
    const response = await POST(
      mcpRequest("oat_good", { jsonrpc: "2.0", id: nextId++, method: "tools/list" }),
    );
    const names = (await rpcResult(response)).result.tools.map(
      (tool: { name: string }) => tool.name,
    );
    expect(names).toEqual(
      expect.arrayContaining([
        "list_circles",
        "start_game",
        "get_game",
        "record_round",
        "correct_round",
        "get_year_in_blitz",
      ]),
    );
  });

  it("doesn't offer live tool changes, and ends a listen stream at once", async () => {
    const { POST } = await loadRoute();
    const version = "2026-07-28";
    const modernRequest = (method: string, params: object = {}) => {
      const request = mcpRequest("oat_good", {
        jsonrpc: "2.0",
        id: nextId++,
        method,
        params: {
          ...params,
          _meta: {
            "io.modelcontextprotocol/protocolVersion": version,
            "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" },
            "io.modelcontextprotocol/clientCapabilities": {},
          },
        },
      });
      request.headers.set("mcp-protocol-version", version);
      request.headers.set("mcp-method", method);
      return request;
    };
    const discovered = await rpcResult(await POST(modernRequest("server/discover")));
    // All of them: a prompt or resource added later would bring back the SDK's
    // listChanged default, and the idle streams with it.
    expect(discovered.result.capabilities).toEqual({
      tools: { listChanged: false },
    });

    const stream = await POST(
      modernRequest("subscriptions/listen", {
        notifications: { toolsListChanged: true },
      }),
    );
    expect(stream.status).toBe(200);
    // Reading to the end only resolves because the server closes the stream.
    expect(await stream.text()).toContain('"resultType":"complete"');
  });

  it("answers the CORS preflight", async () => {
    const { OPTIONS } = await loadRoute();
    const response = OPTIONS();
    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-headers")).toContain(
      "Authorization",
    );
  });
});

describe("Clerk MCP analytics", () => {
  it("reports tool calls and auth failures without arguments or results", async () => {
    const { POST } = await loadRoute();
    reports.length = 0;
    await (await POST(callTool("oat_good"))).text();
    await POST(callTool(undefined));
    await jest.runOnlyPendingTimersAsync();
    const events = reports.flatMap((report) => report.events);
    const toolCall = events.find((event) => event.tool_name === "list_circles");
    expect(toolCall).toEqual(
      expect.objectContaining({ tool_name: "list_circles", user_id: USER_ID }),
    );
    expect(events).toContainEqual(
      expect.objectContaining({ type: "auth_failure", reason: "missing_token", http_status: 401 }),
    );
    const sent = JSON.stringify(reports);
    expect(sent).not.toContain("Family");
    expect(sent).not.toContain("oat_good");
  });
});
