import type { LoadedClerk } from "@clerk/shared/types";
import type { Provider, SignInWith } from "./auth.ts";

declare global {
  interface Window {
    Clerk?: LoadedClerk & { load(): Promise<void> };
  }
}

const STRATEGY = { github: "oauth_github", google: "oauth_google", x: "oauth_x" } as const satisfies Record<Provider, string>;
export const CALLBACK = "/signed-in";
const BACK = "tastebase:sign-in-from";
const SETTLE_TRIES = 80;

let loading: Promise<LoadedClerk> | undefined;
/** Clerk's browser script, from Clerk itself. It is loaded to sign in or to renew a session, never for a signed-out visit. */
export function loadClerk(key: string): Promise<LoadedClerk> {
  loading ??= new Promise<LoadedClerk>((ok, no) => {
    const host = atob(key.split("_")[2] ?? "").replace(/\$$/, "");
    const s = Object.assign(document.createElement("script"), { src: `https://${host}/npm/@clerk/clerk-js@6/dist/clerk.browser.js`, async: true, crossOrigin: "anonymous" });
    s.dataset.clerkPublishableKey = key;
    s.onerror = () => no(new Error("Couldn't reach the sign-in service. Check your connection or ad blocker."));
    s.onload = () => {
      const c = window.Clerk;
      if (c) c.load().then(() => ok(c), no);
      else no(new Error("Sign-in didn't load. Try again."));
    };
    document.head.appendChild(s);
  }).catch((e: unknown) => {
    loading = undefined;
    throw e;
  });
  return loading;
}

/** Whether Clerk still has this browser signed in. Loading it also puts a fresh session cookie in place and keeps it fresh. */
export async function renew(key: string): Promise<boolean> {
  const c = await loadClerk(key);
  return !!(await c.session?.getToken({ skipCache: true }));
}

/** Sends the browser to a provider. It returns to CALLBACK, which finishes and goes back to `from`. */
export async function startSignIn({ key }: SignInWith, provider: Provider, from: string) {
  const c = await loadClerk(key);
  if (!c.client) throw new Error("Sign-in didn't load. Try again.");
  sessionStorage.setItem(BACK, from);
  await c.client.signIn.authenticateWithRedirect({ strategy: STRATEGY[provider], redirectUrl: CALLBACK, redirectUrlComplete: from, continueSignUp: true });
}

type Attempt = { status: string | null; error: { code: string } | null };
/** Why a provider or Clerk turned a sign-in down, if one did. "transferable" is no refusal, though it carries an error: it
 *  is how Clerk says it has not met this person, and the callback goes on to make their account. */
export const refusal = (...attempts: (Attempt | undefined)[]) =>
  attempts.find((a) => a?.error && a.status !== "transferable")?.error?.code;

/** Ends a sign-in on the callback page. Resolves to the page to go to, marked when it did not finish. */
export async function finishSignIn(key: string, failed: string): Promise<string> {
  let from = "/account";
  try {
    const kept = sessionStorage.getItem(BACK);
    // Only a path on this site: it is where the browser goes next.
    if (kept && new URL(kept, location.origin).origin === location.origin) from = kept;
    sessionStorage.removeItem(BACK);
  } catch {}
  const [path = "", hash] = from.split("#");
  const problem = (code: string) => `${path}${path.includes("?") ? "&" : "?"}${failed}&error=${encodeURIComponent(code)}`;
  try {
    const c = await loadClerk(key);
    const refused = refusal(c.client?.signIn.firstFactorVerification, c.client?.signUp.verifications.externalAccount);
    if (refused) return problem(/access_denied/.test(refused) ? "access_denied" : refused);
    await c.handleRedirectCallback({ signInFallbackRedirectUrl: from, signUpFallbackRedirectUrl: from }, async () => undefined);
    // Clerk clears `session` for a moment while it moves to the new one, and its callback can return inside that moment.
    for (let i = 0; i < SETTLE_TRIES && !c.session; i++) await new Promise((ok) => setTimeout(ok, 100));
    return c.session ? (hash ? `${path}#${hash}` : path) : problem("unfinished");
  } catch {
    return problem("unfinished");
  }
}
