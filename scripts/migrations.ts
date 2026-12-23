import { execFileSync } from "node:child_process";
import { basename } from "node:path";

const base = process.argv[2];
if (!base) throw new Error("Pass the commit before these migrations.");
const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" }).trimEnd();
const previous = git("ls-tree", "-r", "--name-only", base, "--", "migrations").split("\n").filter(f => f.endsWith(".sql"));
let last = Number(basename(previous.at(-1) ?? "").slice(0, 4));
const diff = git("diff", "--name-status", "--no-renames", base, "HEAD", "--", "migrations");
for (const line of diff.split("\n").filter(Boolean)) {
  const [change, path] = line.split("\t");
  const version = /^migrations\/(\d{4})_[a-z0-9_]+\.sql$/.exec(path ?? "");
  if (change !== "A" || !version || Number(version[1]) <= last)
    throw new Error(`Preserve deployed migrations. Add a new numbered SQL file after ${last} instead of changing ${path}.`);
  last = Number(version[1]);
}
