import assert from "node:assert/strict";
import { test } from "node:test";
import { aesthetics, libraries } from "./registry/index.ts";
import { warmUp } from "./warm.ts";

test("warming up does nothing a Worker forbids at startup: no I/O, timers or random numbers", async (t) => {
  const banned = (name: string) => () => { throw new Error(`${name} runs at Worker startup`); };
  for (const name of ["fetch", "setTimeout", "setInterval", "setImmediate"] as const) t.mock.method(globalThis, name, banned(name) as never);
  t.mock.method(Math, "random", banned("Math.random"));
  for (const name of ["getRandomValues", "randomUUID"] as const) t.mock.method(crypto, name, banned(name) as never);
  await warmUp(libraries, aesthetics);
});

test("the Worker warms up and loads the MCP route before its first request", async () => {
  const { readFileSync } = await import("node:fs");
  const worker = readFileSync(new URL("../site/src/worker.ts", import.meta.url), "utf8");
  assert.match(worker, /^import "\.\/pages\/mcp\.ts";$/m);
  assert.match(worker, /^await warmUp\(/m);
});
