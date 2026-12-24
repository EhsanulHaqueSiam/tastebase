/// <reference types="node" />
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import type { APIContext, APIRoute } from "astro";
import { libraries } from "../../../src/registry/index.ts";
import { createFolder, createRequest, makeAgentKey, openRequests, readFolder, setLog } from "./auth-data.ts";
import { memoryD1 } from "./d1-shim.test-util.ts";

// The Worker's bindings, as routes import them. `cloudflare:workers` only exists inside a Worker.
const bindings: Record<string, unknown> = {};
(globalThis as Record<string, unknown>).testBindings = bindings;
registerHooks({
  resolve: (id, ctx, next) =>
    id === "cloudflare:workers"
      ? { url: "data:text/javascript,export const env = globalThis.testBindings; export const waitUntil = (p) => globalThis.testBindings.waiting.push(p);", shortCircuit: true }
      : next(id, ctx),
});

function setup() {
  const d1 = memoryD1();
  const dir = new URL("../../../migrations/", import.meta.url);
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) d1.exec(readFileSync(new URL(f, dir), "utf8"));
  for (const u of ["ana", "bo"]) d1.exec(`insert into user (id, name, email, emailVerified, image, createdAt, updatedAt) values ('${u}', '${u}', '${u}@x.dev', 1, null, 0, 0)`);
  const db = d1 as unknown as D1Database;
  const points: AnalyticsEngineDataPoint[] = [];
  const dataset = { writeDataPoint: (p: AnalyticsEngineDataPoint) => void points.push(p) };
  const waiting: Promise<unknown>[] = [];
  Object.assign(bindings, { DB: db, USAGE: dataset, VIEWS: dataset, waiting, STATS: { get: async () => null } });
  return { db, points, waiting };
}
const send = (route: APIRoute, url: string, init?: RequestInit) => {
  const request = new Request(new URL(url, "https://tastebase.design"), init);
  return route({ request, url: new URL(request.url), params: {} } as unknown as APIContext) as Promise<Response>;
};
const mcp = async (url: string, name: string, args: object, headers: Record<string, string> = {}) => {
  const { ALL } = await import("../pages/mcp.ts");
  return send(ALL, url, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) });
};

test("usage counts hold library ids and nothing else, even for a user who keeps Activity", async () => {
  const { db, points, waiting } = setup();
  const { key } = (await makeAgentKey(db, "ana", "laptop"))!;
  await setLog(db, "ana", true);
  for (const headers of [undefined, { authorization: `Bearer ${key}` }])
    for (const [name, args] of [["plan", { brief: "zanzibar dashboard with charts" }], ["pick", { need: "zanzibar toast" }], ["get", { id: "vaul" }]] as const) assert.equal((await mcp("/mcp", name, args, headers)).status, 200);
  await Promise.all(waiting);
  const ids = new Set(libraries.map((l) => l.id));
  assert.ok(points.length > 4);
  for (const p of points) {
    assert.deepEqual(Object.keys(p).sort(), ["blobs", "indexes"]);
    assert.ok([...p.blobs!, ...p.indexes!].every((v) => ids.has(v as string)), JSON.stringify(p));
  }
});

test("a page view records two numbers and nothing about the visitor", async () => {
  const { points } = setup();
  const { POST } = await import("../pages/api/hit.ts");
  const hit = (origin: string) => send(POST, "/api/hit?n=3&new=1&path=/account", { method: "POST", headers: { origin, "cf-connecting-ip": "203.0.113.7", "user-agent": "x" } });
  assert.equal((await hit("https://tastebase.design")).status, 204);
  assert.equal((await hit("https://elsewhere.dev")).status, 403);
  assert.deepEqual(points, [{ doubles: [1, 2] }]);
});

test("an agent key works in the Authorization header and is ignored in a URL, which reaches logs and history", async () => {
  const { db } = setup();
  const { key } = (await makeAgentKey(db, "ana", "laptop"))!;
  const save = async (url: string, headers?: Record<string, string>) => (await mcp(url, "taste", { id: "vaul", action: "hide" }, headers)).text();
  for (const name of ["key", "token", "api_key", "authorization"]) assert.match(await save(`/mcp?${name}=${key}`), /Not saved/, name);
  assert.match(await save("/mcp", { authorization: `Bearer ${key}` }), /Saved: vaul is hidden/);
  assert.equal((await mcp("/mcp", "pick", { need: "toast" }, { authorization: "Bearer made-up" })).status, 401);
});

test("someone else's private folder reads the same as one that never existed", async () => {
  const { db } = setup();
  const { id } = (await createFolder(db, "ana", "Secret", "vaul"))!;
  for (const viewer of [undefined, "bo"]) assert.deepEqual(await readFolder(db, id, viewer), await readFolder(db, "missing", viewer));
});

test("a site-request admin sees the requester's name and never an address", async () => {
  const { db } = setup();
  await createRequest(db, "ana", { url: "https://x.example", host: "x.example" }, "");
  const open = await openRequests(db);
  assert.equal(open[0]?.by, "ana");
  assert.doesNotMatch(JSON.stringify(open), /@x\.dev|userId/);
});
