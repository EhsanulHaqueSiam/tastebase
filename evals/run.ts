import { sources } from "./shared/source.ts";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { briefs } from "./design/briefs.ts";
import { agentInputs, sample } from "./design/design.ts";
import { compare } from "./design/compare.ts";
import { gradeBuild, grading, review, summary } from "./design/grade.ts";
import { cases as mcpCases } from "./mcp-tool-use/cases.ts";
import { cache, project, runAgent, skillFile, type Trace } from "./shared/agent.ts";
import { evidence, grade, type Case } from "./shared/checks.ts";
import { Gone, ledger, type Eval, type Flags } from "./shared/ledger.ts";
import { scratchPool, threadIds } from "./shared/threads.ts";
import { runT3, T3_MODEL } from "./shared/t3.ts";
import { cases as skillCases } from "./skill/cases.ts";
import { checkUsage, snippets } from "./usage/usage.ts";

process.env.XDG_CONFIG_HOME = mkdtempSync(join(tmpdir(), "tastebase-evals-"));
process.on("exit", () => rmSync(process.env.XDG_CONFIG_HOME!, { recursive: true, force: true }));

const AGENT = "claude-haiku-5-5", JUDGE = "claude-sonnet-5-5";
const { values: v, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    threads: { type: "string" }, claude: { type: "boolean" },
    case: { type: "string" }, model: { type: "string" }, judge: { type: "string", default: JUDGE }, jobs: { type: "string" },
    check: { type: "boolean", default: false }, compare: { type: "string" }, force: { type: "boolean", default: false }, accept: { type: "boolean", default: false }, review: { type: "boolean", default: false },
    warn: { type: "boolean", default: false },
  },
});
const flags = (jobs: number): Flags => ({ case: v.case?.split(",") ?? [], model: v.model, record: v.judge === JUDGE, check: v.check, force: v.force, accept: v.accept, jobs: Number(v.jobs ?? jobs) });

const viaT3 = !v.claude && !v.model;
const threads = viaT3 && !v.check && !v.warn ? threadIds(v.threads) : [];
if (v.jobs && (!Number.isSafeInteger(Number(v.jobs)) || Number(v.jobs) <= 0)) throw new Error("--jobs requires a positive integer");
if (v.threads && !viaT3) throw new Error("Choose T3 threads or a separate model comparison, not both.");
const withThread = scratchPool(threads);
const traceFlags = () => {
  const f = flags(4);
  if (viaT3 && !f.check) f.jobs = Math.min(f.jobs, Math.max(1, threads.length));
  return f;
};

async function trace(c: Case, model: string, skill: boolean) {
  if (!viaT3) {
    const dir = project(c.files, skill);
    return runAgent({ dir, prompt: c.prompt, model, tastebase: true, skill, turns: c.turns ?? 8 }).finally(() => rmSync(dir, { recursive: true, force: true }));
  }
  return withThread(id => runT3(id, c.files, c.prompt, skill));
}

function traces(name: string, cases: Case[], skill: boolean, ...caseFiles: string[]): Eval<Case> {
  const runner = sources("evals/shared/agent.ts", ...(viaT3 ? ["evals/shared/t3.ts", "evals/shared/tools.ts"] : []));
  const kept = (model: string, c: Case, stamp: string) => join(cache, name, model, c.id, `${stamp}.json`);
  return {
    name, cases, model: viaT3 ? T3_MODEL : AGENT, baseline: viaT3 ? "t3.json" : undefined,
    agent: (c) => [runner, c.prompt, c.files, viaT3 ? "source" : c.turns ?? 8, skill && readFileSync(skillFile, "utf8")],
    grader: (c) => [sources("evals/shared/checks.ts", ...caseFiles), evidence, c.id],
    run: async (c, model) => {
      const t = await trace(c, model, skill);
      if (t.error) throw new Error(t.error);
      const stamp = randomUUID(), file = kept(model, c, stamp);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify(t, null, 2));
      return { stamp, calls: t.calls.filter((x) => x.tastebase).map((x) => [x.name, x.input]), usd: t.usd };
    },
    grade: async (c, model, stamp) => {
      const file = kept(model, c, stamp);
      if (!existsSync(file)) throw new Gone(`trace ${stamp} is no longer in the cache`);
      const t = JSON.parse(readFileSync(file, "utf8")) as Trace, fails = grade(t, c.expect);
      return { fails, note: fails.length ? `trace: ${file}${t.capped ? ` (stopped at the ${c.turns ?? 8}-turn cap)` : ""}` : undefined };
    },
  };
}

const evals = {
  "mcp-tool-use": () => ledger(traces("mcp-tool-use", mcpCases, false, "evals/mcp-tool-use/cases.ts"), traceFlags()),
  skill: () => ledger(traces("skill", [...mcpCases, ...skillCases], true, "evals/mcp-tool-use/cases.ts", "evals/skill/cases.ts"), traceFlags()),
  design: async () => {
    const r = await ledger(
      { name: "design", cases: briefs, model: AGENT, samples: 3, agent: (b) => agentInputs(b, "with"), grader: (b) => grading(b, v.judge), run: (b, model, n) => sample(b, model, n, v.force), grade: (b, model, stamp) => gradeBuild(b, model, stamp, v.judge) },
      { ...flags(2), check: v.check || v.warn },
    );
    console.log(summary(r.cases, briefs, v.model ?? AGENT, v.judge));
    return v.warn ? { ...r, problems: 0 } : r;
  },
  usage: () =>
    ledger(
      { name: "usage", cases: snippets, model: "none", replay: false, agent: (s) => s, grader: () => sources("evals/usage/usage.ts"), run: async (s) => ({ stamp: s.id, calls: [], usd: 0 }), grade: (s) => checkUsage(s) },
      flags(6),
    ),
};

if (v.compare) {
  for (const png of await compare(v.compare, briefs)) console.log(png);
} else if (v.review) {
  const baseline = join(import.meta.dirname, "design", "baseline.json");
  console.log(review(existsSync(baseline) ? JSON.parse(readFileSync(baseline, "utf8")).cases : {}, briefs, AGENT));
} else {
  const names = positionals.length ? positionals : ["mcp-tool-use", "skill", "usage"];
  const suite = (name: string): name is keyof typeof evals => Object.hasOwn(evals, name);
  const selected = names.map(name => {
    if (!suite(name)) throw new Error(`Unknown suite: ${name}. Choose ${Object.keys(evals).join(", ")}.`);
    return name;
  });
  if (v.case !== undefined) {
    const ids = new Set(selected.flatMap(name => {
      if (name === "usage") return snippets.map(c => c.id);
      if (name === "design") return briefs.map(c => c.id);
      return (name === "skill" ? [...mcpCases, ...skillCases] : mcpCases).map(c => c.id);
    }));
    for (const id of v.case.split(",")) if (!ids.has(id)) throw new Error(`Unknown case for the selected suites: ${id}`);
  }
  if (selected.includes("design") && !v.check && !v.warn) console.warn("Design evals build and run agent-written code on this machine without a sandbox. Judging can cost money, even on cached pages.");
  let problems = 0;
  for (const name of selected) problems += (await evals[name]()).problems;
  if (problems) console.log(v.check ? `\n${problems} recorded results are stale or regressed. Run \`pnpm eval ${names.join(" ")}\`.` : `\n${problems} cases got worse or could not run. Fix them, or record a loss on purpose with --accept.`);
  process.exit(problems ? 1 : 0);
}
