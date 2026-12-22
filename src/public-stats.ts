import { z } from "zod";
import { SITE } from "./format.ts";
import { withStats } from "./trending.ts";
import type { Library } from "./registry/schema.ts";

const count = z.number().int().nonnegative();
const snapshot = z.record(z.string(), z.object({
  stars: count.optional(), starsWeek: count.optional(), downloadsWeek: count.optional(),
  netWeek: z.number().int().optional(), previousWeek: z.number().int().optional(),
  trend: z.enum(["rising", "steady", "fading"]).optional(), starsAsOf: z.iso.date().optional(), updatedAt: z.iso.date().optional(),
}));

/** The public feed is identical for every query. Only an explicit trending call needs the network. */
export function publicStats(libs: Library[], base = SITE, request = fetch) {
  let cached: { until: number; result: Promise<Library[]> } | undefined;
  return () => {
    if (!cached || Date.now() >= cached.until) {
      const result = request(new URL("/api/stats", base), { signal: AbortSignal.timeout(3000) }).then(async r => {
        if (!r.ok) return [];
        const stats = snapshot.safeParse(await r.json());
        return stats.success ? withStats(libs, stats.data) : [];
      }).catch(() => []);
      cached = { until: Date.now() + 600_000, result };
      void result.then(rows => { if (!rows.length && cached?.result === result) cached = undefined; });
    }
    return cached.result;
  };
}
