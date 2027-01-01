import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { test } from "node:test";
import { problems } from "../scripts/pr-check.ts";
import { refuseProdDestroy, refuseUnmerged } from "../scripts/stage.ts";
import { target } from "../scripts/target.ts";

test("performance tools refuse live targets before opening a browser or sending requests", () => {
  for (const url of ["https://tastebase.design", "https://TASTEBASE.design.:8443", "https://www.tastebase.design", "https://tastebase.ehsanulsiam.workers.dev"])
    assert.throws(() => target([url, "--prod"]), /production/i, url);
  assert.equal(target(["http://127.0.0.1:1337/"]).base, "http://127.0.0.1:1337");
  assert.equal(target(["https://tastebase-pr-91.ehsanulsiam.workers.dev"]).base, "https://tastebase-pr-91.ehsanulsiam.workers.dev");
});

test("a typo cannot silently drop a page or browser flow", () => {
  for (const args of [["scripts/flows.ts", "http://localhost:1", "palete"], ["scripts/bench.ts", "http://localhost:1", "--only", "brows"]]) {
    const result = spawnSync(process.execPath, args, { encoding: "utf8", timeout: 10_000, env: { ...process.env, CHROMIUM: "/does-not-exist" } });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Unknown (flow|page)/);
  }
});

