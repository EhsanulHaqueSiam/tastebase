import { paywalled } from "./atlas.ts";
import type { Plan, Scored, kitParts } from "./engine.ts";
import { integrations, mcpSetup, type Integration } from "./registry/integrations.ts";
import { resourceKinds, resources, type Resource, type ResourceKind } from "./registry/resources.ts";
import type { Aesthetic, Framework, Kind, Library, SiteType } from "./registry/schema.ts";

const hot = (l: Library) => (l.stats?.starsWeek ? ` | +${l.stats.starsWeek}★ this week` : "");
export const install = (l: Library, fw?: Framework, base?: Library) => (base && l.installWith?.[base.id]) || (fw && l.installFor?.[fw]) || l.install;

export const line = (s: Scored, fw?: Framework, base?: Library) =>
  `${s.lib.id}: ${s.lib.tagline}${s.why === s.lib.tagline ? "" : ` | why: ${s.why}`} | ${install(s.lib, fw, base)}${s.lib.paid ? ` | paid tier: ${s.lib.paid.price}` : ""}${hot(s.lib)}${s.caution ? ` | careful: ${s.caution}` : ""}`;

export function formatPick(fits: Scored[], parts: ReturnType<typeof kitParts>, fw?: Framework): string {
  if (fits.length) return fits.map((s) => line(s, fw)).join("\n");
  if (parts.length) return `None curated for this job. Kits that ship it: ${parts.map((p) => `${p.lib.id} (${p.part})`).join(", ")}. Use the part from the project's kit.`;
  return "None curated for this job: use a dedicated library or build it. Other words, or plan with the whole brief, may find one.";
}

const list = (names: string[], cap: number, chars: number) => {
  let n = 0;
  for (let len = 0; n < Math.min(cap, names.length) && (len += names[n]!.length + 2) <= chars; ) n++;
  return names.slice(0, n).join(", ") + (names.length > n ? `, +${names.length - n} more` : "");
};

type Momentum = NonNullable<Library["stats"]>["trend"];
const signed = (n: number) => n > 0 ? `+${n}` : String(n);

export function formatTrending(libs: Library[], limit = 10, trend?: Momentum): string {
  const ranked = libs.filter(({ stats }) => trend ? stats?.trend === trend : (stats?.starsWeek ?? 0) > 0)
    .sort((a, b) => b.stats!.starsWeek! - a.stats!.starsWeek!);
  if (!ranked.length) return trend ? "No matches with two measured weeks. Missing history is unknown." : "No recent gains recorded. Check the public feed when online.";
  return ranked.slice(0, limit).map(l => {
    const s = l.stats!;
    const date = s.starsAsOf ?? s.updatedAt;
    const change = s.trend && s.previousWeek !== undefined ? `, ${s.trend} vs ${signed(s.previousWeek)} prior` : "";
    const label = s.netWeek === undefined ? "~" : "";
    return `${l.id} (${l.kind}): ${label}${signed(s.netWeek ?? s.starsWeek ?? 0)}★ this week${change}, ${s.stars ?? "?"}★ total${date ? " as of " + date : ""}${s.downloadsWeek ? ", " + s.downloadsWeek.toLocaleString("en") + " npm/wk" : ""}`;
  }).join("\n");
}

const host = (url: string) => new URL(url).hostname.replace(/^www\./, "");
const mcps = resources.filter((r) => r.kind === "references" && r.mcp).slice(0, 3).map((r) => `${r.mcp!.name.replace(/ MCP$/, "")}${r.mcp!.needsPaidPlan ? "" : " (free)"}`);
const designMd = resources.filter((r) => r.id === "refero-styles" || r.id === "devault").map((r) => host(r.url)).join(" or ");
const refs = (L: Aesthetic) =>
  `refs: name a real one first: the user's, else search ${mcps.slice(0, -1).join(", ")} or ${mcps.at(-1)} if connected, else ${L.references.slice(0, 2).map((r) => `${r.name} ${host(r.url)}`).join(", ")} or a DESIGN.md from ${designMd}, and say how to connect one (get references)`;

export const SITE = "https://tastebase.design";
const RESOURCES_SHOWN = 10, RESOURCES_CHARS = 2400;

