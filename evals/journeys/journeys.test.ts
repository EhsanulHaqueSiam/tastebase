import assert from "node:assert/strict";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer, type Taste } from "../../src/mcp.ts";
import { aesthetics, libraries } from "../../src/registry/index.ts";
import { journeys, replay, type Ask } from "./journeys.ts";

/** An agent's connection with a key, so `taste` saves; stats are made up, since the cron's never reach a test. */
function agent(): Ask {
  const hide = new Set<string>();
  const taste: Taste = { hide, like: new Set(), save: async (id, action) => void (action === "hide" && hide.add(id)) };
  const libs = libraries.map((l, i) => ({ ...l, stats: { stars: 1000 + i, starsWeek: 5 + (i % 7) } }));
  return async ([name, args]) => {
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createServer(libs, aesthetics, "test", undefined, taste).connect(a); // a fresh server per call, as /mcp does
    const client = new Client({ name: "journeys", version: "0" });
    await client.connect(b);
    const { content } = await client.callTool({ name, arguments: args });
    await client.close();
    return (content as { text?: string }[])[0]?.text ?? "";
  };
}

for (const j of journeys) test(`agent journey: ${j.name}`, async () => assert.deepEqual((await replay(j, agent())).problems, []));
