import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export type Target = { base: string; secure?: string; cookie?: string; key?: string };
export const LOCAL = join(import.meta.dirname, "../bench-results/local.json");
const PROD = /^(tastebase\.design|tastebase\.ehsanulsiam\.workers\.dev)$/;

export function target(args: string[], fallback = "http://localhost:1337"): Target {
  const at = args[0] && !args[0].startsWith("--") ? args[0] : fallback;
  if (at === "local") {
    if (!existsSync(LOCAL)) throw new Error("no local copy is running; start one with `pnpm serve`");
    return JSON.parse(readFileSync(LOCAL, "utf8")) as Target;
  }
  if (PROD.test(new URL(at).host) && !args.includes("--prod")) throw new Error("Refusing to test prod; pass --prod if you really mean it.");
  return { base: at.replace(/\/$/, ""), key: process.env.TASTEBASE_KEY };
}
