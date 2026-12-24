import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { checkThread, T3_MODEL } from "./shared/t3.ts";
import { config, threadIds } from "./shared/threads.ts";

const args = process.argv.slice(2);
const ids = threadIds(args.length ? args.join(",") : undefined);
if (!ids.length) throw new Error("Pass one or more dedicated T3 scratch thread ids: empty Codex threads made for this with t3_thread_launch and scratch: true, never a personal chat.");
for (const id of ids) {
  const raw = execFileSync("t3", ["thread", "show", id, "--messages", "1", "--json"], { encoding: "utf8", timeout: 10_000, stdio: ["ignore", "pipe", "pipe"] });
  checkThread(JSON.parse(raw), id);
}
mkdirSync(dirname(config), { recursive: true });
writeFileSync(config, ids.join("\n") + "\n", { mode: 0o600 });
console.log(`Configured ${ids.length} scratch thread(s) for ${T3_MODEL} in this checkout. Run pnpm eval.`);
