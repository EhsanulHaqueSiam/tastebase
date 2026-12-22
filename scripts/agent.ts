// What a task costs an agent, over every way it reaches tastebase: the journeys in evals/journeys (calls, tokens and
// whether the answer is right), timed through the CLI signed out, the hosted server, the hosted server with an agent
// key, and the CLI signed in, which relays to it.
//   pnpm agent                 the CLI alone, offline
//   pnpm agent local           all four, against the copy `pnpm serve` runs
//   pnpm agent <preview url>   the hosted server too; TASTEBASE_KEY adds the two signed-in ways, without saving taste
// Exits 1 when an answer is wrong or over its token budget, a call is slower than --p95 ms (default 300), or the CLI takes
// longer than --start ms (default 800) to start.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { INSTRUCTIONS } from "../src/mcp.ts";
import { journeys, replay, tokens, type Ask } from "../evals/journeys/journeys.ts";
import { target } from "./target.ts";

const args = process.argv.slice(2);
const flag = (name: string, d: number) => { const i = args.indexOf(`--${name}`); return i >= 0 ? Number(args[i + 1]) : d; };
const RUNS = flag("runs", 5), P95 = flag("p95", 300), START = flag("start", 800);
const to = args[0] && !args[0].startsWith("--") ? target(args) : undefined;
const pct = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor((p / 100) * xs.length))] ?? 0;

type Rpc = { result?: { content?: { text?: string }[]; tools?: unknown[]; isError?: boolean }; error?: { message: string } };
type Way = { name: string; send: (method: string, params: object) => Promise<Rpc>; close: () => void; keyed: boolean; startMs?: number };
const INIT = { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "tastebase-agent-bench", version: "0" } };

function http(name: string, base: string, key?: string): Way {
  const headers = { "content-type": "application/json", accept: "application/json, text/event-stream", ...(key && { authorization: `Bearer ${key}` }) };
  return { name, keyed: !!key, close: () => {}, send: async (method, params) => (await fetch(`${base}/mcp`, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json() as Promise<Rpc> };
}

/** The built CLI, as `npx tastebase` runs it. Its config folder is an empty one, so a key saved on this machine is never
 *  used: a signed-in CLI relays every call to production. */
async function cli(name: string, base?: string, key?: string): Promise<Way> {
  const config = mkdtempSync(join(tmpdir(), "tastebase-agent-"));
  const { TASTEBASE_KEY: _, TASTEBASE_URL: __, ...env } = process.env;
  const t = performance.now();
  const proc = spawn(process.execPath, [join(import.meta.dirname, "../dist/cli.mjs")], { stdio: ["pipe", "pipe", "inherit"], env: { ...env, XDG_CONFIG_HOME: config, ...(base ? { TASTEBASE_URL: base, TASTEBASE_KEY: key } : { TASTEBASE_OFFLINE: "1" }) } });
  const waiting = new Map<number, (m: Rpc) => void>();
  let buf = "", id = 0;
  proc.stdout.on("data", (d) => {
    buf += d;
    for (let nl = buf.indexOf("\n"); nl >= 0; nl = buf.indexOf("\n")) {
      const m = JSON.parse(buf.slice(0, nl)) as Rpc & { id: number };
      buf = buf.slice(nl + 1);
      waiting.get(m.id)?.(m);
      waiting.delete(m.id);
    }
  });
  const send: Way["send"] = (method, params) =>
    new Promise((ok, fail) => {
      const n = ++id, timer = setTimeout(() => fail(new Error(`${name}: no answer to ${method} in 15s`)), 15_000);
      waiting.set(n, (m) => (clearTimeout(timer), ok(m)));
      proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: n, method, params }) + "\n");
    });
  await send("initialize", INIT);
  return { name, keyed: !!key, send, startMs: performance.now() - t, close: () => (proc.kill(), rmSync(config, { recursive: true, force: true })) };
}

const ways: Way[] = [await cli("CLI", to?.base)];
if (to) ways.push(http("hosted", to.base));
if (to?.key) ways.push(http("hosted + key", to.base, to.key), await cli("CLI signed in", to.base, to.key));
// Saving taste writes to the key's account: only the local copy's is ours to change.
const mine = args[0] === "local";

let bad = 0;
const fail = (what: string) => (bad++, console.log(`  <-- ${what}`));
const schema = tokens(INSTRUCTIONS) + tokens(JSON.stringify((await ways[0]!.send("tools/list", {})).result?.tools));
console.log(`every session reads ${schema} tokens of instructions and tool definitions before its first call\n`);
console.log(`${"journey".padEnd(38)} calls tokens ${ways.map((w) => w.name.padStart(14)).join("")}   median ms for the whole journey`);

const each = new Map(ways.map((w) => [w, [] as number[]]));
let calls = 0, used = 0;
for (const j of journeys) {
  const saves = j.calls.some(([t]) => t === "taste"), trends = j.calls.some(([t]) => t === "trending");
  const cells: string[] = [], problems: string[] = [];
  let cost = { calls: j.calls.length, tokens: 0 };
  for (const w of ways) {
    // Taste is saved only with a key, and stars come from the server's hourly stats, which the offline CLI does not have.
    if ((saves && !(w.keyed && mine)) || (trends && !to && w.name === "CLI")) { cells.push("-".padStart(14)); continue; }
    const times: number[] = [];
    for (let r = 0; r < RUNS; r++) {
      let total = 0;
      const ask: Ask = async ([name, a]) => {
        const t = performance.now(), m = await w.send("tools/call", { name, arguments: a }), ms = performance.now() - t;
        total += ms;
        each.get(w)!.push(ms);
        if (m.error || m.result?.isError) problems.push(`${w.name}: ${m.error?.message ?? m.result?.content?.[0]?.text}`);
        return m.result?.content?.[0]?.text ?? "";
      };
      const c = await replay(j, ask);
      // A key's own taste may move a pick, which is its job; the token budget and the plain answers are for everyone.
      if (!w.keyed || saves) problems.push(...c.problems.map((p) => `${w.name}: ${p}`));
      if (!cost.tokens) cost = c;
      times.push(total);
      if (saves) await w.send("tools/call", { name: "taste", arguments: { id: j.calls[0]![1].id, action: "undo" } });
    }
    cells.push(pct(times, 50).toFixed(1).padStart(14));
  }
  calls += cost.calls, used += cost.tokens;
  console.log(`${j.name.padEnd(38)} ${String(cost.calls).padStart(5)} ${String(cost.tokens || "-").padStart(6)} ${cells.join("")}`);
  for (const p of new Set(problems)) fail(p);
}
console.log(`\n${"per call".padEnd(38)}${"".padEnd(13)} ${ways.map((w) => `${pct(each.get(w)!, 50).toFixed(1)} / ${pct(each.get(w)!, 95).toFixed(1)}`.padStart(14)).join("")}   p50 / p95 ms`);
console.log(`${journeys.length} tasks: ${(calls / journeys.length).toFixed(1)} calls and ${Math.round(used / journeys.length)} tokens each on average`);
for (const w of ways) {
  if (w.startMs !== undefined) console.log(`${w.name} starts in ${w.startMs.toFixed(0)}ms`);
  if (w.startMs !== undefined && w.startMs > START) fail(`${w.name} starts slower than ${START}ms`);
  if (pct(each.get(w)!, 95) > P95) fail(`${w.name} p95 is over ${P95}ms`);
  w.close();
}
process.exit(bad ? 1 : 0);
