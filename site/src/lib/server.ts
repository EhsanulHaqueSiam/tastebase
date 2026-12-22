// Server-only: the registry, the engine and live stats. Islands import only its types; they get props or call /api.
import { env } from "cloudflare:workers";
import { tastedPick, tastedPlan, tasteNotes, type Taste } from "../../../src/mcp.ts";
import { emptySlot, firstStep, formatSite, install, kitInstall, MOBILE } from "../../../src/format.ts";
import { aesthetics, libraries } from "../../../src/registry/index.ts";
import { kinds, type Aesthetic, type Framework, type Kind, type Library } from "../../../src/registry/schema.ts";
import { STATS_KEY, withStats, type Stats } from "../../../src/trending.ts";
import { kindMeta } from "./kinds.ts";

export { aesthetics, libraries };

// The cron rewrites stats hourly, so an isolate keeps the merged registry for a minute: one KV read per isolate per
// minute instead of one per API or MCP call (the free plan allows 100,000 KV reads a day, the same as requests).
const STATS_TTL_MS = 60_000;
// Only the resolved value is kept: a KV promise from one request must not be awaited by another.
let merged: { at: number; libs: Library[] } | undefined;

/** Registry merged with the latest stats the cron wrote. Missing stats (first deploy, local dev) are fine. */
export async function getLibraries(): Promise<Library[]> {
  if (merged && Date.now() - merged.at < STATS_TTL_MS) return merged.libs;
  const stats = await env.STATS?.get<Stats>(STATS_KEY, "json").catch(() => null);
  merged = { at: Date.now(), libs: withStats(libraries, stats ?? {}) };
  return merged.libs;
}

const kvTexts = new Map<string, { at: number; text: string }>();
/** A KV value as text, kept per isolate for a minute like the stats above; "{}" when missing. */
export async function kvText(key: string): Promise<string> {
  const hit = kvTexts.get(key);
  if (hit && Date.now() - hit.at < STATS_TTL_MS) return hit.text;
  const raw = (await env.STATS?.get(key).catch(() => null)) ?? "{}";
  // Only the cron needs the daily observations. Cache the compact response for all visitors.
  const text = key === STATS_KEY ? JSON.stringify(JSON.parse(raw), (k, v) => k === "history" ? undefined : v) : raw;
  kvTexts.set(key, { at: Date.now(), text });
  return text;
}

/** What a card or list row needs. */
export type Lite = Pick<Library, "id" | "name" | "tagline" | "kind" | "install">;
export const lite = ({ id, name, tagline, kind, install }: Library): Lite => ({ id, name, tagline, kind, install });

/** A shelf or directory card: what it shows and what its filters read. */
export const shelfLib = ({ id, name, tagline, kind, frameworks, aesthetic, install, repo, paid }: Library) => ({ id, name, tagline, kind, frameworks, aesthetic, install, repo, paid: !!paid });
export type ShelfLib = ReturnType<typeof shelfLib>;

/** A look as a shelf chip: its swatch, the words that find it, and every library it picks. */
export const lookChip = ({ id, name, family, swatch, signals, picks }: Aesthetic) => ({
  id,
  name,
  family,
  bg: swatch.bg,
  accent: swatch.accent,
  signals,
  picks: [...new Set(Object.values(picks).flatMap((ids) => ids ?? []))],
});
export type LookChip = ReturnType<typeof lookChip>;

const libName = new Map(libraries.map((l) => [l.id, l.name]));
/** A look's panel on /looks. Picks are [kind label, [lib id, lib name][]] in kind order, unknown ids dropped. */
export const lookDetail = ({ name, family, summary, vs, type, colour, motion, avoid, signals, references, picks }: Aesthetic) => ({
  name,
  family,
  summary,
  vs,
  type,
  colour,
  motion,
  avoid,
  signals,
  references,
  picks: kinds.flatMap((k) => {
    const ls = (picks[k] ?? []).flatMap((id) => (libName.has(id) ? [[id, libName.get(id)!] as const] : []));
    return ls.length ? [[kindMeta[k].label, ls] as const] : [];
  }),
});
export type LookDetail = ReturnType<typeof lookDetail>;

// The text of a JSON answer without its field names, so a field called `motion` never reads as the Motion library.
const values = (v: unknown) => JSON.stringify(v).replace(/"[\w]+":/g, "");

/** The plan as the site shows it, with the same caveats agents read in `formatPlan`. No `pick`: nothing curated fits. */
export type PlanJson = {
  look: { name: string; summary: string; type: string; colour: string; motion: string; avoid: string[]; guessed: boolean; also: string[] };
  framework: Framework;
  frameworkGuessed: boolean;
  /** A step before the installs (shadcn init for registry kits), as agents get it. */
  decisions: string[];
  first?: string;
  mobile?: string;
  /** What carries the page (3D, scroll motion, media) and how to build it. */
  site?: string;
  items: { kind: Kind; pick?: { lib: Lite; why: string; caution?: string }; empty?: string }[];
  /** With an agent key: what the text above names that the user hid or marked off this look, as `plan` says it. */
  taste?: string[];
};

/** `look` forces a look id instead of detecting one from the brief (the screenshot matcher already knows it). `taste`:
 *  an agent key's owner's, applied as the MCP `plan` tool applies it. */
export function planJson(libs: Library[], brief: string, look?: string, taste?: Taste): PlanJson {
  const p = tastedPlan(libs, aesthetics, { brief, look }, taste);
  const { name, summary, type, colour, motion, avoid } = p.look;
  const base = p.items[0]?.pick?.lib;
  const out: PlanJson = {
    look: { name, summary, type, colour, motion, avoid, guessed: p.lookGuessed, also: p.also.map((a) => a.name) },
    framework: p.framework,
    frameworkGuessed: p.frameworkGuessed,
    decisions: p.decisions,
    first: [...p.decisions, firstStep(p)].filter(Boolean).join(" ") || undefined,
    mobile: p.mobile ? MOBILE : undefined,
    site: p.site && formatSite(p.site).replace(/^site: /, ""),
    // The install and empty-slot text agents read in formatPlan: BlockNote on shadcn/ui, Lucide on Vue.
    items: p.items.map(({ kind, pick: s, components }, i) => ({ kind, pick: s && { lib: { ...lite(s.lib), install: i === 0 ? kitInstall(s.lib, p.framework, components ?? [], p.shadcn).split(" | ")[0]! : install(s.lib, p.framework, base) }, why: s.why, caution: s.caution }, empty: s ? undefined : emptySlot(p, kind) })),
  };
  const notes = taste && tasteNotes(libs, taste, values(out), p.look.id);
  return notes?.length ? { ...out, taste: notes } : out;
}

// Same framework, look and taste rules and install resolution as the MCP `pick` tool ("Vue bottom sheet" never gets React-only answers).
// With an agent key, a pick whose text names something the user hid (an install that pulls it in) carries `taste`, as `pick` says it.
export function pickJson(libs: Library[], need: string, taste?: Taste) {
  const { fits, framework, look } = tastedPick(libs, aesthetics, need, { limit: 5 }, taste);
  return fits.map((s) => {
    const out = { lib: { ...lite(s.lib), install: install(s.lib, framework) }, why: s.why };
    const notes = taste && tasteNotes(libs, taste, values(out), look?.id);
    return notes?.length ? { ...out, taste: notes } : out;
  });
}
