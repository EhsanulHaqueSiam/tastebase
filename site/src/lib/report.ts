import { waitUntil } from "cloudflare:workers";

/** Sends an error the Worker caught to Sentry, after the response. `route` is the route's pattern, never the address. */
export const report = (error: unknown, route: string) => waitUntil(import("./sentry.ts").then((s) => s.send(error, { side: "worker", route })).catch(() => {}));
