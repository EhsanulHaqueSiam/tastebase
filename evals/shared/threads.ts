import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { root } from "./agent.ts";

export const config = join(root, ".t3", "tastebase-threads");

export function threadIds(value = process.env.TASTEBASE_T3_THREADS ?? (existsSync(config) ? readFileSync(config, "utf8") : "")) {
  const ids = value.split(/[,\s]+/).filter(Boolean);
  if (new Set(ids).size !== ids.length) throw new Error("Each T3 scratch thread must be unique");
  if (ids.some(id => id.startsWith("-"))) throw new Error("Expected T3 thread ids");
  return ids;
}

// When a send times out the user may still be running that conversation. Only completed threads return to the pool.
export function scratchPool(ids: string[]) {
  const idle = [...ids];
  const waiting: ((id: string | undefined) => void)[] = [];
  let available = ids.length;
  return async <T>(run: (id: string) => Promise<T>) => {
    const id = idle.shift() ?? (available ? await new Promise<string | undefined>(resolve => waiting.push(resolve)) : undefined);
    if (!id) throw new Error("No available scratch thread. Run pnpm eval:setup with dedicated idle T3 scratch thread ids.");
    try {
      const result = await run(id);
      const next = waiting.shift();
      if (next) next(id);
      else idle.push(id);
      return result;
    } catch (err) {
      if (--available === 0) for (const next of waiting.splice(0)) next(undefined);
      throw err;
    }
  };
}
