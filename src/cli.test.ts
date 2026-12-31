import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

type Seen = { method?: string; url?: string; auth?: string; body: string };

async function site(t: TestContext, answer: (r: Seen) => unknown) {
  const seen: Seen[] = [];
  const reply = async (req: IncomingMessage, res: ServerResponse) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const r = { method: req.method, url: req.url, auth: req.headers.authorization, body };
    seen.push(r);
    res.setHeader("content-type", "application/json").end(JSON.stringify(answer(r)));
  };
  const server = createServer((req, res) => void reply(req, res));
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const home = mkdtempSync(join(tmpdir(), "cli-"));
  t.after(() => { server.close(); rmSync(home, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  // Nothing opens a real browser: every opener on PATH is a stub.
  for (const opener of ["open", "xdg-open"]) writeFileSync(join(home, opener), "#!/bin/sh\n", { mode: 0o700 });
  return { seen, home, env: { PATH: home, HOME: home, XDG_CONFIG_HOME: home, TASTEBASE_URL: base, TASTEBASE_KEY: "" } };
}
const cli = ["--experimental-strip-types", "--no-warnings", "src/cli.ts"];

async function agent(t: TestContext, env: Record<string, string>) {
  const client = new Client({ name: "cli-test", version: "0" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: cli, env }));
  t.after(() => client.close());
  return client;
}

test("signed out, a brief never leaves the machine", async (t) => {
  const { seen, env } = await site(t, () => ({}));
  const client = await agent(t, env);
  for (const [name, args] of [["plan", { brief: "zanzibar payroll dashboard with charts" }], ["pick", { need: "zanzibar toast" }], ["trending", {}]] as const) await client.callTool({ name, arguments: args });
  assert.ok(seen.length, "trending reads the public stats");
  assert.deepEqual(seen.filter((r) => r.method !== "GET" || /zanzibar/i.test(r.url! + r.body)), []);
});

test("signed in, capture still runs in local Chrome and the key travels only in the Authorization header", async (t) => {
  const key = "test-agent-key";
  const { seen, env } = await site(t, (r) => {
    const m = JSON.parse(r.body || "{}");
    return { jsonrpc: "2.0", id: m.id, result: m.method === "initialize" ? { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "stub", version: "0" } } : { content: [] } };
  });
  const client = await agent(t, { ...env, TASTEBASE_KEY: key });
  const r = await client.callTool({ name: "capture", arguments: { url: "ftp://internal.example" } });
  assert.match((r.content as { text: string }[])[0]!.text, /takes an http\(s\) URL/);
  await client.callTool({ name: "pick", arguments: { need: "toast" } });
  assert.ok(seen.every((s) => !/internal\.example/.test(s.body)), "capture reached the server");
  assert.ok(seen.length && seen.every((s) => s.auth === `Bearer ${key}` && !(s.url! + s.body).includes(key)));
});

test("login prints a code to compare and keeps the claiming secret out of the approval link", async (t) => {
  const { seen, env } = await site(t, (r) => (r.method === "POST" ? { key: "made-key" } : { name: "ana" }));
  const child = spawn(process.execPath, [...cli, "login"], { env, stdio: ["ignore", "pipe", "inherit"] });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  assert.equal(await new Promise((ok) => child.on("close", ok)), 0);
  const { secret } = JSON.parse(seen.find((r) => r.method === "POST")!.body) as { secret: string };
  assert.ok(secret.length >= 32 && !out.includes(secret), "the secret was printed");
  assert.equal(new URL(/Open (\S+)/.exec(out)![1]!).searchParams.get("id"), createHash("sha256").update(secret).digest("hex"));
  assert.match(out, /approve the code \S+/);
});

test("the published CLI answers with nothing installed beside it, and ships the licenses of what it bundles", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "published-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const built = spawnSync("node_modules/.bin/tsdown", ["--out-dir", dir], { encoding: "utf8", timeout: 60_000 });
  assert.equal(built.status, 0, built.stderr);
  assert.ok(!existsSync(join(dir, "node_modules")));
  assert.equal(JSON.parse(readFileSync("package.json", "utf8")).dependencies, undefined, "a runtime dependency makes every `npx tastebase` download it: bundle it in tsdown.config.ts");
  const client = new Client({ name: "cli-test", version: "0" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(dir, "cli.mjs")], cwd: dir, env: { HOME: dir, XDG_CONFIG_HOME: dir, TASTEBASE_OFFLINE: "1" } }));
  t.after(() => client.close());
  const { content } = await client.callTool({ name: "pick", arguments: { need: "toast" } });
  assert.match((content as { text: string }[])[0]!.text, /^sonner/m);
  assert.match(readFileSync(join(dir, "THIRD-PARTY-LICENSES.txt"), "utf8"), /^@modelcontextprotocol\/sdk@/m);
});
