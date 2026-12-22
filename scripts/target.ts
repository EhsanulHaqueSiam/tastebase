import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

export type Target = { base: string; secure?: string; cookie?: string; key?: string };
export const LOCAL = join(import.meta.dirname, "../bench-results/local.json");
const loopback = z.url({ protocol: /^https?$/, hostname: /^(?:127\.0\.0\.1|localhost|\[::1\])$/ });
const localTarget = z.object({ base: loopback, secure: loopback, cookie: z.string().min(1), key: z.string().min(1) });

export function target(args: string[], fallback = "http://localhost:1337"): Target {
  const at = args[0] && !args[0].startsWith("--") ? args[0] : fallback;
  if (at === "local") {
    if (!existsSync(LOCAL)) throw new Error("no local copy is running; start one with `pnpm serve`");
    const result = localTarget.safeParse(JSON.parse(readFileSync(LOCAL, "utf8")));
    if (!result.success) throw new Error("Invalid local descriptor. Restart pnpm serve on loopback.");
    return result.data;
  }
  const url = new URL(at);
  const host = url.hostname.replace(/\.+$/, "");
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || /(?:^|\.)tastebase\.design$|^tastebase\.[^.]+\.workers\.dev$/.test(host))
    throw new Error("Refusing a production or invalid target. Use local or a PR preview.");
  return { base: at.replace(/\/$/, ""), key: process.env.TASTEBASE_KEY };
}

export function requireNames(kind: string, requested: string[], available: string[]) {
  const missing = requested.filter(name => !available.includes(name));
  if (missing.length) throw new Error(`Unknown ${kind}: ${missing.join(", ")}. Choose from ${available.join(", ")}.`);
}