export const formatResources = (kind: ResourceKind, hide?: ReadonlySet<string>, query?: string) => {
  const terms = (query?.toLowerCase().match(/[a-z0-9]{2,}/g) ?? []).map((t) => (t.length > 3 ? t.replace(/s$/, "") : t));
  const score = (r: Resource) => terms.filter((t) => `${r.name} ${r.goodFor} ${r.cost}`.toLowerCase().includes(t)).length;
  const inKind = resources.filter((r) => r.kind === kind && !r.down && !hide?.has(r.id));
  const all = terms.length ? inKind.map((r) => [r, score(r)] as const).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).map(([r]) => r) : inKind;
  const lines = all.slice(0, RESOURCES_SHOWN).map((r) => `${r.name} ${r.url} | ${r.goodFor} | ${r.cost}${r.caveat ? ` | careful: ${r.caveat}` : ""}${r.mcp ? ` | ${r.mcp.name}${r.mcp.needsPaidPlan ? " (paid plan)" : ""}: ${r.mcp.url}` : ""}`);
  let shown = 1;
  for (let len = lines[0]?.length ?? 0; shown < lines.length && (len += lines[shown]!.length + 1) <= RESOURCES_CHARS; ) shown++;
  const more = all.length - shown;
  if (!all.length) return `No ${resourceKinds[kind].toLowerCase()} match "${query}". get ${kind} without a query lists the best.`;
  return (
    `${resourceKinds[kind]}${terms.length ? ` matching "${query}"` : ""} (linked, not installed):\n` +
    lines.slice(0, shown).join("\n") +
    (more > 0 ? `\n+${more} more: ${SITE}/atlas#resources/${kind}` : "")
  );
};

const integrationLine = (i: Integration) => `${i.name} (${i.official ? "official" : "community"}): ${mcpSetup(i, "Claude Code")}`;

export const formatIntegrations = () =>
  "MCP servers for UI libraries and design tools (the user connects them):\n" +
  integrations.map((i) => `${integrationLine(i)} | ${i.goodFor}${i.note ? ` | ${i.note}` : ""}`).join("\n");

export const siteRules = (s: SiteType) => `${s.name} (its rules beat the look's motion rule) | ${s.build} | avoid: ${s.avoid.join("; ")}`;

const rules = (L: Aesthetic) => [
  `vs: ${L.vs}`,
  `type: ${L.type}`,
  `colour: ${L.colour}`,
  `motion: ${L.motion}`,
  `avoid: ${L.avoid.join("; ")}`,
  refs(L),
  "Build each requested feature before styling. Show the main content working on the first screen. Use columns or a side panel to fill desktop widths.",
  "Keep text contrast at 4.5:1 or higher. Test glass over its lightest backdrop. At 390px, fit headlines without clipping or splitting words. Load every font you specify.",
];
const lookName = (L: Aesthetic) => `${L.name} (${L.id}${L.family ? `, ${L.family} family` : ""})`;

export const formatLook = (L: Aesthetic) =>
  [`look: ${lookName(L)}: ${L.summary}`, ...rules(L), `picks: ${Object.entries(L.picks).map(([k, ids]) => `${k} ${ids!.length ? ids!.join(", ") : "none (plain CSS)"}`).join("; ")}`, "building a page: plan it with the brief and this look for the installs"].join("\n");

export const formatLooks = (looks: Aesthetic[]) =>
  "Pass the exact look ID from the first column to plan, pick or taste. Each ID has its own rules and preferences. Call get <id> for details.\n" +
  "Look ID | Family\n" +
  looks.map(({ id, family }) => `${id} | ${family ?? id}`).join("\n");

const DIY: Partial<Record<Framework, string>> = { "react-native": "React Native's Animated and Pressable, or Reanimated" };

const SOURCES = new Set(["look's pick", "look's own kit", "named in the brief", "the user's pick"]);
const planLine = (s: Scored, cmd: string) =>
  `${s.lib.id}: ${s.why === s.lib.tagline ? s.why : SOURCES.has(s.why) ? `${s.lib.tagline} (${s.why})` : s.why} | ${cmd}${paywalled(s.lib) ? ` | mostly paid: ${s.lib.paid?.price}` : ""}${hot(s.lib)}${s.caution ? ` | careful: ${s.caution}` : ""}`;

