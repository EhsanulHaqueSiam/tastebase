// Smoke-tests a running tastebase: pages, JSON API, and every MCP tool over HTTP, with token estimates.
//   pnpm probe http://localhost:1338          local (`pnpm dev` prints the port)
//   pnpm probe https://tastebase.design --quiet
// Exits non-zero on any failure, so CI uses it after deploys.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { target } from "./target.ts";

const [at = "http://localhost:1337", ...flags] = process.argv.slice(2);
const base = at === "local" ? target([at]).base : at; // not target() for every URL: CI probes prod after a deploy
const quiet = flags.includes("--quiet");
const tokens = (s: string) => Math.round(s.length / 4);
let failed = 0;
const check = (ok: boolean, label: string, detail = "") => {
  if (!ok) failed++;
  if (!ok || !quiet) console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail ? `  ${detail}` : ""}`);
};

// A stage's first deploy answers 404 (Cloudflare error 1042) until its new workers.dev hostname is live, and it goes live
// server by server: one answer proves nothing, so wait for ten in a row, a second apart.
if (flags.includes("--wait"))
  for (let ok = 0, end = Date.now() + 180_000; ok < 10 && Date.now() < end; await new Promise((r) => setTimeout(r, 1000))) ok = (await fetch(`${base}/api/pick?q=toast`, { headers: { connection: "close" } }).then((r) => r.ok, () => false)) ? ok + 1 : 0;

for (const [path, type] of [["/", "text/html"], ["/browse/vaul", "text/html"], ["/api/pick?q=toast", "application/json"], ["/shots/vaul.webp", "image/webp"]] as const) {
  const r = await fetch(base + path).catch((e: Error) => e);
  check(!(r instanceof Error) && r.ok && (r.headers.get("content-type") ?? "").startsWith(type), `GET ${path}`, r instanceof Error ? r.message : String(r.status));
}

// Email sign-up exists only under `pnpm dev` (site/src/lib/auth.ts); a deployed copy must refuse it.
if (!/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(base)) {
  const r = await fetch(new URL("/api/auth/sign-up/email", base), { method: "POST", headers: { "content-type": "application/json", origin: new URL(base).origin }, body: JSON.stringify({ email: "probe@example.test", password: "x", name: "probe" }) }).catch((e: Error) => e);
  // Exactly better-auth's refusal, or no auth at all. The password is too short, so an open sign-up answers
  // PASSWORD_TOO_SHORT every run and never creates a user (better-auth checks the email's format first, then whether
  // sign-up is on, then the password).
  const body = r instanceof Error ? "" : await r.text();
  check(!(r instanceof Error) && (r.status === 404 || (r.status === 400 && body.includes("SIGN_UP_DISABLED"))), "email sign-up refused", r instanceof Error ? r.message : `${r.status} ${body.slice(0, 80)}`);
}

const client = new Client({ name: "tastebase-probe", version: "0" });
try {
  await client.connect(new StreamableHTTPClientTransport(new URL("/mcp", base)));
  const { tools } = await client.listTools();
  check(["get", "pick", "plan", "trending", "taste"].every((n) => tools.some((t) => t.name === n)), "MCP tools", `${tools.map((t) => t.name).join(", ")} (~${tokens(JSON.stringify(tools))} tokens of schema)`);
  const calls: [string, Record<string, unknown>, RegExp][] = [
    ["plan", { brief: "iOS-feel habit tracker with a bottom sheet and animated stats" }, /^interaction (\([^)]*\) )?-> vaul/m],
    ["pick", { need: "copy button that confirms" }, /^torph:/],
    ["get", { id: "sonner" }, /^Sonner \(sonner\)/],
    ["trending", {}, /\S/],
    // No key here, so nothing is written: the tool says so.
    ["taste", { id: "sonner", action: "hide" }, /^Not saved: /],
  ];
  for (const [name, args, expect] of calls) {
    const r = await client.callTool({ name, arguments: args });
    const text = (r.content as { type: string; text: string }[])[0]?.text ?? "";
    check(expect.test(text), `MCP ${name}`, `~${tokens(text)} tokens`);
    if (!quiet) console.log(text.split("\n").slice(0, 4).map((l) => `     ${l.slice(0, 140)}`).join("\n"));
  }
} catch (e) {
  check(false, "MCP", (e as Error).message);
} finally {
  await client.close().catch(() => {});
}

console.log(failed ? `${failed} check(s) failed against ${base}` : `all checks passed against ${base}`);
process.exit(failed ? 1 : 0);
