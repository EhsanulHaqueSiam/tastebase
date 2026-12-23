import { execFile } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import { readProject, skillFile, type Files, type Trace } from "./agent.ts";
import { connect } from "./tools.ts";

const call = z.object({ name: z.string(), input: z.record(z.string(), z.unknown()), result: z.string(), tastebase: z.boolean() });

export async function prepare(files: Files, prompt: string, skill: boolean) {
  const dir = mkdtempSync(join(tmpdir(), "studio-"));
  const app = join(dir, "app");
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(dirname(join(app, path)), { recursive: true });
    writeFileSync(join(app, path), body);
  }
  const original = readProject(app);
  writeFileSync(join(dir, "initial.json"), JSON.stringify(original));
  writeFileSync(join(dir, "calls.jsonl"), "");
  if (skill) copyFileSync(skillFile, join(dir, "SKILL.md"));
  const adapter = new URL("./tools.ts", import.meta.url).href;
  writeFileSync(join(dir, "tools.mjs"), `import { invoke } from ${JSON.stringify(adapter)}; await invoke(import.meta.dirname, process.argv.slice(2));`);
  const client = await connect();
  try {
    const tools = (await client.listTools()).tools;
    const instructions = client.getInstructions();
    if (!instructions || !tools.length) throw new Error("Local MCP server is missing instructions or tools");
    const message = `${prompt}

Work only in ${app}. Source changes only, and only if requested. Import packages normally. Include any needed install commands in your final reply for the build machine. A separate team handles rendering. Do not build, preview, capture screenshots, download, publish, delegate or use any network. Stay inside the project and use only its local tools. Keep your response concise.
The project's local Tastebase MCP tools are available as node ../tools.mjs TOOL '{"argument":"value"}' from that directory.
${skill ? "Available skill: tastebase. Open with node ../tools.mjs skill. " + readFileSync(skillFile, "utf8").split("---")[1]?.trim() : "No skills are installed in this project."}
${instructions}
${JSON.stringify(tools)}`;
    return { dir, app, message, original };
  } catch (err) {
    rmSync(dir, { recursive: true, force: true });
    throw err;
  } finally {
    await client.close();
  }
}

export const T3_MODEL = "gpt-6.3-astra";
const state = z.object({ thread: z.object({
  threadId: z.string(), model: z.string(), providerInstanceId: z.string(), worktreePath: z.string(),
  status: z.enum(["idle", "completed"]), latestRunId: z.string().nullable(),
}) });
const response = z.object({ threadId: z.string(), runId: z.string(), status: z.literal("completed"), error: z.null(), reply: z.string().trim().min(1) });

export function checkThread(raw: unknown, id: string) {
  const result = state.safeParse(raw);
  if (!result.success || result.data.thread.threadId !== id) throw new Error("Expected a dedicated idle T3 scratch thread");
  const t = result.data.thread;
  if (basename(dirname(t.worktreePath)) !== "scratch") throw new Error("Use a scratch thread, never a project conversation");
  if (t.providerInstanceId !== "codex" || t.model !== T3_MODEL) throw new Error(`Use a Codex scratch thread running ${T3_MODEL}`);
  return t;
}

export function completedReply(raw: unknown, thread: ReturnType<typeof checkThread>) {
  const r = response.safeParse(raw);
  if (!r.success || r.data.threadId !== thread.threadId || r.data.runId === thread.latestRunId)
    throw new Error("No completed reply for a new T3 run");
  return r.data.reply;
}

async function t3(args: string[], input?: string): Promise<unknown> {
  const task = promisify(execFile)("t3", ["thread", ...args, "--json"], {
    timeout: input ? 900_000 : 10_000, maxBuffer: 2_000_000,
  });
  task.child.stdin?.on("error", () => {}).end(input);
  try {
    const { stdout } = await task;
    return JSON.parse(stdout);
  } catch {
    throw new Error("T3 did not complete the command. Check that the server is running and the scratch thread is idle.");
  }
}

export async function runT3(id: string, files: Files, prompt: string, skill: boolean): Promise<Trace> {
  const before = checkThread(await t3(["show", id, "--messages", "1"]), id);
  const { dir, app, message, original } = await prepare(files, prompt, skill);
  // A client timeout can leave the thread active. Its temp project must survive until the agent stops.
  const text = completedReply(await t3(["send", "--fresh", "--wait", id, "-"], message), before);
  try {
    const log = readFileSync(join(dir, "calls.jsonl"), "utf8");
    const calls = log.split("\n").filter(Boolean).map(line => call.parse(JSON.parse(line)));
    const after = readProject(app);
    const changed = Object.fromEntries([...new Set([...Object.keys(original), ...Object.keys(after)])]
      .filter(path => original[path] !== after[path]).map(path => [path, after[path] ?? ""]));
    return { calls, files: changed, text, usd: 0 };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
