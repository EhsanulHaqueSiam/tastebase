// What a Worker does once at startup, which has its own CPU limit (1 second), so that no request pays for it: parses the
// registry into the engine's caches, compiles the tool schemas and lets V8 see each path once, by answering one call of
// every kind in memory. A first `plan` costs about a third of what it does cold (pnpm cpu, "cold isolate").
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import type { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";
import { createServer } from "./mcp.ts";
import type { Aesthetic, Library } from "./registry/schema.ts";

const CALLS: [string, Record<string, unknown>][] = [
  // Names a job of most kinds, so most of the registry is parsed.
  ["plan", { brief: "AI chat app landing page with charts, a data table, toasts, a command menu, a drawer, animated stats and a shader hero, no 3d" }],
  ["pick", { need: "copy button that confirms" }],
  ["get", { id: "sonner" }],
  ["trending", {}],
];

/** Startup code may not do I/O, set timers or draw random numbers, so this talks to the server directly: the HTTP
 *  transport draws a random id for every request. */
export async function warmUp(libs: Library[], looks: Aesthetic[]) {
  const waiting = new Map<number, () => void>();
  const transport: Transport = {
    start: async () => {},
    close: async () => {},
    send: async (m: JSONRPCMessage) => {
      if ("id" in m && typeof m.id === "number") waiting.get(m.id)?.();
    },
  };
  await createServer(libs, looks, "0").connect(transport);
  const call = (id: number, method: string, params: Record<string, unknown>) =>
    new Promise<void>((done) => {
      waiting.set(id, done);
      transport.onmessage?.({ jsonrpc: "2.0", id, method, params });
    });
  await call(0, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "warm-up", version: "0" } });
  await call(1, "tools/list", {});
  for (const [i, [name, args]] of CALLS.entries()) await call(i + 2, "tools/call", { name, arguments: args });
}
