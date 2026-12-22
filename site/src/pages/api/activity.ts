import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { listActivity, setLog } from "../../lib/auth-data.ts";
import { json, sessionUser, signedIn } from "../../lib/auth.ts";

// GET /api/activity -> what the user's agents asked and were offered in the last 30 days, kept only while they want it.
export const GET: APIRoute = async ({ request }) => {
  const user = await sessionUser(request);
  return user ? json(await listActivity(env.DB, user.id)) : json({ error: "Sign in first." }, 401);
};

// POST /api/activity {on}: starts keeping answers, or stops and deletes the ones kept.
export const POST = signedIn(async (user, b) => {
  if (typeof b?.on !== "boolean") return json({ error: "Send {on}." }, 400);
  await setLog(env.DB, user.id, b.on);
  return json({ ok: true });
});
