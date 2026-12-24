import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { z } from "zod";

const event = z.object({ pull_request: z.object({ title: z.string(), body: z.string().nullable(), base: z.object({ sha: z.string() }) }) });

export function problems({ title, body, files }: { title: string; body: string; files: string[] }) {
  const out: string[] = [];
  if (!/^(feat|fix|perf|refactor|test|docs|chore|build|ci|style|revert)(\([\w-]+\))?!?: \S/.test(title)) out.push(`Write the title as a Conventional Commit, like "feat(registry): add tanstack table". It is "${title}".`);
  const moved = files.filter((f) => ["src/engine.test.ts.snapshot", "src/budget.test.ts"].includes(f));
  if (moved.length && !/\b(picks?|rank\w*|budgets?|tokens?)\b/i.test(body)) out.push(`${moved.join(" and ")} changed. Say in the description which picks or token budgets moved, and why.`);
  return out;
}

if (import.meta.main) {
  const { title, body, base } = event.parse(JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH!, "utf8"))).pull_request;
  const files = execFileSync("git", ["diff", "--name-only", `${base.sha}...HEAD`], { encoding: "utf8" }).split("\n").filter(Boolean);
  const found = problems({ title, body: body ?? "", files });
  for (const p of found) console.log(`::error::${p}`);
  process.exit(found.length ? 1 : 0);
}
