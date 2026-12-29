import { libraries } from "../../../src/registry/index.ts";
import { hourlyBatch, fetchUsage, fetchViews, refreshStats, STATS_KEY, VIEWS_KEY, withUsage, type Stats } from "../../../src/trending.ts";
import { dropOldActivity } from "./auth-data.ts";
import { report } from "./report.ts";
import type { WebsiteEnv } from "../../../alchemy.run.ts";

type Env = Pick<WebsiteEnv, "DB" | "STATS" | "STATS_GITHUB_TOKEN" | "USAGE_DATASET" | "VIEWS_DATASET"> & { USAGE_API_TOKEN?: string; CF_ACCOUNT_ID?: string };

export async function runStatsRefresh(env: Env, batch = hourlyBatch) {
  await dropOldActivity(env.DB).catch((e: Error) => (console.error("activity cleanup:", e.message), report(e, "hourly job")));
  const prev = (await env.STATS.get<Stats>(STATS_KEY, "json")) ?? {};
  let next = await refreshStats(libraries, prev, { githubToken: env.STATS_GITHUB_TOKEN, batch });
  const sql = env.USAGE_API_TOKEN && env.CF_ACCOUNT_ID ? { accountId: env.CF_ACCOUNT_ID, token: env.USAGE_API_TOKEN } : undefined;
  const [uses, views] = sql ? await Promise.all([fetchUsage({ ...sql, dataset: env.USAGE_DATASET }), fetchViews({ ...sql, dataset: env.VIEWS_DATASET })]) : [];
  if (uses) next = withUsage(next, uses);
  await env.STATS.put(STATS_KEY, JSON.stringify(next));
  if (views) await env.STATS.put(VIEWS_KEY, JSON.stringify(views));
  return { refreshed: Object.values(next).filter((s) => s.updatedAt && s.updatedAt === new Date().toISOString().slice(0, 10)).length, total: Object.keys(next).length, usage: !!uses, views: !!views };
}