export function planInstall(p: Plan, index: number, l: Library) {
  const base = p.items[0];
  if (index > 0) return { command: install(l, p.framework, base?.pick?.lib) };
  let command = install(l, p.framework);
  let parts = base?.components ?? [];
  if (l.id === "shadcn-ui") {
    if (p.shadcn) command = [p.shadcn.init, command.split(" && ").at(-1)].filter(Boolean).join(" && ");
    parts = [...new Set(parts.flatMap(p => p === "Date Picker" ? ["Calendar", "Popover"] : [p]))];
  }
  if (!parts.length) return { command };
  if (parts.includes("Date Picker") && l.id === "mantine") command += " @mantine/dates dayjs";
  const m = /^(.*npx shadcn@latest add )(.+)$/.exec(command);
  if (!m) return { command, note: `use its ${parts.join(", ")}` };
  const args = m[2]!.split(/\s+/);
  const scope = /^@[\w-]+\//.exec(args[0]!)?.[0] ?? "";
  const names = parts.map(p => scope + p.toLowerCase().replace(/\s+/g, "-"));
  return { command: m[1] + [...names, ...args.filter(a => a.startsWith("-"))].join(" ") };
}

/** A step the plan's installs need before anything else: shadcn registry adds fail on a fresh app until init runs. */
export function firstStep(p: Plan): string | undefined {
  const base = p.items[0]?.pick?.lib;
  const registry = p.items.some((it) => it.pick && /^npx shadcn@latest add/.test(install(it.pick.lib, p.framework, base)));
  return registry && !/shadcn@latest init/.test(base ? install(base, p.framework) : "") ? "npx shadcn@latest init -b base -p nova" : undefined;
}

export const emptySlot = (p: Plan, kind: Kind) =>
  p.look.picks[kind]?.length === 0 ? "no library in this look: plain CSS" : kind === "motion" && !p.look.picks.motion ? "no motion library in this look: CSS transitions, as its motion rule says" : DIY[p.framework] ? `none curated for ${p.framework}; build it with ${DIY[p.framework]}` : "none curated for this; use a dedicated library or build it";

export const MOBILE = "tap targets 44px or more (kit defaults are often 32px; size up buttons, checkboxes, toolbar icons), inputs 16px+ so iOS does not zoom, keep the focused field above the keyboard (viewport meta interactive-widget=resizes-content on the web)";

/** The palette made for this brief, or how to make one when the brief gives nothing to build it on. */
export const paletteLine = ({ mood, lookGuessed }: Plan) => {
  if (mood?.palette) return `palette (made from "${mood.from.join(", ")}", text contrast checked; use these in place of any hex values above, unless the project has its own): ${Object.entries(mood.palette).map(([k, v]) => `${k} ${v}`).join(", ")}`;
  return lookGuessed ? "palette: the brief gives no mood or colour. Unless the project has its own, take one hue from the subject, tint the neutrals with it and use it alone as the accent." : undefined;
};

const DEFAULT_WHY: Partial<Record<Kind, string>> = { motion: "presses, gestures, menus and entrances", icons: "every icon on the page: one size and stroke, set once" };

