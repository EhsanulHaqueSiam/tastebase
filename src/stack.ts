import { tastedPlan } from "./mcp.ts";
import { kitParts, terms, type Scored } from "./engine.ts";
import { stems } from "./words.ts";
import type { Aesthetic, Kind, Library } from "./registry/schema.ts";
import { without, type Taste } from "./taste.ts";

const JOBS: { kind: Kind; label: string; ask?: string }[] = [
  { kind: "icons", label: "Icons" },
  { kind: "motion", label: "Animation", ask: "animations" },
  { kind: "charts", label: "Charts", ask: "charts" },
  { kind: "tables", label: "Tables", ask: "a data table" },
  { kind: "feedback", label: "Toasts", ask: "toasts" },
  { kind: "interaction", label: "Sheets", ask: "a bottom sheet" },
  { kind: "command", label: "Command menu", ask: "a command menu" },
  { kind: "text-effects", label: "Numbers", ask: "animated numbers" },
  { kind: "background", label: "Backgrounds", ask: "a shader background" },
  { kind: "agent-ui", label: "AI chat", ask: "an ai chat" },
  { kind: "editor", label: "Text editor", ask: "a rich text editor" },
];
const BRIEF = `app with ${JOBS.flatMap((j) => j.ask ?? []).join(", ")}`;

export type StackPick = { id: string; why: string; rising?: number };
export type StackRow = { kind: Kind; label: string; pick?: StackPick; others: StackPick[]; kits: string[] };

const rising = ({ stats }: Library) => (stats?.starsWeek && stats.stars && stats.starsWeek >= Math.max(20, stats.stars * 0.005) ? stats.starsWeek : undefined);
function toPick({ lib }: Scored, ask: string): StackPick {
  const job = terms(ask);
  const use = lib.useFor.map((u) => ({ u, n: stems(u).filter((w) => job.has(w)).length })).reduce((a, b) => (b.n > a.n ? b : a), { u: lib.tagline, n: 0 }).u;
  return { id: lib.id, why: (use[0]!.toUpperCase() + use.slice(1)).replaceAll("`", ""), rising: rising(lib) };
}

export function stack(all: Library[], looks: Aesthetic[], taste?: Taste): StackRow[] {
  const libs = without(all, taste?.hide);
  const first = tastedPlan(all, looks, { brief: "app" }, taste, libs).items[0]!;
  const base = first.pick?.lib;
  const on = base && { hide: new Set<string>(), like: new Set<string>(), ...taste, verdicts: new Map([[base.id, { verdict: "use", reason: "" } as const], ...(taste?.verdicts ?? [])]) };
  const p = tastedPlan(all, looks, { brief: BRIEF }, on ?? taste, libs);
  const row = (kind: Kind, label: string, item = p.items.find((i) => i.kind === kind), ask = ""): StackRow => ({
    kind,
    label,
    pick: item?.pick && { ...toPick(item.pick, ask), ...(item.pick.lib === base && { why: item === first ? base.tagline : `Your base kit ships it${item.part ? ` (${item.part})` : ""}` }) },
    others: item?.alternatives.map((s) => toPick(s, ask)) ?? [],
    kits: item?.pick ? [] : kitParts(libs, ask, { framework: p.framework, look: p.look }).map((k) => k.lib.id),
  });
  return [row(first.kind, "Base kit", first), ...JOBS.map((j) => row(j.kind, j.label, undefined, j.ask))];
}
