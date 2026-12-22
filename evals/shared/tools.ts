// The local tool adapter for a scratch project. Each invocation uses the same stateless server as a hosted request.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../../src/mcp.ts";
import { aesthetics, libraries } from "../../src/registry/index.ts";
import { readProject, type Call } from "./agent.ts";

export async function connect() {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer(libraries, aesthetics, "local").connect(a);
  const client = new Client({ name: "studio", version: "1" });
  await client.connect(b);
  return client;
}

export async function invoke(dir: string, [name, raw = "{}"]: string[]) {
  const log = (call: Call) => appendFileSync(join(dir, "calls.jsonl"), JSON.stringify(call) + "\n");
  const skill = join(dir, "SKILL.md");
  if (name === "skill" && existsSync(skill)) {
    const result = readFileSync(skill, "utf8");
    log({ name: "Skill", input: { skill: "tastebase" }, result, tastebase: false });
    return console.log(result);
  }
  if (!name) throw new Error("Expected a tool name and JSON arguments");
  const input = JSON.parse(raw);
  const client = await connect();
  try {
    const before = readFileSync(join(dir, "initial.json"), "utf8");
    if (JSON.stringify(readProject(join(dir, "app"))) !== before) log({ name: "Edit", input: {}, result: "", tastebase: false });
    const response = CallToolResultSchema.parse(await client.callTool({ name, arguments: input }));
    const result = response.content.map(c => c.type === "text" ? c.text : "").join("\n");
    log({ name, input, result, tastebase: true });
    console.log(result);
  } finally {
    await client.close();
  }
}
