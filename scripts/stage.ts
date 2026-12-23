import { spawnSync } from "node:child_process";

/** Production is never destroyed from a command line, whichever way the stage is named. */
export function refuseProdDestroy(argv: string[], env: Record<string, string | undefined> = process.env) {
  if (!argv.includes("destroy")) return;
  const at = argv.findIndex((a) => a === "--stage" || a.startsWith("--stage="));
  const stage = at < 0 ? env.ALCHEMY_STAGE : argv[at]!.includes("=") ? argv[at]!.slice(8) : argv[at + 1];
  if (stage === "prod") throw new Error("Refusing to destroy production.");
}

/** `pnpm run deploy` ships what main holds, as the Deploy workflow does: committed, merged and nothing else. */
export function refuseUnmerged(cwd = process.cwd()) {
  const git = (...args: string[]) => spawnSync("git", args, { cwd, encoding: "utf8", timeout: 30_000 });
  if (git("fetch", "--quiet", "origin", "main").status !== 0) throw new Error("Could not fetch origin/main to compare with.");
  if (git("status", "--porcelain").stdout.trim()) throw new Error("Production deploys from a clean checkout. Commit or remove your changes.");
  if (git("merge-base", "--is-ancestor", "HEAD", "origin/main").status !== 0) throw new Error("Production deploys only commits on origin/main. Merge first.");
}
