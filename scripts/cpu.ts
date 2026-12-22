// CPU per Worker request, against the free plan's 10ms: times the code each dynamic route runs in Node, which is the
// same V8. Workers run on slower cores than a laptop, so the budget here is half: p95 under 5ms. `pnpm cpu`.
//   pnpm cpu --json <file>   also writes the numbers, to compare two checkouts
// It counts this thread's CPU time, which is what Cloudflare bills, not wall time: other work on the machine moves wall
// time by several times and CPU time by little.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { jobFramework, pick, plan } from "../src/engine.ts";
import { createServer, planAnswer, tastedPick, type Taste } from "../src/mcp.ts";
import { aesthetics, libraries } from "../src/registry/index.ts";
import { resources } from "../src/registry/resources.ts";
import { stack } from "../src/stack.ts";
import { withStats } from "../src/trending.ts";
import { warmUp } from "../src/warm.ts";

const BUDGET = 5, COLD_BUDGET = 10, COLD_RUNS = 7;
const queries = ["toast", "bottom sheet", "date picker", "pricing table", "command menu", "charts dashboard", "glass card", "data grid"];
const briefs = ["iOS-feel habit tracker with a bottom sheet", "neo-brutalist landing page with marquee", "analytics dashboard with charts and a data table", "dev-tool landing page like Resend with a shader hero"];
const TASTE: Taste = { hide: new Set(["magic-ui", "shadcn-ui/date-picker"]), like: new Set(["sonner", "vaul"]), offLook: new Map(["minimal", "apple", "neo-brutalism", "technical"].map((l) => [l, new Set(["motion", "lucide"])])), verdicts: new Map([["visx", { verdict: "use", reason: "matches our design" }], ["phosphor", { verdict: "use", reason: "" }], ["cmdk", { verdict: "depends", reason: "only on desktop" }]]), look: "minimal", framework: "react", save: async () => {} };

const cpuNow = () => { const { user, system } = process.threadCpuUsage(); return (user + system) / 1000; };
/** What getLibraries (site/src/lib/server.ts) makes once a minute per isolate, and hands to every request until then. */
const merge = () => withStats(libraries, Object.fromEntries(libraries.map((l, i) => [l.id, { stars: 1000, starsWeek: i % 90 }])));

type Call = { method: string; params: object };
const tool = (name: string, args: object): Call => ({ method: "tools/call", params: { name, arguments: args } });
const INIT: Call = { method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "cpu", version: "0" } } };

