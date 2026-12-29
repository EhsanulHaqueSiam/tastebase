const MAX = 5; // per page load, so a loop that throws cannot spend the month's quota
const seen = new Set<string>();

/** A person's click starts with no script below it. A script run in the page (DevTools, an extension, a test driver) shows as
 * a last frame at `<anonymous>`, and may have changed the page before it clicked, so what it breaks is not the site's error. */
export const fromPageScript = (error: unknown) => error instanceof Error && /<anonymous>:\d+:\d+\)?$/.test(error.stack?.trimEnd().split("\n").at(-1) ?? "");

function report(error: unknown) {
  const key = error instanceof Error ? (error.stack ?? error.message) : String(error);
  if (fromPageScript(error) || seen.size >= MAX || seen.has(key)) return;
  seen.add(key);
  import("./sentry.ts").then((s) => s.send(error, { side: "browser", route: location.pathname, allowUrls: [location.origin] })).catch(() => {});
}

/** Sends uncaught errors to Sentry. Call it after the listeners that recognise noise: they mark theirs with preventDefault. */
export function watchErrors() {
  window.addEventListener("error", (e) => e.defaultPrevented || !e.error || report(e.error));
  window.addEventListener("unhandledrejection", (e) => e.defaultPrevented || report(e.reason));
  document.addEventListener("astro:hydration-error", (e) => e.defaultPrevented || report((e as CustomEvent<{ error: unknown }>).detail.error));
}
