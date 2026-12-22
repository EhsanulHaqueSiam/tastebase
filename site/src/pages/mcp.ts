// Hosted MCP endpoint: `claude mcp add --transport http tastebase https://<host>/mcp`.
// Stateless Streamable HTTP: a fresh server per request, JSON responses, no sessions to store. A signed-in user's agent
// key (Authorization: Bearer, never the URL, which lands in logs and history) brings their taste: what they hid is never offered, what they hearted leads a
// close call, and the `taste` tool saves to it. One D1 read per keyed request; without a key, answers are the same for everyone.
import type { APIRoute } from "astro";
import { env, waitUntil } from "cloudflare:workers";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createServer } from "../../../src/mcp.ts";
import type { Answer, TasteAction } from "../../../src/taste.ts";
import pkg from "../../../package.json" with { type: "json" };
import { logActivity, saveTaste } from "../lib/auth-data.ts";
import { keyTaste } from "../lib/auth.ts";
import { aesthetics, getLibraries } from "../lib/server.ts";

export const ALL: APIRoute = async ({ request }) => {
  // No server-initiated stream in stateless mode; the spec answers GET with 405.
  if (request.method === "GET") return new Response(null, { status: 405, headers: { allow: "POST" } });
  const owner = await keyTaste(request);
  // A wrong or signed-out key says so, rather than quietly answering without the user's taste.
  if (owner === null) return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Unknown tastebase agent key. Run tastebase login again, or make a new key in your account." } }, { status: 401 });
  const taste = owner && {
    ...owner,
    save: (id: string, action: TasteAction, look?: string, reason?: string) => saveTaste(env.DB, owner.userId, id, action, look, owner.agent, reason),
    // After the answer is sent, so keeping it never slows the agent; losing one entry is fine.
    ...(owner.keepsLog && { log: (a: Answer) => waitUntil(logActivity(env.DB, owner.userId, owner.agent, a).catch((e: Error) => console.error("activity:", e.message))) }),
  };
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  // One data point per library used: its id only, nothing about the caller or the query. Writes are not subrequests.
  const onUse = (id: string) => env.USAGE?.writeDataPoint({ blobs: [id], indexes: [id] });
  await createServer(await getLibraries(), aesthetics, pkg.version, onUse, taste).connect(transport);
  return transport.handleRequest(request);
};
