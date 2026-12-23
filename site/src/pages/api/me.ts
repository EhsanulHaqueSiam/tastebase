import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { isAdmin, loadAccount } from "../../lib/auth-data.ts";
import { deleteAccount, json, sessionUser, signedIn, signInWith } from "../../lib/auth.ts";
import { allListings } from "../../lib/listings.ts";
import { libraries } from "../../../../src/registry/index.ts";
import { partOf } from "../../../../src/taste.ts";

const byId = new Map(allListings.map((l) => [l.id, l]));

// GET /api/me -> {signIn, user, saved, folders, reviews, keys, look, framework, log, admin}. `admin`: may set editor's picks (ADMIN_EMAILS). The browser asks after a sign-in on this device, or when
// the sign-in sheet opens and needs to know which providers to offer (lib/saved.ts). Reviewed items come with
// the name and page the account lists them by.
export const GET: APIRoute = async ({ request }) => {
  const user = await sessionUser(request);
  if (!user) return json({ signIn: signInWith(), user: null });
  const account = await loadAccount(env.DB, user.id);
  const named = (id: string) => {
    const p = partOf(libraries, id);
    const l = byId.get(p?.lib.id ?? id);
    return { id, name: p ? `${p.lib.name}: ${p.part}` : (l?.name ?? id), href: l?.href ?? "/" };
  };
  const reviews = account.reviews.map(({ item, ...r }) => ({ ...named(item), ...r }));
  return json({ signIn: signInWith(), user: { name: user.name, image: user.image ?? null }, ...account, reviews, admin: isAdmin(user, env.ADMIN_EMAILS) });
};

// DELETE /api/me: the account and everything in it. 409 when they need to sign in again first.
export const DELETE = signedIn(async (_user, _body, { request }) => {
  const r = await deleteAccount(request);
  return r === "done" ? json({ ok: true }) : json({ error: "Sign in again first.", stale: r === "stale" }, r === "stale" ? 409 : 401);
});
