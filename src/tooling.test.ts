import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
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
  for (const file of ["with-env.sh", "dev-stage.sh"]) copyFileSync(join("scripts", file), join(cwd, "scripts", file));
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
