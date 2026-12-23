import { env } from "cloudflare:workers";
import { tastedPick, tastedPlan, tasteNotes, type Taste } from "../../../src/mcp.ts";
import { emptySlot, firstStep, install, MOBILE, planInstall, siteRules } from "../../../src/format.ts";
import { aesthetics, libraries } from "../../../src/registry/index.ts";
import { kinds, type Aesthetic, type Framework, type Kind, type Library } from "../../../src/registry/schema.ts";
import type { Plan } from "../../../src/engine.ts";
import type { Mood } from "../../../src/mood.ts";
import { STATS_KEY, withStats, type Stats } from "../../../src/trending.ts";
import { kindMeta } from "./kinds.ts";

export { aesthetics, libraries };

const STATS_TTL_MS = 60_000;
// Only the resolved value is kept: a KV promise from one request must not be awaited by another.
let merged: { at: number; libs: Library[] } | undefined;

export async function getLibraries(): Promise<Library[]> {
  if (merged && Date.now() - merged.at < STATS_TTL_MS) return merged.libs;
  const stats = await env.STATS?.get<Stats>(STATS_KEY, "json").catch(() => null);
  merged = { at: Date.now(), libs: withStats(libraries, stats ?? {}) };
  return merged.libs;
}

const kvTexts = new Map<string, { at: number; text: string }>();
export async function kvText(key: string): Promise<string> {
  const hit = kvTexts.get(key);
  if (hit && Date.now() - hit.at < STATS_TTL_MS) return hit.text;
  const raw = (await env.STATS?.get(key).catch(() => null)) ?? "{}";
  const text = key === STATS_KEY ? JSON.stringify(JSON.parse(raw), (k, v) => k === "history" ? undefined : v) : raw;
  kvTexts.set(key, { at: Date.now(), text });
  return text;
}

export type Lite = Pick<Library, "id" | "name" | "tagline" | "kind" | "install">;
export const lite = ({ id, name, tagline, kind, install }: Library): Lite => ({ id, name, tagline, kind, install });

export const shelfLib = ({ id, name, tagline, kind, frameworks, aesthetic, install, repo, paid }: Library) => ({ id, name, tagline, kind, frameworks, aesthetic, install, repo, paid: !!paid });
export type ShelfLib = ReturnType<typeof shelfLib>;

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

const values = (v: unknown) => JSON.stringify(v).replace(/"[\w]+":/g, "");

export type PlanJson = {
  look: { name: string; summary: string; type: string; colour: string; motion: string; avoid: string[]; guessed: boolean; from?: string; also: string[] };
  /** Read from the brief when it names no look, or names its own colours. */
  mood?: Mood;
  framework: Framework;
  frameworkGuessed: boolean;
  decisions: string[];
  first?: string;
  mobile?: string;
  site?: string;
  items: { kind: Kind; pick?: { lib: Lite; why: string; caution?: string }; empty?: string }[];
  taste?: string[];
};

export const planJson = (libs: Library[], brief: string, look?: string, taste?: Taste) => planView(libs, tastedPlan(libs, aesthetics, { brief, look }, taste), taste);

/** A plan as the site shows it. */
export function planView(libs: Library[], p: Plan, taste?: Taste): PlanJson {
  const { name, summary, type, colour, motion, avoid } = p.look;
  const out: PlanJson = {
    look: { name, summary, type, colour, motion, avoid, guessed: p.lookGuessed, from: p.lookFrom, also: p.also.map((a) => a.name) },
    mood: p.mood?.from.length ? p.mood : undefined,
    framework: p.framework,
    frameworkGuessed: p.frameworkGuessed,
    decisions: p.decisions,
    first: [...p.decisions, firstStep(p)].filter(Boolean).join(" ") || undefined,
    mobile: p.mobile ? MOBILE : undefined,
    site: p.site && siteRules(p.site),
    items: p.items.map(({ kind, pick }, i) => {
      if (!pick) return { kind, empty: emptySlot(p, kind) };
      const { lib, why, caution } = pick;
      const { command } = planInstall(p, i, lib);
      return { kind, pick: { lib: { ...lite(lib), install: command }, why, caution } };
    }),
  };
  const notes = taste && tasteNotes(libs, taste, values(out), p.look.id);
  return notes?.length ? { ...out, taste: notes } : out;
}

export function pickJson(libs: Library[], need: string, taste?: Taste) {
  const { fits, framework, look } = tastedPick(libs, aesthetics, need, { limit: 5 }, taste);
  return fits.map((s) => {
    const out = { lib: { ...lite(s.lib), install: install(s.lib, framework) }, why: s.why };
    const notes = taste && tasteNotes(libs, taste, values(out), look?.id);
    return notes?.length ? { ...out, taste: notes } : out;
  });
}
