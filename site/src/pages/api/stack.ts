import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { stack } from "../../../../src/stack.ts";
import { tasteForUser } from "../../lib/auth-data.ts";
import { json, sessionUser } from "../../lib/auth.ts";
import { aesthetics, getLibraries } from "../../lib/server.ts";

// GET /api/stack -> [{kind, label, pick, others, kits}]: what the user's agent installs for each job, from the engine it asks.
export const GET: APIRoute = async ({ request }) => {
  const user = await sessionUser(request);
  if (!user) return json({ error: "Sign in first." }, 401);
  const [libs, taste] = await Promise.all([getLibraries(), tasteForUser(env.DB, user.id)]);
  return json(stack(libs, aesthetics, taste));
};
