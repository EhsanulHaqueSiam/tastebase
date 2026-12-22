// A built page from any agent can run the same browser checks without a model or a recorded verdict.
import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { briefs, type Brief } from "./briefs.ts";
import { pageFaults, selectors } from "./grade.ts";
import { inspect } from "./page.ts";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { case: { type: "string" }, require: { type: "string", multiple: true }, out: { type: "string" } },
});
const [dir] = positionals;
if (!dir || positionals.length !== 1 || !existsSync(join(dir, "index.html")))
  throw new Error("Usage: pnpm eval:page <directory with index.html> [--case minimal] [--require 'button'] [--out directory]");
const known = briefs.find(b => b.id === values.case);
if (values.case && !known) throw new Error(`Unknown case: ${values.case}`);
const brief: Brief = {
  ...known ?? { id: "local", brief: "" },
  has: { ...known?.has, ...Object.fromEntries((values.require ?? []).map(css => [css, css])) },
};
const dest = resolve(values.out ?? "bench-results/pages");
mkdirSync(dest, { recursive: true });
const out = mkdtempSync(join(dest, brief.id + "-"));
const page = await inspect(resolve(dir), out, { selectors: selectors(brief), click: brief.click });
const failures = pageFaults(brief, page);
console.log(`Screenshots: ${out}`);
for (const problem of failures) console.error(problem);
if (failures.length) process.exitCode = 1;
else console.log("Browser checks passed at 1440px, 390px and with reduced motion. No visual score or baseline recorded.");
