import assert from "node:assert/strict";
import { test } from "node:test";
import { libraries } from "./registry/index.ts";
import type { Library } from "./registry/schema.ts";
import { formatTrending } from "./format.ts";
import { publicStats } from "./public-stats.ts";
import { hourlyBatch, withStats, fetchUsage, fetchViews, refreshStats, withUsage, type Stats } from "./trending.ts";

test("agent uses come from one Analytics Engine query, and a library with none this week drops to zero", async () => {
  let body = "";
  const uses = await fetchUsage({
    accountId: "acc",
    token: "t",
    dataset: "tastebase_usage",
    fetch: async (_url, init) => ((body = await new Response(init?.body).text()), new Response(JSON.stringify({ data: [{ id: "vaul", n: "12" }] }))),
  });
  assert.match(body, /FROM tastebase_usage WHERE timestamp > NOW\(\) - INTERVAL '7' DAY GROUP BY id/);
  assert.deepEqual(withUsage({ vaul: { stars: 5 }, gsap: { stars: 9, agentUses: 4 } }, uses!), { vaul: { stars: 5, agentUses: 12 }, gsap: { stars: 9, agentUses: 0 } });
  assert.equal(await fetchUsage({ accountId: "a", token: "t", dataset: "d", fetch: async () => new Response("", { status: 403 }) }), undefined);
});

test("site views sum 30 days of page views, and visitors only the points flagged as a first visit", async () => {
  let body = "";
  const views = await fetchViews({ accountId: "a", token: "t", dataset: "tastebase_views", fetch: async (_url, init) => ((body = await new Response(init?.body).text()), new Response(JSON.stringify({ data: [{ views: "40", visitors: "9" }] }))) });
  assert.match(body, /SUM\(_sample_interval \* double1\) AS visitors FROM tastebase_views WHERE timestamp > NOW\(\) - INTERVAL '30' DAY/);
  assert.match(body, /SUM\(_sample_interval \* \(1 \+ double2\)\) AS views/);
  assert.deepEqual(views, { views: 40, visitors: 9 });
  assert.deepEqual(await fetchViews({ accountId: "a", token: "t", dataset: "d", fetch: async () => new Response(JSON.stringify({ data: [{ views: null, visitors: null }] })) }), { views: 0, visitors: 0 });
});

const lib = { id: "x", repo: "https://github.com/acme/x", npm: "x" } as Library;
const fake = (stars: number) => async (url: string) => {
  if (url.includes("github")) return new Response(JSON.stringify({ stargazers_count: stars }));
  const names = url.split("/").pop()!.split(",");
  return new Response(JSON.stringify(names.length > 1 ? Object.fromEntries(names.map((n) => [n, { downloads: 500 }])) : { downloads: 500 }));
};

const onDay = (day: number, stars: number, prev: Stats = {}) =>
  refreshStats([lib], prev, { now: new Date(Date.UTC(2026, 0, day)), fetch: fake(stars) });

test("a legacy weekly estimate is never a measured baseline", async () => {
  const s = await onDay(8, 1000, { x: { stars: 900, starsWeek: 70, updatedAt: "2026-01-01" } });
  assert.equal(s.x?.stars, 1000);
  assert.equal(s.x?.downloadsWeek, 500);
  assert.equal(s.x?.starsAsOf, "2026-01-08");
  assert.equal(s.x?.netWeek, undefined);
  assert.equal(s.x?.trend, undefined);
  const week = await onDay(15, 1012, s);
  assert.equal(week.x?.netWeek, 12);
  assert.equal(week.x?.trend, undefined);
});

test("compare measured net gains a week apart, even across month boundaries", async () => {
  const firstWeek = await onDay(31, 1040, await onDay(24, 1000));
  for (const [stars, label] of [[1090, "rising"], [1089, "steady"], [1071, "steady"], [1070, "fading"], [1020, "fading"]] as const) {
    const { x } = await onDay(38, stars, firstWeek);
    assert.equal(x?.previousWeek, 40);
    assert.equal(x?.netWeek, stars - 1040);
    assert.equal(x?.starsWeek, Math.max(0, stars - 1040));
    assert.equal(x?.trend, label);
  }
  const quiet = await onDay(15, 4, await onDay(8, 0, await onDay(1, 0)));
  assert.equal(quiet.x?.trend, "steady");
});

test("an outage leaves the timestamp intact and never fills a missing boundary", async () => {
  const start = await onDay(1, 100);
  const missed = await refreshStats([lib], start, { now: new Date("2026-01-08"), fetch: async () => new Response("", { status: 500 }) });
  assert.equal(missed.x?.starsAsOf, "2026-01-01");
  assert.equal(missed.x?.stars, 100);
  assert.equal(missed.x?.downloadsWeek, 500);
  const resumed = await onDay(15, 200, await onDay(9, 160, missed));
  assert.equal(resumed.x?.stars, 200);
  assert.equal(resumed.x?.netWeek, undefined);
  assert.equal(resumed.x?.trend, undefined);
});

