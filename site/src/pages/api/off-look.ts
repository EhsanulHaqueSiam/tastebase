import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { offLookCounts } from "../../lib/auth-data.ts";

// GET /api/off-look -> [{item, look, users}]: how many users marked a library or part wrong for a look, most first.
// Counts only, never who.
export const GET: APIRoute = async () =>
  Response.json(await offLookCounts(env.DB), { headers: { "cache-control": "public, max-age=3600" } });