export function formatPlan(p: Plan): string {
  const base = p.items[0]?.pick?.lib;
  const out = [
    `look: ${lookName(p.look)}${p.lookGuessed ? (p.lookFrom ? `; none named, so read from "${p.lookFrom}": pass look to change` : "; none named in the brief, so defaulted: pass look to change") : p.lookSaved ? "; the user's saved look" : ""}${p.also.length ? `; also fits: ${p.also.map((a) => a.id).join(", ")}` : ""}`,
    `framework: ${p.framework}${p.frameworkGuessed ? " (assumed; pass framework)" : p.frameworkSaved ? " (the user's default)" : ""}`,
    ...(p.skipped.length ? [`left out (brief said no): ${p.skipped.join(", ")}`] : []),
    ...p.decisions,
    ...(p.items.length ? ["Reuse installed parts and add missing ones. Match project tokens. Use the references, type, colours and examples below. Call get only if you need API details to continue."] : []),
  ];
  const init = firstStep(p);
  if (init) out.push(`first: ${init}`);
  for (const [i, it] of p.items.entries()) {
    const alts = it.alternatives.map((a) => a.lib.id).join(", ");
    const rest = alts ? ` | else: ${alts}` : "";
    if (i === 0 && p.uncurated) out.push(`${it.kind} -> ${p.uncurated} is not curated; keep the project's kit and use its parts`);
    else if (!it.pick)
      out.push(`${it.kind} -> ${emptySlot(p, it.kind)}`);
    else if (i > 0 && it.pick.lib === base) out.push(`${it.kind} -> ${base.id}: the base kit ships it${it.part ? ` (${it.part})` : ""}${rest}`);
    else {
      const why = i === 0 ? (it.components?.length ? "its parts for this page" : undefined) : it.asked ?? ((p.site?.needs.includes(it.kind) && `a ${p.site.name} needs it`) || (p.look.needs?.includes(it.kind) && `the ${p.look.name} look needs it`) || DEFAULT_WHY[it.kind] || undefined);
      const { command, note } = planInstall(p, i, it.pick.lib);
      const line = planLine(it.pick, note ? `${command} | ${note}` : command);
      out.push(`${it.pick.lib.addOn ? `add-on for ${base?.id ?? "the kit"}` : it.kind}${why ? ` (${why})` : ""} -> ${line}${rest}`);
      if (i > 0 && (it.kind === "icons" || why !== DEFAULT_WHY[it.kind]) && command === it.pick.lib.install) out.push(it.pick.lib.usage.split("\n").flatMap((l) => (l.trim() ? [`  ${l.trim()}`] : [])).join("\n"));
    }
  }
  if (p.items.length) out.push("Check each requested interaction, including custom work and failure states.");
  out.push(
    "",
    ...rules(p.look),
    ...[paletteLine(p)].filter((l) => l !== undefined),
    ...(p.site ? [`site: ${siteRules(p.site)}`] : []),
    ...(p.mobile ? [`mobile: ${MOBILE}`] : []),
    ...(p.darkOnLight ? ["dark: this look is light by default; keep its type, accent and rules, swap the ground to near-black (#0b0b0c), raise surfaces by lightness not shadow, text #ededed"] : []),
  );
  return out.join("\n");
}

export function formatLibrary(l: Library): string {
  const other = [...Object.entries(l.installFor ?? {}), ...Object.entries(l.installWith ?? {}).map(([kit, cmd]) => [`with ${kit}`, cmd])].map(([on, cmd]) => `${on}: ${cmd}`);
  return [
    `${l.name} (${l.id}) ${l.url}`,
    l.tagline,
    `kind: ${[l.kind, ...(l.alsoCovers ?? [])].join(", ")} | ${l.frameworks.join(", ")} | ${l.styling} | weight ${l.weight} | a11y ${l.a11y} | ${l.maturity}`,
    l.stats?.stars || l.stats?.downloadsWeek
      ? `adoption: ${[l.stats.stars && `${l.stats.stars.toLocaleString("en")}★`, l.stats.starsWeek && `+${l.stats.starsWeek}★ this week`, l.stats.downloadsWeek && `${l.stats.downloadsWeek.toLocaleString("en")} npm/wk`].filter(Boolean).join(", ")}`
      : "",
    l.paid ? `paid: ${l.paid.what} (${l.paid.price})` : "cost: free",
    l.parts ? `parts (${l.parts.free.length} free${l.parts.paid?.length ? `, ${l.parts.paid.length} paid` : ""}): ${list(l.parts.free, 40, 420)}${l.parts.paid?.length ? `; paid only: ${list(l.parts.paid, 12, 120)}` : ""}` : "",
    `install: ${l.install}`,
    other.length ? `install elsewhere: ${other.join(" | ")}` : "",
    `usage:\n${l.usage}`,
    `note: ${l.note}`,
    `use for: ${l.useFor.join("; ")}`,
    `avoid when: ${l.avoidWhen.join("; ")}`,
    l.pairsWith?.length ? `pairs with: ${l.pairsWith.join(", ")}` : "",
    l.alternatives?.length ? `alternatives: ${l.alternatives.join(", ")}` : "",
    ...integrations.filter((i) => i.lib === l.id && i.official).map((i) => `mcp: ${mcpSetup(i, "Claude Code")}`),
  ]
    .filter(Boolean)
    .join("\n");
}
