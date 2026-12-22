#!/usr/bin/env node
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { LOCAL } from "../../../scripts/target.ts";

const [command, portArg] = process.argv.slice(2);
const lock = "bench-results/verify-tastebase.json";
const cli = "dist/cli.mjs";
const read = path => JSON.parse(readFileSync(path, "utf8"));
const git = (...args) => execFileSync("git", args, { encoding: "utf8", timeout: 10_000 }).trimEnd();
assert.equal(process.cwd(), git("rev-parse", "--show-toplevel"), "Run at the Tastebase repo root");

function build() {
  const hash = createHash("sha256");
  const files = git("ls-files", "-z", "--cached", "--others", "--exclude-standard", "--",
    "src", "site/src", "skills/tastebase", "migrations", "scripts", "package.json", "site/package.json", "pnpm-lock.yaml", "site/astro.config.*");
  for (const path of [...files.split("\0").filter(Boolean), cli]) {
    hash.update(path).update("\0").update(existsSync(path) ? readFileSync(path) : "missing").update("\0");
  }
  return { revision: git("rev-parse", "HEAD"), fingerprint: hash.digest("hex") };
}

async function doctor(afterFlows = false) {
  assert.ok(existsSync(lock) && existsSync(LOCAL), "No ready verification run in this checkout");
  const { pid, port, source } = read(lock);
  assert.ok(Number.isInteger(pid) && pid > 1 && Number.isInteger(port) && port > 1023 && port < 65535);
  assert.deepEqual(build(), source, "Checkout or CLI changed. Restart verification.");
  for (const p of [port, port + 1]) {
    const owner = execFileSync("lsof", ["-nP", "-a", "-t", "-iTCP@127.0.0.1:" + p, "-sTCP:LISTEN"], { encoding: "utf8", timeout: 5000 });
    assert.equal(owner.trim(), String(pid), "The verification process must own both ports");
  }
  const { base, secure, cookie, key } = read(LOCAL);
  assert.equal(base, "http://127.0.0.1:" + port);
  assert.equal(secure, "https://127.0.0.1:" + (port + 1));
  assert.ok(cookie && key, "Missing local credentials");
  const request = async (path, headers) => {
    const res = await fetch(base + path, { headers, redirect: "error", signal: AbortSignal.timeout(8000) });
    assert.equal(res.status, 200, path);
    return res;
  };
  const get = async (path, headers) => (await request(path, headers)).json();
  const me = await get("/api/me", { cookie });
  assert.ok(me.user?.name === "Local Tester" && me.log, "Missing account seed or Activity is off");
  assert.equal(me.folders?.length, afterFlows ? 21 : 20, "Unexpected folder count");
  if (afterFlows) {
    assert.ok(me.folders.some(f => f.name === "Flows" && f.libs.includes("base-ui")), "Missing saved folder");
    assert.ok(me.reviews.some(r => r.id === "base-ui" && r.verdict === "never"), "Missing library review");
    assert.equal(me.keys.length, 2, "Missing new agent key");
  }
  assert.ok((await get("/api/pick?q=toast", { authorization: "Bearer " + key })).length, "Invalid key or empty pick");
  assert.ok(Object.keys(await get("/api/stats")).length, "Missing KV stats");
  console.log(JSON.stringify({ base, pid, ...source, folders: me.folders.length, activity: me.log }));
  return { base, get, request };
}

async function published({ get, request }) {
  const { roundups, comparisons, articleJsonLd } = await import("../../../site/src/lib/articles.ts");
  const skill = readFileSync("skills/tastebase/SKILL.md", "utf8");
  assert.equal(await (await request("/skill.md")).text(), skill);
  const index = await get("/.well-known/agent-skills/index.json");
  const entry = index.skills.find(s => s.name === "tastebase");
  assert.equal(entry?.digest, "sha256:" + createHash("sha256").update(skill).digest("hex"));
  const guide = await (await request("/llms.txt")).text();
  for (const command of ["claude plugin install", "codex mcp add", "mcpServers", "tastebase@latest login"])
    assert.ok(guide.includes(command), "Missing setup instruction: " + command);

  const articles = [...roundups, ...comparisons];
  assert.ok(articles.length);
  for (const article of articles) {
    const html = readFileSync("site/dist/client" + article.path + ".html", "utf8");
    const scripts = html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs);
    const graph = Array.from(scripts, match => JSON.parse(match[1])).find(data => data["@graph"]?.some(item => item["@type"] === "FAQPage"));
    assert.deepEqual(graph, articleJsonLd(article), article.path);
  }
  console.log(`PASS skill, discovery digest, setup and ${articles.length} article records`);
}