test("local start and teardown name the same development stage, even with a production default", t => {
  const cwd = mkdtempSync(join(tmpdir(), "stage-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, "site"));
  mkdirSync(join(cwd, "scripts"));
  for (const file of ["ready.sh", "with-env.sh", "dev-stage.sh"]) copyFileSync(join("scripts", file), join(cwd, "scripts", file));
  const stub = join(cwd, "alchemy");
  writeFileSync(stub, '#!/bin/sh\nprintf "%s\\n" "$@"\n', { mode: 0o700 });

  const commands = JSON.parse(readFileSync("package.json", "utf8")).scripts;
  for (const command of ["dev", "destroy:dev"]) {
    const run = spawnSync("sh", ["-c", commands[command]], { cwd, env: { PATH: cwd + ":/usr/bin:/bin", USER: "local.user", ALCHEMY_STAGE: "prod" }, encoding: "utf8", timeout: 5000 });
    assert.equal(run.status, 0);
    assert.match(run.stdout, /--stage\ndev_local-user\n/);
    assert.doesNotMatch(run.stdout, /prod/);
  }
});

test("verification only accepts local profiles and a valid pair of unprivileged ports", () => {
  for (const args of [["https://tastebase.design"], ["--port"], ["--port", "1023"], ["--port", "65535"], ["--quick", "--full"]]) {
    const result = spawnSync("bash", ["scripts/verify.sh", ...args], { encoding: "utf8", timeout: 5000 });
    assert.equal(result.status, 2, args.join(" "));
    assert.match(result.stderr, /Usage: pnpm verify/);
  }
});

test("every file an Astro page imports exists", () => {
  // tsc skips .astro files, so a deleted component would first fail in the deploy.
  const dir = new URL("../site/src/", import.meta.url);
  const pages = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".astro"));
  assert.ok(pages.length > 20);
  const missing = pages.flatMap((page) =>
    [...readFileSync(new URL(encodeURI(page), dir), "utf8").matchAll(/^\s*import\s(?:[^"';]*\sfrom\s)?["'](\.{1,2}\/[^"'?]+)["']/gm)]
      .filter(([, path]) => !existsSync(new URL(path!, new URL(encodeURI(page), dir))))
      .map(([, path]) => `${page}: ${path}`));
  assert.deepEqual(missing, []);
});

test("production cannot be destroyed, however its stage is named", () => {
  for (const argv of [["destroy", "--stage", "prod"], ["destroy", "--stage=prod", "--yes"]]) assert.throws(() => refuseProdDestroy(argv, {}), /production/);
  assert.throws(() => refuseProdDestroy(["destroy"], { ALCHEMY_STAGE: "prod" }), /production/);
  refuseProdDestroy(["destroy", "--stage", "pr-9"], { ALCHEMY_STAGE: "prod" });
  refuseProdDestroy(["deploy", "--stage", "prod"], {});
  assert.match(readFileSync("alchemy.run.ts", "utf8"), /^refuseProdDestroy\(process\.argv\);$/m);
});

test("a local production deploy needs a clean checkout of a commit on origin/main", t => {
  const dir = mkdtempSync(join(tmpdir(), "release-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (cwd: string, ...args: string[]) => assert.equal(spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@x.dev", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8" }).status, 0, args.join(" "));
  const origin = join(dir, "origin"), work = join(dir, "work");
  git(dir, "init", "-q", "-b", "main", origin);
  git(origin, "commit", "-q", "--allow-empty", "-m", "one");
  git(dir, "clone", "-q", origin, work);
  refuseUnmerged(work);
  writeFileSync(join(work, "draft.txt"), "x");
  assert.throws(() => refuseUnmerged(work), /clean checkout/);
  git(work, "add", "."), git(work, "commit", "-q", "-m", "two");
  assert.throws(() => refuseUnmerged(work), /Merge first/);
});

test("commands wait for worktree setup, and stop with its log when it failed", t => {
  const cwd = mkdtempSync(join(tmpdir(), "ready-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, "scripts")), mkdirSync(join(cwd, ".t3"));
  copyFileSync("scripts/ready.sh", join(cwd, "scripts/ready.sh"));
  const run = () => spawnSync("sh", ["scripts/ready.sh", "echo", "ran"], { cwd, encoding: "utf8", timeout: 10_000, env: { ...process.env, READY_TRIES: "1" } });
  assert.equal(run().stdout, "ran\n");
  writeFileSync(join(cwd, ".t3/setup-running"), String(process.pid));
  const blocked = run();
  assert.deepEqual([blocked.status, blocked.stdout], [1, ""]);
  assert.match(blocked.stderr, /still running/);
  writeFileSync(join(cwd, ".t3/setup-running"), "999999");
  assert.equal(run().stdout, "ran\n", "a dead setup does not block");
  writeFileSync(join(cwd, ".t3/setup-failed"), "setup exited with 1: no network");
  assert.deepEqual([run().status, run().stdout], [1, ""]);
  assert.match(run().stderr, /no network/);
});

test("a PR has a conventional title, and one that moves picks or budgets says so", () => {
  const pr = (title: string, body = "", files: string[] = []) => problems({ title, body, files }).length;
  assert.equal(pr("fix(site): keep the grid"), 0);
  assert.equal(pr("Fix the grid"), 1);
  assert.equal(pr("feat(registry): add x", "Adds x.", ["src/engine.test.ts.snapshot"]), 1);
  assert.equal(pr("feat(registry): add x", "x now ranks first for toasts.", ["src/engine.test.ts.snapshot"]), 0);
});

test("lint fails on the bugs it is there for, passes their fixes, and never warns", t => {
  const cases: [rule: string, file: string, bug: string, fix: string][] = [
    ["typescript(no-floating-promises)", "ts", "declare const save: () => Promise<void>;\nexport const go = () => { save(); };", "declare const save: () => Promise<void>;\nexport const go = async () => { await save(); };"],
    ["typescript(no-misused-promises)", "ts", "declare const ready: () => Promise<boolean>;\nexport const go = () => (ready() ? 1 : 2);", "declare const ready: () => Promise<boolean>;\nexport const go = async () => ((await ready()) ? 1 : 2);"],
    ["typescript(await-thenable)", "ts", "export const go = async (n: number) => { await n; };", "export const go = async (n: Promise<number>) => { await n; };"],
    ["typescript(switch-exhaustiveness-check)", "ts", 'export const go = (x: "a" | "b") => { switch (x) { case "a": return 1; } return 0; };', 'export const go = (x: "a" | "b") => { switch (x) { case "a": return 1; case "b": return 2; } };'],
    ["react-hooks(exhaustive-deps)", "tsx", 'import { useEffect } from "react";\nexport function A({ id }: { id: string }) { useEffect(() => { document.title = id; }, []); return null; }', 'import { useEffect } from "react";\nexport function A({ id }: { id: string }) { useEffect(() => { document.title = id; }, [id]); return null; }'],
    ["react(hooks)", "tsx", 'import { useState } from "react";\nexport function A({ on }: { on: boolean }) { if (on) useState(0); return null; }', 'import { useState } from "react";\nexport function A() { useState(0); return null; }'],
    ["react(button-has-type)", "tsx", "export const A = () => <button>Save</button>;", 'export const A = () => <button type="button">Save</button>;'],
  ];
  const cwd = mkdtempSync(join(tmpdir(), "lint-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  writeFileSync(join(cwd, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, jsx: "react-jsx", module: "preserve", lib: ["ES2023", "DOM"], types: [] } }));
  cases.forEach(([, ext, bug, fix], i) => (writeFileSync(join(cwd, `${i}-bug.${ext}`), bug), writeFileSync(join(cwd, `${i}-fix.${ext}`), fix)));
  const oxlint = (...args: string[]) => spawnSync("node_modules/.bin/oxlint", ["-c", "oxlint.config.ts", ...args], { encoding: "utf8", timeout: 60_000 });

  const run = oxlint("-f", "json", cwd);
  assert.equal(run.status, 1, run.stderr);
  const hits: string[] = JSON.parse(run.stdout).diagnostics.map((d: { filename: string; code: string }) => `${basename(d.filename)} ${d.code}`);
  assert.deepEqual(hits.toSorted(), cases.map(([rule, ext], i) => `${i}-bug.${ext} ${rule}`).toSorted());

  const config = oxlint("--print-config").stdout;
  assert.match(config, /"deny"|"error"/);
  assert.doesNotMatch(config, /"warn"/, "Set the rule to error or off in oxlint.config.ts: a warning fails nothing.");
  assert.match(JSON.parse(readFileSync("package.json", "utf8")).scripts.check, /\blint\b/, "pnpm check runs lint");
});
