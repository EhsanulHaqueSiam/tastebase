import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { ledger, type Flags } from "./ledger.ts";
import { checkThread, completedReply, prepare, T3_MODEL } from "./t3.ts";
import { scratchPool, threadIds } from "./threads.ts";

test("only distinct, idle scratch threads on the recorded model can take a case", () => {
  const thread = { threadId: "studio", model: T3_MODEL, status: "idle", worktreePath: "/home/work/scratch/studio", latestRunId: "previous", providerInstanceId: "codex" };
  assert.deepEqual(threadIds("studio,workshop\n"), ["studio", "workshop"]);
  assert.throws(() => threadIds("studio,studio"));
  assert.throws(() => threadIds("--help"));
  for (const bad of [{ threadId: "other" }, { status: "running" }, { status: "waiting" }, { worktreePath: "/app" }, { model: "different" }, { providerInstanceId: "other" }])
    assert.throws(() => checkThread({ thread: { ...thread, ...bad } }, "studio"));
  const idle = checkThread({ thread }, "studio");
  const reply = { threadId: "studio", runId: "next", status: "completed", error: null, reply: "Done" };
  assert.equal(completedReply(reply, idle), "Done");
  for (const bad of [{ status: "failed" }, { threadId: "other" }, { runId: "previous" }, { error: "timeout" }, { reply: " " }])
    assert.throws(() => completedReply({ ...reply, ...bad }, idle));
});

test("a fresh project records real calls and detects edits made before the first pick", async () => {
  for (const skill of [false, true]) {
    const { dir, app, message } = await prepare({ "src/App.tsx": "export default 1" }, "Add a toast", skill);
    try {
      assert.equal(message.includes("Available skill: tastebase"), skill);
      const tool = (...args: string[]) => execFileSync(process.execPath, ["../tools.mjs", ...args], { cwd: app, encoding: "utf8", timeout: 15_000, stdio: ["ignore", "pipe", "pipe"] });
      if (skill) assert.match(tool("skill"), /Skill version/);
      else assert.doesNotMatch(tool("skill"), /Skill version/);
      writeFileSync(join(app, "src/App.tsx"), "export default 2");
      assert.match(tool("pick", '{"need":"toast"}'), /^sonner:/);
      assert.match(tool("taste", '{"id":"sonner","action":"hide"}'), /^Not saved/);
      const calls = readFileSync(join(dir, "calls.jsonl"), "utf8").trim().split("\n").map(line => JSON.parse(line));
      assert.deepEqual(calls.filter(c => c.tastebase && c.name !== "skill").map(c => c.name), ["pick", "taste"]);
      assert.equal(calls.some(c => c.name === "Skill"), skill);
      assert.equal(calls[calls.findIndex(c => c.name === "pick") - 1]?.name, "Edit");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("the new runner keeps an independent record and cannot bless a failing first sample", async t => {
  t.mock.method(console, "log", () => {});
  const dir = mkdtempSync(join(tmpdir(), "history-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, "baseline.json"), "untouched");
  const flags: Flags = { check: false, jobs: 1, case: [], accept: false, force: false };
  let runs = 0;
  const suite = {
    name: "demo", cases: [{ id: "one" }], dir, baseline: "t3.json", model: T3_MODEL, replay: false,
    agent: () => "prompt", grader: () => "checks",
    run: async () => ({ stamp: String(++runs), calls: [], usd: 0 }),
    grade: async () => ({ fails: ["wrong tool"] }),
  };
  assert.equal((await ledger(suite, { ...flags, check: true })).problems, 1);
  assert.equal(runs, 0);
  assert.equal((await ledger(suite, flags)).problems, 1);
  assert.equal(runs, 2);
  assert.equal((await ledger(suite, { ...flags, force: true })).problems, 1);
  assert.equal(runs, 2);
  await assert.rejects(ledger(suite, { ...flags, jobs: 0 }), /positive integer/);
  await assert.rejects(ledger({ ...suite, model: "other" }, flags), /Unexpected model/);
  assert.equal(readFileSync(join(dir, "baseline.json"), "utf8"), "untouched");
});

test("a busy thread leaves the queue while another finishes the remaining cases", async () => {
  const take = scratchPool(["a", "b"]);
  const failed = take(async () => { throw new Error("busy"); });
  const next = () => take(async id => id);
  const successes = Promise.all([next(), next(), next()]);
  await assert.rejects(failed, /busy/);
  assert.deepEqual(await successes, ["b", "b", "b"]);
  const last = take(async () => { throw new Error("timeout"); });
  const waiting = next();
  await assert.rejects(last, /timeout/);
  await assert.rejects(waiting, /No available/);
  await assert.rejects(next(), /No available/);
});
