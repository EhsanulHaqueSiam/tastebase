import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../../src/mcp.ts";
import { aesthetics, libraries } from "../../src/registry/index.ts";
import { cache, root } from "./agent.ts";

export type Flags = { case: string[]; model?: string; record?: boolean; check: boolean; force: boolean; accept: boolean; jobs: number };
export type TbCall = [tool: string, args: Record<string, unknown>];
export type Sample = { stamp: string; calls: TbCall[]; usd: number };
export type Graded = { fails: string[]; info?: Record<string, unknown>; note?: string; usd?: number };
export type Entry = { pass: boolean; fails: string[]; info?: Record<string, unknown>; infos?: Record<string, unknown>[]; calls: TbCall[]; samples: string[]; fp: string; graded: string; worse?: string[] };
type Baseline = { model: string; cases: Record<string, Entry> };

export class Gone extends Error {}

export type Eval<C extends { id: string }> = {
  name: string;
  cases: C[];
  model: string;
  agent: (c: C) => unknown;
  grader: (c: C) => unknown;
  run: (c: C, model: string, n: number) => Promise<Sample>;
  grade: (c: C, model: string, stamp: string) => Promise<Graded>;
  samples?: number;
  replay?: boolean;
  dir?: string;
  baseline?: string;
};

export async function pool<T>(n: number, items: T[], fn: (item: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(Array.from({ length: n }, async () => { while (queue.length) await fn(queue.shift()!); }));
}

export const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 12);

export async function surface() {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer(libraries, aesthetics, "eval").connect(a);
  const client = new Client({ name: "eval", version: "0" });
  await client.connect(b);
  const head = JSON.stringify((await client.listTools()).tools) + client.getInstructions();
  const answer = ([name, args]: TbCall) => client.callTool({ name, arguments: args }).then(JSON.stringify, String);
  return async (key: unknown, calls: TbCall[]) => hash([key, head, await Promise.all(calls.map(answer))]);
}

const check = (fail: string) => fail.split(": ")[0]!;
const checks = (g: Pick<Graded, "fails">) => new Set(g.fails.map(check));
const same = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((x) => b.has(x));

export function vote(graded: Graded[]) {
  const failing = new Set(graded.flatMap((g) => [...checks(g)]).filter((f) => graded.filter((g) => checks(g).has(f)).length * 2 > graded.length));
  const fails = [...failing].map((f) => graded.findLast((g) => checks(g).has(f))!.fails.find((x) => check(x) === f)!);
  const { info, note } = graded.findLast((g) => same(checks(g), failing)) ?? graded.at(-1)!;
  return { failing, fails, info, note };
}

