import { defaultFilter } from "cmdk";
import { stems } from "../../../src/words.ts";

type Searchable = { name: string; text: string };

const parsed = new Map<string, Set<string>>();
const wordsIn = (text: string) => parsed.get(text) ?? parsed.set(text, new Set(stems(text))).get(text)!;

export function wordShare(q: string, text: string, typing = false) {
  const ws = [...new Set(stems(q))];
  if (!ws.length) return 0;
  const t = wordsIn(text);
  const last = typing && /[a-z0-9]$/i.test(q) ? ws.at(-1) : undefined;
  let n = 0;
  for (const w of ws) if (t.has(w) || (w === last && [...t].some((x) => x.startsWith(w)))) n++;
  return n >= Math.ceil(ws.length * 0.6) ? n / ws.length : 0;
}

export function rank(q: string, { name, text }: Searchable) {
  const n = defaultFilter(name, q, []);
  if (n >= 0.5) return 1 + n;
  const full = `${name} ${text}`;
  const w = wordShare(q, full, true);
  if (w) return 0.2 + 0.5 * w + (full.toLowerCase().includes(q.trim().toLowerCase()) ? 0.2 : 0);
  return n >= 0.1 ? n : 0;
}

export function ranked<R extends Searchable, G extends { rows: R[]; weight?: number }>(groups: G[], q: string): G[] {
  if (!q.trim()) return groups;
  return groups
    .map((g) => {
      const scored = g.rows.map((r) => [rank(q, r), r] as const).filter(([s]) => s > 0).sort((a, b) => b[0] - a[0]);
      return { group: { ...g, rows: scored.map(([, r]) => r) }, best: (scored[0]?.[0] ?? 0) * (g.weight ?? 1) };
    })
    .filter((x) => x.best > 0)
    .sort((a, b) => b.best - a.best)
    .map((x) => x.group);
}
