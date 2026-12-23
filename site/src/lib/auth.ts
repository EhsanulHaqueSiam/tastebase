import type { APIContext, APIRoute } from "astro";
import { betterAuth } from "better-auth";
import { env } from "cloudflare:workers";
import { libraries } from "../../../src/registry/index.ts";
import { resources } from "../../../src/registry/resources.ts";
import { partOf } from "../../../src/taste.ts";
import { tasteForKey } from "./auth-data.ts";

const socialProviders = () => ({
  ...(env.AUTH_GITHUB_ID && env.AUTH_GITHUB_SECRET ? { github: { clientId: env.AUTH_GITHUB_ID, clientSecret: env.AUTH_GITHUB_SECRET } } : {}),
  ...(env.AUTH_GOOGLE_ID && env.AUTH_GOOGLE_SECRET ? { google: { clientId: env.AUTH_GOOGLE_ID, clientSecret: env.AUTH_GOOGLE_SECRET } } : {}),
  // better-auth calls X "twitter": its callback is /api/auth/callback/twitter. X may share no email; better-auth then
  // stores a placeholder, which nothing here reads.
  ...(env.AUTH_X_ID && env.AUTH_X_SECRET ? { twitter: { clientId: env.AUTH_X_ID, clientSecret: env.AUTH_X_SECRET } } : {}),
});
export type Provider = keyof ReturnType<typeof socialProviders>;
export const providers = () => Object.keys(socialProviders()) as Provider[];

const make = () =>
  betterAuth({
    database: env.DB,
    baseURL: { allowedHosts: ["tastebase.design", "*.workers.dev", "localhost:*", "127.0.0.1:*"] },
    secret: env.BETTER_AUTH_SECRET,
    socialProviders: socialProviders(),
    emailAndPassword: { enabled: import.meta.env.DEV },
    // The dashboard's Delete account. Without a password, better-auth asks for a session made in the last day.
    user: { deleteUser: { enabled: true } },
    // When the state is lost (an old tab, cleared cookies), better-auth cannot tell which page the sign-in began on.
    onAPIError: { errorURL: "/account?signin=failed" },
    telemetry: { enabled: false },
  });

let instance: ReturnType<typeof make> | undefined;
export const auth = () => (env.BETTER_AUTH_SECRET && providers().length ? (instance ??= make()) : undefined);

export async function sessionUser(request: Request) {
  return (await auth()?.api.getSession({ headers: request.headers }))?.user;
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
