// What a perf tool points at: a URL, or `local` for the copy `pnpm serve` is running, which also has a signed-in account.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** `secure`: the same copy over HTTP/2, as Cloudflare serves it, with a certificate only the bench accepts. `cookie`: a
 *  signed-in browser session. `key`: that account's agent key. */
export type Target = { base: string; secure?: string; cookie?: string; key?: string };
export const LOCAL = join(import.meta.dirname, "../bench-results/local.json");
const PROD = /^(tastebase\.design|tastebase\.ehsanulsiam\.workers\.dev)$/;

/** The first argument that is not a flag. Production is refused: these tools make thousands of requests, and its quota
 *  is shared with real users. */
export function target(args: string[], fallback = "http://localhost:1337"): Target {
  const at = args[0] && !args[0].startsWith("--") ? args[0] : fallback;
  if (at === "local") {
    if (!existsSync(LOCAL)) throw new Error("no local copy is running; start one with `pnpm serve`");
    return JSON.parse(readFileSync(LOCAL, "utf8")) as Target;
  }
  if (PROD.test(new URL(at).host) && !args.includes("--prod")) throw new Error("Refusing to test prod; pass --prod if you really mean it.");
  return { base: at.replace(/\/$/, ""), key: process.env.TASTEBASE_KEY };
}