async function drive(feature, { base, get }) {
  const config = mkdtempSync(join(tmpdir(), "tastebase-cli-"));
  const http = new Client({ name: "verify-http", version: "1" });
  const stdio = new Client({ name: "verify-stdio", version: "1" });
  const transport = new StdioClientTransport({
    command: process.execPath, args: [cli],
    env: { XDG_CONFIG_HOME: config, TASTEBASE_KEY: "", TASTEBASE_URL: base, TASTEBASE_OFFLINE: feature === "catalog" ? "0" : "1" },
  });
  try {
    await http.connect(new StreamableHTTPClientTransport(new URL("/mcp", base)));
    await stdio.connect(transport);
    const brief = "A Swiss grid with a single playful detail, like a rubber stamp. Choose seats on a map. No new packages.";
    const jobs = feature === "catalog"
      ? [["get", { id: "vaul" }, /^Vaul \(vaul\)/], ["trending", { kind: "charts" }, /\(charts\).*\+\d+★/]]
      : [["pick", { need: "bottom sheet", framework: "react" }, /^vaul:/], ["plan", { brief }, /^look: Swiss/]];
    const stats = feature === "catalog" ? await get("/api/stats") : undefined;
    for (const [name, args, expected] of jobs) {
      for (const [channel, client] of [["HTTP", http], ["stdio", stdio]]) {
        console.log(JSON.stringify({ feature, channel, name, args }));
        const r = await client.callTool({ name, arguments: args });
        const result = r.content[0]?.text;
        console.log(JSON.stringify({ channel, result }));
        assert.ok(!r.isError && typeof result === "string");
        assert.match(result, expected);
        if (name === "pick" || name === "get") assert.match(result, /npm i vaul/);
        if (name === "get") {
          assert.match(result, /^usage:/m);
          assert.match(result, /^avoid when:/m);
        }
        if (name === "trending") {
          for (const line of result.split("\n")) {
            const row = /^(\S+) \(charts\): ~?\+(\d+)★ .*as of (\d{4}-\d{2}-\d{2})/.exec(line);
            assert.ok(row, "Expected a dated chart result");
            const entry = stats[row[1]];
            assert.equal(Number(row[2]), entry.starsWeek);
            assert.equal(row[3], entry.starsAsOf ?? entry.updatedAt);
          }
        }
        if (name === "plan") {
          assert.match(result, /keyboard/i);
          assert.match(result, /stamp/i);
          assert.match(result, /seat map/i);
          assert.doesNotMatch(result, /npx |pnpm add |npm i\b/);
        }
      }
    }
    if (feature === "catalog") {
      const { aesthetics } = await import("../../../src/registry/index.ts");
      const expected = aesthetics.map(({ id, family }) => `${id} | ${family ?? id}`).sort();
      for (const client of [http, stdio]) {
        const response = await client.callTool({ name: "get", arguments: { id: "looks" } });
        assert.ok(!response.isError);
        const rows = response.content[0].text.split("\n").slice(2);
        assert.deepEqual(rows.sort(), expected);
      }
      console.log(`HTTP and stdio list all ${expected.length} look IDs and families`);
    }
    if (feature === "advice") {
      for (const [brief, pattern] of [
        ["A checkout with Mantine and a date picker", /@mantine\/dates dayjs/],
        ["Existing shadcn with a date picker", /^npx shadcn@latest add .*calendar popover/],
        ["shadcn radix vega date picker", /init -b radix -p vega/],
      ]) {
        const plan = await get("/api/plan?brief=" + encodeURIComponent(brief));
        const command = plan.items[0]?.pick?.lib.install;
        assert.match(command, pattern);
        assert.doesNotMatch(command, / \| /);
        for (const client of [http, stdio]) {
          const response = await client.callTool({ name: "plan", arguments: { brief } });
          assert.ok(!response.isError && response.content[0].text.includes(command), brief);
        }
        console.log(JSON.stringify({ brief, command }));
      }
      const pick = await get("/api/pick?q=bottom%20sheet");
      const plan = await get("/api/plan?brief=" + encodeURIComponent(brief));
      console.log(JSON.stringify({ feature, channel: "JSON", pick: pick[0]?.lib.id, look: plan.look.name, decisions: plan.decisions, count: plan.items.length }));
      assert.equal(pick[0]?.lib.id, "vaul");
      assert.match(plan.look.name, /^Swiss/);
      assert.ok(!plan.items.length && plan.decisions.some(line => /seat map/i.test(line)));
    }
  } finally {
    await Promise.allSettled([http.close(), stdio.close()]);
    rmSync(config, { recursive: true, force: true });
  }
  console.log("PASS " + feature);
}

if (command === "launch") {
  const port = Number(portArg ?? 16460);
  assert.ok(Number.isInteger(port) && port > 1023 && port < 65535, "Choose two consecutive unprivileged ports");
  assert.ok(!existsSync(LOCAL) && !existsSync(lock), "This checkout already has a local run. Do not replace it.");
  process.umask(0o077);
  mkdirSync("bench-results", { recursive: true });
  writeFileSync(lock, JSON.stringify({ pid: process.pid, port }), { flag: "wx" });
  process.on("exit", () => { if (existsSync(lock) && read(lock).pid === process.pid) rmSync(lock); });
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => {
    if (!existsSync(LOCAL)) process.exit(1);
  });
  execFileSync("pnpm", ["build"], { stdio: "inherit", timeout: 90_000 });
  writeFileSync(lock, JSON.stringify({ pid: process.pid, port, source: build() }));
  process.argv = [process.execPath, "scripts/serve.ts", "--port", String(port)];
  await import("../../../scripts/serve.ts");
} else if (command === "doctor") await doctor(portArg === "--after-flows");
else if (command === "published") await published(await doctor());
else if (command === "advice" || command === "catalog") await drive(command, await doctor());
else throw new Error("Use launch [port], doctor, advice, catalog or published");
