/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../../../src/mcp.ts";
import { aesthetics, libraries } from "../../../src/registry/index.ts";
import { scrub, send } from "./sentry.ts";

const DSN = "https://key@o1.ingest.us.sentry.io/1";

async function sent(error: unknown, dsn?: string) {
  const bodies: string[] = [], real = globalThis.fetch;
  globalThis.fetch = async (_, init) => (bodies.push(typeof init?.body === "string" ? init.body : new TextDecoder().decode(init?.body as Uint8Array)), new Response("{}"));
  try {
    await send(error, { side: "worker", route: "/f/k3yless" }, dsn);
  } finally {
    globalThis.fetch = real;
  }
  return bodies;
}

test("an error report names the error, its place in the code and the route, and nothing about the person", async () => {
  const error = new TypeError("GET https://tastebase.design/api/plan?brief=my+secret+app failed for tb_sk_madeup", { cause: new Error("folder /f/k3yless is gone") });
  const [body, ...more] = await sent(error, DSN);
  assert.equal(more.length, 0);
  const event = JSON.parse(body!.split("\n")[2]!);
  assert.deepEqual(Object.keys(event).sort(), ["environment", "event_id", "exception", "level", "platform", "sdk", "tags", "timestamp"]);
  assert.deepEqual(event.tags, { side: "worker", route: "/f/[id]" });
  assert.deepEqual(event.exception.values.map((v: { type: string; value: string }) => `${v.type}: ${v.value}`), ["Error: folder /f/[id] is gone", "TypeError: GET https://tastebase.design/api/plan failed for [key]"]);
  assert.ok(event.exception.values[1].stacktrace.frames.some((f: { filename: string }) => f.filename.endsWith("sentry.test.ts")));
  assert.equal(event.sdk.settings.infer_ip, "never");
  assert.doesNotMatch(body!, /secret|k3yless|tb_sk_/);
});

test("a build without a DSN sends nothing", async () => {
  assert.deepEqual(await sent(new Error("x"), ""), []);
});

test("a mail error keeps the address it quotes to itself, and a package version is not an address", () => {
  assert.equal(scrub("550 <ana.b+ui@mail.example.co.uk>: rejected"), "550 <[email]>: rejected");
  assert.equal(scrub("https://unpkg.com/vaul@1.1.2/dist/index.mjs"), "https://unpkg.com/vaul@1.1.2/dist/index.mjs");
});

test("text that failed to parse stays out of the message", () => {
  let message = "";
  try { JSON.parse("a calm journaling app"); } catch (e) { message = (e as Error).message; }
  assert.match(message, /journaling|calm/);
  assert.doesNotMatch(scrub(message), /journaling|calm/);
});

test("an MCP tool that throws is reported, though the agent gets an ordinary answer", async () => {
  const errors: unknown[] = [], down = new Error("D1 is down");
  const [a, b] = InMemoryTransport.createLinkedPair();
  const taste = { hide: new Set<string>(), like: new Set<string>(), save: () => Promise.reject(down) };
  await createServer(libraries, aesthetics, "test", undefined, taste, undefined, undefined, (e) => errors.push(e)).connect(a);
  const client = new Client({ name: "sentry", version: "0" });
  await client.connect(b);
  assert.equal((await client.callTool({ name: "taste", arguments: { id: "sonner", action: "hide" } })).isError, true);
  await client.close();
  assert.deepEqual(errors, [down]);
});
