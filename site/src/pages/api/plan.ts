import type { APIRoute } from "astro";
import { json, agentAccess } from "../../lib/auth.ts";
import { aesthetics, getLibraries, planJson } from "../../lib/server.ts";

// GET /api/plan?brief=...&look=<id> -> the same stack the MCP `plan` tool returns, as JSON for the site. With an agent key
// (Authorization: Bearer), the key owner's taste applies, as it does in `plan`.
export const GET: APIRoute = async ({ url, request }) => {
  const brief = url.searchParams.get("brief")?.slice(0, 500) ?? "";
  const look = aesthetics.find((a) => a.id === url.searchParams.get("look"))?.id;
  const access = await agentAccess(request);
  if (access.kind === "invalid") return json({ error: "Unknown tastebase agent key." }, 401);
  const body = planJson(await getLibraries(), brief, look, access.owner);
  return access.kind === "authenticated" ? json(body) : Response.json(body, { headers: { "cache-control": "public, max-age=300", vary: "authorization" } });
};
