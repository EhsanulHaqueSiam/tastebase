import handler from "@alchemy.run/frontend-frameworks/astro/entrypoints/server";
import type { WebsiteEnv } from "../../alchemy.run.ts";
import { warmUp } from "../../src/warm.ts";
import { runStatsRefresh } from "./lib/cron.ts";
import { report } from "./lib/report.ts";
import { aesthetics, libraries } from "./lib/server.ts";
// Astro loads each route with import() on its first request, inside that request's 10ms of CPU. Importing the MCP route
// here loads it, the registry and the auth library it shares with the signed-in routes while the Worker starts instead.
import "./pages/mcp.ts";

await warmUp(libraries, aesthetics);

export default {
  ...handler,
  async scheduled(_controller: ScheduledController, env: WebsiteEnv, ctx: ExecutionContext) {
    ctx.waitUntil(runStatsRefresh(env).catch((e: unknown) => {
      report(e, "hourly job");
      throw e;
    }));
  },
};
