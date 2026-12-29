import type { MiddlewareHandler } from "astro";
import { report } from "./lib/report.ts";

// Astro answers a route's exception with a 500 itself, so this is the only place that sees the error.
export const onRequest: MiddlewareHandler = async ({ isPrerendered, routePattern }, next) => {
  try {
    return await next();
  } catch (e) {
    if (!isPrerendered) report(e, routePattern);
    throw e;
  }
};