test("bad GitHub data cannot change the date or the last measured trend", async () => {
  const prev = await onDay(15, 140, await onDay(8, 110, await onDay(1, 100)));
  for (const invalid of ["invalid JSON", "{}", '{"stargazers_count":-1}', '{"stargazers_count":"150"}']) {
    const fetch = async (url: string) => url.includes("github") ? new Response(invalid) : Response.json({ downloads: 678 });
    const { x } = await refreshStats([lib], prev, { now: new Date("2026-01-16"), fetch });
    assert.equal(x?.starsAsOf, "2026-01-15");
    assert.equal(x?.updatedAt, "2026-01-16");
    assert.equal(x?.netWeek, 30);
    assert.equal(x?.trend, "rising");
    assert.equal(x?.downloadsWeek, 678);
  }
});

test("batch refreshes only the stalest libraries and keeps the rest", async () => {
  const libs = ["a", "b", "c"].map((id) => ({ id, npm: id }) as Library);
  const prev = { a: { downloadsWeek: 1, updatedAt: "2000-01-03" }, b: { downloadsWeek: 1, updatedAt: "2000-01-01" }, c: { downloadsWeek: 1, updatedAt: "2000-01-02" } };
  const s = await refreshStats(libs, prev, { fetch: fake(0), batch: 2 });
  assert.deepEqual([s.a?.downloadsWeek, s.b?.downloadsWeek, s.c?.downloadsWeek], [1, 500, 500]);
});

test("the latest sample on a day replaces earlier ones without shifting the window", async () => {
  let stats: Stats = {};
  for (let day = 1; day <= 40; day++) stats = await onDay(day, 1000 + day, stats);
  const same = await onDay(40, 1050, stats);
  assert.equal(same.x?.previousWeek, 7);
  assert.equal(same.x?.netWeek, 17);
  assert.equal(same.x?.trend, "rising");
  const later = await onDay(55, 1080, same);
  assert.equal(later.x?.netWeek, undefined);
  assert.equal(later.x?.previousWeek, undefined);
  assert.equal(later.x?.trend, undefined);
});

test("features of a larger package get no stats of their own", async () => {
  const s = await refreshStats([lib, { ...lib, id: "y", partOf: "x" }], {}, { fetch: fake(5) });
  assert.deepEqual(Object.keys(s), ["x"]);
});

test("unscoped packages share one bulk npm request, scoped ones get their own", async () => {
  const urls: string[] = [];
  const libs = [{ id: "a", npm: "a" }, { id: "b", npm: "b" }, { id: "c", npm: "@s/c" }] as Library[];
  const s = await refreshStats(libs, {}, { fetch: async (u) => (urls.push(u), fake(0)(u)) });
  assert.deepEqual(urls.sort(), ["https://api.npmjs.org/downloads/point/last-week/@s/c", "https://api.npmjs.org/downloads/point/last-week/a,b"]);
  assert.deepEqual([s.a?.downloadsWeek, s.b?.downloadsWeek, s.c?.downloadsWeek], [500, 500, 500]);
});


test("a stale observation cannot rank a library or claim a current trend", async () => {
  const stats = await onDay(15, 140, await onDay(8, 110, await onDay(1, 100)));
  const current = withStats([lib], stats, Date.UTC(2026, 0, 16));
  assert.match(formatTrending(current), /\+30★ this week, rising vs \+10 prior.*2026-01-15/);
  assert.doesNotMatch(formatTrending(current, 10, "fading"), /rising/);
  const stale = withStats([lib], stats, Date.UTC(2026, 0, 20));
  assert.equal(stale[0]?.stats?.starsWeek, undefined);
  assert.equal(stale[0]?.stats?.stars, 140);
  assert.doesNotMatch(formatTrending(stale), /rising/);
});

test("the CLI only fetches the public snapshot, shares requests and recovers from invalid feeds", async () => {
  const seen: string[] = [];
  const fetchStats = publicStats([lib], "http://localhost:1234/", async url => {
    seen.push(new Request(url).url);
    return Response.json({ x: { starsWeek: seen.length === 1 ? "invalid" : 10 } });
  });
  assert.equal(seen.length, 0);
  assert.deepEqual(await fetchStats(), []);
  const [a, b] = await Promise.all([fetchStats(), fetchStats()]);
  assert.equal(a[0]?.stats?.starsWeek, 10);
  assert.equal(a, b);
  assert.deepEqual(seen, ["http://localhost:1234/api/stats", "http://localhost:1234/api/stats"]);
});

test("an hourly refresh reserves two analytics requests even when npm throttles", async () => {
  const scoped = Array.from({ length: hourlyBatch }, (_, i) => ({ ...lib, id: String(i), npm: "@team/" + i }));
  const calls: string[] = [];
  const stats = await refreshStats(scoped, {}, { batch: hourlyBatch, fetch: async url => {
    calls.push(url);
    return url.endsWith("/@team/0") ? new Response(null, { status: 429 }) : fake(7)(url);
  } });
  assert.ok(calls.length + 2 <= 50, `refresh made ${calls.length} requests before analytics`);
  assert.equal(Object.keys(stats).length, hourlyBatch);
  assert.equal(stats[String(hourlyBatch - 1)]?.downloadsWeek, 500);
});

test("a stats update keeps each entry's text arrays, which the engine's parsed caches key on", () => {
  const next = withStats(libraries, Object.fromEntries(libraries.map((l) => [l.id, { stars: 1, starsAsOf: "2026-01-01" }])), Date.parse("2026-01-01"));
  assert.ok(next.every((l, i) => l !== libraries[i] && l.useFor === libraries[i]!.useFor && l.avoidWhen === libraries[i]!.avoidWhen));
});