export async function ledger<C extends { id: string }>(e: Eval<C>, flags: Flags) {
  const file = join(e.dir ?? join(root, "evals", e.name), e.baseline ?? "baseline.json");
  const base: Baseline = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { model: e.model, cases: {} };
  if (e.baseline && base.model !== e.model) throw new Error(`Unexpected model for ${e.name}/${e.baseline}`);
  if (!Number.isSafeInteger(flags.jobs) || flags.jobs < 1) throw new Error("jobs must be a positive integer");
  const model = flags.model ?? base.model;
  const recorded = model === base.model && flags.record !== false;
  const fingerprint = e.replay === false ? async (k: unknown) => hash(k) : await surface();
  const fresh: Record<string, Entry> = {};
  const say = (c: C, status: string, r?: Pick<Graded, "fails" | "note">) =>
    console.log(`${status.padEnd(20)} ${e.name}/${c.id}${r?.note ? `  ${r.note}` : ""}${r?.fails.map((f) => `\n${" ".repeat(23)}✗ ${f}`).join("") ?? ""}`);
  let problems = 0, usd = 0;

  await pool(flags.jobs, e.cases.filter((c) => !flags.case.length || flags.case.includes(c.id)), async (c) => {
    const prior = model === base.model ? base.cases[c.id] : undefined;
    const fp = (calls: TbCall[]) => fingerprint([model, e.agent(c)], calls);
    const graded = hash([e.grader(c)]);
    const current = !!prior && prior.fp === (await fp(prior.calls));
    if (current && prior.graded === graded && prior.worse) {
      if (!flags.accept || flags.check || !recorded) return problems++, say(c, "REGRESSED (cached)", prior);
      base.cases[c.id] = { ...prior, worse: undefined };
      return say(c, "fail (accepted)", prior);
    }
    if (current && prior.graded === graded && !flags.force) return say(c, prior.pass ? "pass (cached)" : "known fail (cached)", prior);
    if (flags.check) return problems++, say(c, !prior ? "never run" : current ? "stale (regrade, free)" : "stale");

    const agreed = new Set(prior?.fails.map(check).filter((f) => flags.accept || !prior.worse?.includes(f)));
    const samples: Sample[] = [], results: Graded[] = [];
    const pendingFile = join(e.dir ? join(e.dir, "pending") : join(cache, "pending", e.name, model), `${c.id}.json`);
    const pending: { fp: string; sample: Sample }[] = recorded && existsSync(pendingFile) ? JSON.parse(readFileSync(pendingFile, "utf8")) : [];
    const drawn: { fp: string; sample: Sample }[] = [];
    const next = async (): Promise<Set<string>> => {
      for (let p = pending.shift(); p; p = pending.shift()) {
        if (p.fp !== (await fp(p.sample.calls))) continue;
        try {
          const g = await e.grade(c, model, p.sample.stamp);
          samples.push({ ...p.sample, usd: 0 });
          drawn.push(p);
          results.push(g);
          return checks(g);
        } catch (err) {
          if (!(err instanceof Gone)) throw (pending.unshift(p), err);
        }
      }
      const sample = await e.run(c, model, samples.length);
      samples.push(sample);
      drawn.push({ fp: await fp(sample.calls), sample });
      const g = await e.grade(c, model, sample.stamp);
      results.push(g);
      return checks(g);
    };
    try {
      if (prior?.samples?.length && current && !flags.force)
        try {
          for (const stamp of prior.samples) {
            results.push(await e.grade(c, model, stamp));
            samples.push({ stamp, calls: prior.calls, usd: 0 });
          }
        } catch (err) {
          if (!(err instanceof Gone)) throw err;
          samples.length = results.length = 0;
        }
      const regraded = results.length > 0;
      if (!regraded) {
        const first = await next();
        if (!same(first, agreed) && !same(await next(), first)) await next();
      } else if (recorded && results.length < 3 && !same(vote(results).failing, agreed)) {
        const verdict = vote(results).failing;
        if (!same(await next(), verdict) && results.length < 3) await next();
      }
      if (!regraded || recorded) while (results.length < (e.samples ?? 1)) await next();
      if (recorded) rmSync(pendingFile, { force: true });
    } catch (err) {
      if (recorded && (drawn.length || pending.length)) {
        mkdirSync(join(pendingFile, ".."), { recursive: true });
        writeFileSync(pendingFile, JSON.stringify([...drawn.filter((d) => !pending.includes(d)), ...pending]));
      }
      return problems++, say(c, "ERROR (not recorded)", { fails: [(err as Error).message] });
    } finally {
      usd += samples.reduce((s, x) => s + x.usd, 0) + results.reduce((s, g) => s + (g.usd ?? 0), 0);
    }
    const { failing, fails, info, note } = vote(results);
    const calls = [...new Map(samples.flatMap((s) => s.calls).map((call) => [JSON.stringify(call), call])).values()];
    const worse = [...failing].filter((f) => !agreed.has(f));
    const regressed = worse.length > 0 && (!!prior || !!e.baseline) && !flags.accept;
    if (regressed) problems++;
    const infos = results.length > 1 && results.every((g) => g.info) ? results.map((g) => g.info!) : undefined;
    const entry: Entry = { pass: !failing.size, fails, info, infos, calls, samples: samples.map((s) => s.stamp), fp: await fp(calls), graded, worse: regressed ? worse : undefined };
    if (recorded) base.cases[c.id] = entry;
    else fresh[c.id] = entry;
    const better = [...agreed].some((f) => !failing.has(f));
    const status = !failing.size ? (prior && !prior.pass ? "pass (fixed)" : "pass") : regressed ? "REGRESSED" : worse.length && prior ? "fail (accepted)" : !prior ? "fail (new)" : better ? "known fail (better)" : "known fail";
    say(c, status, { fails, note });
  });

  if (!flags.check && recorded) {
    const lines = e.cases.flatMap((c) => (base.cases[c.id] ? [`    ${JSON.stringify(c.id)}: ${JSON.stringify(base.cases[c.id])}`] : []));
    writeFileSync(file, `{\n  "model": ${JSON.stringify(base.model)},\n  "cases": {\n${lines.join(",\n")}\n  }\n}\n`);
  }
  if (usd) console.log(`${e.name}: $${usd.toFixed(3)} on ${model}`);
  return { problems, cases: recorded ? base.cases : fresh };
}
