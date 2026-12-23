import { createClerkClient, type User as ClerkUser } from "@clerk/backend";
import type { APIContext, APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { libraries } from "../../../src/registry/index.ts";
import { resources } from "../../../src/registry/resources.ts";
import { partOf } from "../../../src/taste.ts";
import { tasteForKey } from "./auth-data.ts";
import { linkUser, userOfClerk, type Identity } from "./clerk-user.ts";

const PROVIDERS = ["github", "google", "x"] as const;
export type Provider = (typeof PROVIDERS)[number];

const make = () => createClerkClient({ secretKey: env.CLERK_SECRET_KEY, publishableKey: env.CLERK_PUBLISHABLE_KEY, jwtKey: env.CLERK_JWT_KEY });
let instance: ReturnType<typeof make> | undefined;
const clerk = () => (env.CLERK_SECRET_KEY && env.CLERK_PUBLISHABLE_KEY ? (instance ??= make()) : undefined);

/** What a browser needs to start a sign-in. Undefined when this stage has no Clerk keys. */
export const signInWith = () =>
  clerk() && { key: env.CLERK_PUBLISHABLE_KEY!, providers: PROVIDERS.filter((p) => (env.CLERK_PROVIDERS ?? "github").split(",").includes(p)) };
export type SignInWith = NonNullable<ReturnType<typeof signInWith>>;

/** Clerk's reading of a request's session cookie, checked with the public key and no call to Clerk. `party`: only a token
 *  made for this origin counts. */
const session = (request: Request) => clerk()?.authenticateRequest(request, { authorizedParties: [new URL(request.url).origin] });

const verified = (v: { status: string } | null) => v?.status === "verified";
const ACCOUNTS: Record<string, Identity["accounts"][number]["provider"]> = { github: "github", google: "google", x: "twitter", twitter: "twitter" };
function identity(u: ClerkUser): Identity {
  const emails = u.emailAddresses.filter((e) => verified(e.verification)).sort((a, b) => Number(b.id === u.primaryEmailAddressId) - Number(a.id === u.primaryEmailAddressId));
  return {
    clerkId: u.id,
    name: u.fullName || u.username || "You",
    image: u.hasImage ? u.imageUrl : null,
    emails: emails.map((e) => e.emailAddress),
    accounts: u.externalAccounts.flatMap((a) => {
      const provider = ACCOUNTS[a.provider.replace(/^oauth_/, "")];
      return provider && verified(a.verification) ? [{ provider, id: a.providerUserId }] : [];
    }),
  };
}

export async function sessionUser(request: Request) {
  const auth = (await session(request))?.toAuth();
  if (!auth?.userId) return undefined;
  // Clerk is asked once per person: the first time, to find or make their row.
  return (await userOfClerk(env.DB, auth.userId)) ?? linkUser(env.DB, identity(await clerk()!.users.getUser(auth.userId)));
}

/** For a page only its owner may see: where to send a browser whose session cookie ran out, so it comes back with a fresh one. */
export async function renewSession(request: Request) {
  const state = await session(request);
  return state?.headers.has("location") ? new Response(null, { status: 307, headers: state.headers }) : undefined;
}

/** For `pnpm flows` under `pnpm dev`: a throwaway Clerk user and a one-use ticket that signs in as them. Older ones go. */
export async function testTicket() {
  const c = import.meta.env.DEV && String(env.CLERK_SECRET_KEY).startsWith("sk_test_") ? clerk() : undefined;
  if (!c) return undefined;
  const old = (await c.users.getUserList({ query: "flows-", limit: 50 })).data.filter((u) => u.emailAddresses.every((e) => /^flows-.*@example\.com$/.test(e.emailAddress)) && Date.now() - u.createdAt > 10 * 60_000);
  await Promise.all(old.map((u) => c.users.deleteUser(u.id)));
  const user = await c.users.createUser({ emailAddress: [`flows-${crypto.randomUUID()}+clerk_test@example.com`], firstName: "Flows", skipPasswordRequirement: true });
  return (await c.signInTokens.createSignInToken({ userId: user.id, expiresInSeconds: 300 })).token;
}

const FRESH_MS = 24 * 60 * 60_000;
/** Deletes the signed-in account here and at Clerk. "stale": they signed in too long ago to do that without signing in again. */
export async function deleteAccount(request: Request): Promise<"done" | "stale" | "signed-out"> {
  const auth = (await session(request))?.toAuth();
  const user = await sessionUser(request);
  if (!auth?.userId || !user) return "signed-out";
  if (Date.now() - (await clerk()!.sessions.getSession(auth.sessionId)).createdAt > FRESH_MS) return "stale";
  // Their data first: if Clerk then fails, signing in and deleting again finishes it.
  await env.DB.prepare(`delete from user where id = ?`).bind(user.id).run();
  await clerk()!.users.deleteUser(auth.userId);
  return "done";
}

const known = new Set(libraries.map((l) => l.id));
export const libId = (v: unknown) => (typeof v === "string" && known.has(v) ? v : undefined);
const items = new Set([...known, ...resources.map((r) => r.id)]);
export const itemId = (v: unknown) => (typeof v === "string" && items.has(v) ? v : undefined);
export const hideId = (v: unknown) => itemId(v) ?? (typeof v === "string" && partOf(libraries, v) ? v : undefined);

export const keyName = (v: unknown) => {
  const s = typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";
  return s && s.length <= 40 ? s : undefined;
};

export const folderName = (v: unknown) => {
  const s = typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";
  return s && s.length <= 60 ? s : undefined;
};

export const bearer = (request: Request) => request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];

type AgentAccess =
  | { kind: "anonymous"; owner: undefined }
  | { kind: "invalid" }
  | { kind: "authenticated"; owner: NonNullable<Awaited<ReturnType<typeof tasteForKey>>> };

export async function agentAccess(request: Request): Promise<AgentAccess> {
  const key = bearer(request);
  if (!key) return { kind: "anonymous", owner: undefined };
  const owner = await tasteForKey(env.DB, key);
  return owner ? { kind: "authenticated", owner } : { kind: "invalid" };
}

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "private, no-store" } });

type User = NonNullable<Awaited<ReturnType<typeof sessionUser>>>;

export const signedIn =
  (h: (user: User, b: Record<string, unknown> | null, ctx: APIContext) => Promise<Response>): APIRoute =>
  async (ctx) => {
    // JSON bodies already need CORS; the origin check also covers simple cross-site requests.
    if (ctx.request.headers.get("origin") !== ctx.url.origin) return json({ error: "Cross-origin request." }, 403);
    const user = await sessionUser(ctx.request);
    if (!user) return json({ error: "Sign in first." }, 401);
    return h(user, ctx.request.method === "DELETE" ? null : await body(ctx.request), ctx);
  };

const body = async (request: Request): Promise<Record<string, unknown> | null> => {
  const v: unknown = await request.json().catch(() => null);
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
};