/** One hosted MCP request, served the way site/src/pages/mcp.ts serves it: a fresh server on the web-standard transport. */
async function mcpRequest(libs: typeof libraries, call: Call) {
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await createServer(libs, aesthetics, "0").connect(transport);
  const res = await transport.handleRequest(new Request("http://x/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, ...call }) }));
  return res.text();
}

// A cold isolate, in its own process: the warm-up the Worker runs at startup (src/warm.ts), then the merge with
// stats, then one first request.
const coldCalls = { initialize: INIT, plan: tool("plan", { brief: briefs[0] }), pick: tool("pick", { need: queries[0] }) };
const cold = process.argv.indexOf("--cold");
if (cold >= 0) {
  await warmUp(libraries, aesthetics);
  // Node builds Request/Response in JavaScript (undici) on first use, ~11ms that workerd's built-in ones never cost.
  await new Response(JSON.stringify(await new Request("http://x", { method: "POST", body: "{}" }).json())).text();
  const t = cpuNow();
  await mcpRequest(merge(), coldCalls[process.argv[cold + 1] as keyof typeof coldCalls]);
  console.log(cpuNow() - t);
  process.exit(0);
}

const rows: { name: string; p50: number; p95: number; budget: number }[] = [];
const report = (name: string, ms: number[], budget: number) => {
  ms.sort((a, b) => a - b);
  const row = { name, p50: ms[Math.floor(ms.length / 2)]!, p95: ms[Math.floor(ms.length * 0.95)]!, budget };
  rows.push(row);
  // A cold start is a handful of processes, so its median is the number; a p95 of seven is its worst run.
  const over = (budget === COLD_BUDGET ? row.p50 : row.p95) > budget;
  console.log(`${name.padEnd(30)} p50 ${row.p50.toFixed(2).padStart(6)}ms  p95 ${row.p95.toFixed(2).padStart(6)}ms${over ? `  <-- over the ${budget}ms budget` : ""}`);
  return !over;
};

async function time(name: string, run: (i: number) => unknown, n = 200) {
  for (let i = 0; i < 40; i++) await run(i); // warm, as an isolate is after its first requests
  const ms: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = cpuNow();
    await run(i);
    ms.push(cpuNow() - t);
  }
  return report(name, ms, BUDGET);
}

/** One MCP tool call on a fresh server, without the HTTP layer; `taste` as an agent key brings it. */
const call = (name: string, args: (i: number) => Record<string, unknown>, taste?: Taste) => async (i: number) => {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer(libs, aesthetics, "0", undefined, taste).connect(a);
  const client = new Client({ name: "cpu", version: "0" });
  await client.connect(b);
  await client.callTool({ name, arguments: args(i) });
  await client.close();
};

const libs = merge();
const q = (i: number) => queries[i % queries.length]!, brief = (i: number) => briefs[i % briefs.length]!;
const ok: boolean[] = [];

for (const name of Object.keys(coldCalls)) {
  const run = () => Number(execFileSync(process.execPath, ["--experimental-strip-types", "--no-warnings", import.meta.filename, "--cold", name], { encoding: "utf8" }));
  ok.push(report(`cold isolate, first ${name}`, Array.from({ length: COLD_RUNS }, run), COLD_BUDGET));
}
ok.push(
  await time("GET /api/search", (i) => pick(libs, q(i), { limit: 30, framework: jobFramework(q(i)) })),
  await time("GET /api/pick", (i) => tastedPick(libs, aesthetics, q(i), { limit: 5 })),
  await time("GET /api/pick (taste)", (i) => tastedPick(libs, aesthetics, q(i), { limit: 5 }, TASTE)),
  await time("GET /api/plan", (i) => plan(libs, aesthetics, brief(i))),
  // The dashboard's "try your agent" with a full taste: a saved look, hides, hearts and an off-look mark that replans.
  await time("POST /api/try (taste)", (i) => planAnswer(libs, aesthetics, { brief: brief(i) }, TASTE)),
  // The dashboard's home: a pick for each of its twelve jobs, and the plan's base kit.
  await time("GET /api/stack (taste)", () => stack(libs, aesthetics, TASTE)),
  await time("GET /api/libs", () => JSON.stringify({ libs: libs.map((l) => ({ id: l.id, name: l.name, tagline: l.tagline, kind: l.kind, search: l.useFor.join(" ") })), resources: resources.map((r) => ({ id: r.id, name: r.name, goodFor: r.goodFor, kind: r.kind })) })),
  // Once a minute per isolate the merge hands the engine new library objects; the request that pays for it.
  await time("first pick after a stats merge", (i) => pick(merge(), q(i))),
  await time("first plan after a stats merge", (i) => plan(merge(), aesthetics, brief(i))),
  await time("MCP plan", call("plan", (i) => ({ brief: brief(i) }))),
  await time("MCP plan (taste)", call("plan", (i) => ({ brief: brief(i) }), TASTE)),
  await time("MCP pick", call("pick", (i) => ({ need: q(i) }))),
  await time("MCP pick (taste)", call("pick", (i) => ({ need: q(i) }), TASTE)),
  await time("MCP get library", call("get", (i) => ({ id: libs[i % libs.length]!.id }))),
  await time("MCP get library (taste)", call("get", (i) => ({ id: libs[i % libs.length]!.id }), TASTE)),
  await time("MCP get look", call("get", (i) => ({ id: aesthetics[i % aesthetics.length]!.id }))),
  await time("MCP get category, searched", call("get", () => ({ id: "fonts", query: "serif editorial" }))),
  await time("MCP trending", call("trending", () => ({}))),
  await time("MCP taste (save)", call("taste", () => ({ id: "sonner", action: "hide" }), TASTE)),
);
const out = process.argv.indexOf("--json");
if (out >= 0) writeFileSync(process.argv[out + 1]!, JSON.stringify(rows, null, 1));
process.exit(ok.every(Boolean) ? 0 : 1);
