// Text formatting for tool answers. Kept free of server deps so the site can show exactly what agents get.
import { paywalled } from "./atlas.ts";
import type { Plan, Scored, kitParts } from "./engine.ts";
import { integrations, mcpSetup, type Integration } from "./registry/integrations.ts";
import { resourceKinds, resources, type Resource, type ResourceKind } from "./registry/resources.ts";
import type { Aesthetic, Framework, Kind, Library, SiteType } from "./registry/schema.ts";

const hot = (l: Library) => (l.stats?.starsWeek ? ` | +${l.stats.starsWeek}★ this week` : "");
/** The command that installs `l` in a plan: its build for the base kit (BlockNote on shadcn/ui), else for the framework. */
export const install = (l: Library, fw?: Framework, base?: Library) => (base && l.installWith?.[base.id]) || (fw && l.installFor?.[fw]) || l.install;

export const line = (s: Scored, fw?: Framework, base?: Library) =>
  `${s.lib.id}: ${s.lib.tagline}${s.why === s.lib.tagline ? "" : ` | why: ${s.why}`} | ${install(s.lib, fw, base)}${s.lib.paid ? ` | paid tier: ${s.lib.paid.price}` : ""}${hot(s.lib)}${s.caution ? ` | careful: ${s.caution}` : ""}`;

/** A `pick` answer: the fits, or the kits that ship the part when no library fits. */
export function formatPick(fits: Scored[], parts: ReturnType<typeof kitParts>, fw?: Framework): string {
  if (fits.length) return fits.map((s) => line(s, fw)).join("\n");
  if (parts.length) return `None curated for this job. Kits that ship it: ${parts.map((p) => `${p.lib.id} (${p.part})`).join(", ")}. Use the part from the project's kit.`;
  return "None curated for this job: use a dedicated library or build it. Other words, or plan with the whole brief, may find one.";
}

// Capped by count and length so one big kit cannot blow the get budget; still answers "does it have a combobox?" for most kits.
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

// Design references to look at before building. Linked, never called: an agent with one of the MCPs uses its own.
const host = (url: string) => new URL(url).hostname.replace(/^www\./, "");
// Reference MCPs in the order to try them (Mobbin, Refero, then Inspo, which is free); later ones are niche.
const mcps = resources.filter((r) => r.kind === "references" && r.mcp).slice(0, 3).map((r) => `${r.mcp!.name.replace(/ MCP$/, "")}${r.mcp!.needsPaidPlan ? "" : " (free)"}`);
// Free galleries that hand over a real site's DESIGN.md, for when no reference MCP is connected.
const designMd = resources.filter((r) => r.id === "refero-styles" || r.id === "devault").map((r) => host(r.url)).join(" or ");
const refs = (L: Aesthetic) =>
  `refs: name a real one first: the user's, else search ${mcps.slice(0, -1).join(", ")} or ${mcps.at(-1)} if connected, else ${L.references.slice(0, 2).map((r) => `${r.name} ${host(r.url)}`).join(", ")} or a DESIGN.md from ${designMd}, and say how to connect one (get references)`;

export const SITE = "https://tastebase.design";
// An agent needs a few good options, not the whole shelf: the first ones (registry order, best first) and where the rest
// are. Up to ten, fewer where entries run long (a find's line carries its technique and palette), to hold the get budget.
const RESOURCES_SHOWN = 10, RESOURCES_CHARS = 2400;

/** One resource category, for `get <category>`, in registry order (best first; paid ones say so). `hide`: ids the
 *  asker hid from their agent. `query`: only entries naming its words, most words matched first. */
export const formatResources = (kind: ResourceKind, hide?: ReadonlySet<string>, query?: string) => {
  // shortcut: substring match with a plural trimmed, no synonyms; move to the engine's stems if agents miss entries.
  const terms = (query?.toLowerCase().match(/[a-z0-9]{2,}/g) ?? []).map((t) => (t.length > 3 ? t.replace(/s$/, "") : t));
  const score = (r: Resource) => terms.filter((t) => `${r.name} ${r.goodFor} ${r.cost}`.toLowerCase().includes(t)).length;
  // A site found down is never offered to an agent; the site still lists it, greyed out.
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

/** `get integrations`: MCP servers for UI libraries and design tools, each with its one-line setup. */
export const formatIntegrations = () =>
  "MCP servers for UI libraries and design tools (the user connects them):\n" +
  integrations.map((i) => `${integrationLine(i)} | ${i.goodFor}${i.note ? ` | ${i.note}` : ""}`).join("\n");

/** What carries the page (3D, scroll motion, photo and video) and how to build it: a plan line, or `get <id>`. */
export const formatSite = (s: SiteType) => `site: ${s.name} (its rules beat the look's motion rule) | ${s.build} | avoid: ${s.avoid.join("; ")}`;

// The design rules every look answer starts with. The last two hold for every look: in the design eval, pages lost
// to a missing part of the brief or to a bold look breaking the page far more often than to a library choice, and
// the judge's most common note on a lost page was a narrow column stranded in empty space at desktop width.
const rules = (L: Aesthetic) => [
  `vs: ${L.vs}`,
  `type: ${L.type}`,
  `colour: ${L.colour}`,
  `motion: ${L.motion}`,
  `avoid: ${L.avoid.join("; ")}`,
  refs(L),
  "brief first: build every part it names before styling; the first screen shows the main content working, not an empty hero; at desktop width fill it (columns, a side panel), never a phone-width column in empty space",
  "never, whatever the look: text under 4.5:1 contrast (on glass, over its lightest backdrop); a headline clipped or split mid-word at 390px; a font named, not loaded",
];
const lookName = (L: Aesthetic) => `${L.name} (${L.id}${L.family ? `, ${L.family} family` : ""})`;

/** `get <look id>`: the look's rules and its picks per kind. */
export const formatLook = (L: Aesthetic) =>
  [`look: ${lookName(L)}: ${L.summary}`, ...rules(L), `picks: ${Object.entries(L.picks).map(([k, ids]) => `${k} ${ids!.length ? ids!.join(", ") : "none (plain CSS)"}`).join("; ")}`, "building a page: plan it with the brief and this look for the installs"].join("\n");

/** `get looks`: every look id, styles grouped under their family. */
export const formatLooks = (looks: Aesthetic[]) =>
  "Pass one as look, or get <id> for its rules. family: its styles\n" +
  looks
    .filter((a) => !a.family)
    .map((f) => `${f.id}: ${looks.filter((s) => s.family === f.id).map((s) => s.id).join(", ") || "-"}`)
    .join("\n");

// What to build with when nothing curated fits a framework.
const DIY: Partial<Record<Framework, string>> = { "react-native": "React Native's Animated and Pressable, or Reanimated" };

// Reasons that say where a pick came from rather than what it does; the tagline says that.
const SOURCES = new Set(["look's pick", "look's own kit", "named in the brief", "the user's pick"]);
/** A plan line: the use case it was picked for stands in for its tagline (get has the rest), and only a mostly paid
 * library names its price. */
const planLine = (s: Scored, fw: Framework, base?: Library, cmd = install(s.lib, fw, base)) =>
  `${s.lib.id}: ${s.why === s.lib.tagline ? s.why : SOURCES.has(s.why) ? `${s.lib.tagline} (${s.why})` : s.why} | ${cmd}${paywalled(s.lib) ? ` | mostly paid: ${s.lib.paid?.price}` : ""}${hot(s.lib)}${s.caution ? ` | careful: ${s.caution}` : ""}`;

/** The base kit's install with the parts the page needs: a shadcn-style registry adds them by name, an npm kit lists
 * them. Builders skipped a kit whose line named no parts ("the page is one file"). */
export function kitInstall(l: Library, fw: Framework, parts: string[], setup?: Plan["shadcn"]): string {
  let cmd = install(l, fw);
  if (l.id === "shadcn-ui") {
    if (setup) cmd = [setup.init, cmd.split(" && ").at(-1)].filter(Boolean).join(" && ");
    parts = [...new Set(parts.flatMap(p => p === "Date Picker" ? ["Calendar", "Popover"] : [p]))];
  }
  if (!parts.length) return cmd;
  if (parts.includes("Date Picker") && l.id === "mantine") cmd += " @mantine/dates dayjs";
  const m = /^(.*npx shadcn@latest add )(.+)$/.exec(cmd);
  if (!m) return `${cmd} | use its ${parts.join(", ")}`;
  const args = m[2]!.split(/\s+/);
  const scope = /^@[\w-]+\//.exec(args[0]!)?.[0] ?? "";
  // Its flags stay: Fluid Functionalism's --overwrite keeps the CLI from prompting.
  return m[1] + [...parts.map((p) => scope + p.toLowerCase().replace(/\s+/g, "-")), ...args.filter((a) => a.startsWith("-"))].join(" ");
}

/** A step the plan's installs need before anything else: shadcn registry adds fail on a fresh app until init runs. */
export function firstStep(p: Plan): string | undefined {
  const base = p.items[0]?.pick?.lib;
  const registry = p.items.some((it) => it.pick && /^npx shadcn@latest add/.test(install(it.pick.lib, p.framework, base)));
  return registry && !/shadcn@latest init/.test(base ? install(base, p.framework) : "") ? "npx shadcn@latest init -b base -p nova" : undefined;
}

/** What to do with a slot nothing curated fills: the look's own "no library", a framework gap, or a job we do not cover. */
export const emptySlot = (p: Plan, kind: Kind) =>
  p.look.picks[kind]?.length === 0 ? "no library in this look: plain CSS" : kind === "motion" && !p.look.picks.motion ? "no motion library in this look: CSS transitions, as its motion rule says" : DIY[p.framework] ? `none curated for ${p.framework}; build it with ${DIY[p.framework]}` : "none curated for this; use a dedicated library or build it";

/** Phone screens: kit defaults (32px buttons, 16px checkboxes) fail touch, and the keyboard covers the field. */
export const MOBILE = "tap targets 44px or more (kit defaults are often 32px; size up buttons, checkboxes, toolbar icons), inputs 16px+ so iOS does not zoom, keep the focused field above the keyboard (viewport meta interactive-widget=resizes-content on the web)";

// Why a default slot is there (see the engine's defaults): every page moves where the user acts; a phone screen is touched.
const DEFAULT_WHY: Partial<Record<Kind, string>> = { motion: "presses, gestures, menus and entrances", icons: "every icon on the page: one size and stroke, set once" };

// Picks lead the plan: with the look's rules first, builders read the rules, hand-wrote the page and skipped every install.
export function formatPlan(p: Plan): string {
  const base = p.items[0]?.pick?.lib;
  const out = [
    `look: ${lookName(p.look)}${p.lookGuessed ? "; none named in the brief, so defaulted: pass look to change" : p.lookSaved ? "; the user's saved look" : ""}${p.also.length ? `; also fits: ${p.also.map((a) => a.id).join(", ")}` : ""}`,
    `framework: ${p.framework}${p.frameworkGuessed ? " (assumed; pass framework)" : p.frameworkSaved ? " (the user's default)" : ""}`,
    ...(p.skipped.length ? [`left out (brief said no): ${p.skipped.join(", ")}`] : []),
    ...p.decisions,
    ...(p.items.length ? ["Build now. Reuse installed parts, add missing picks and match project tokens. Use the references, type, colours and examples below. Only get a library if a missing API blocks you."] : []),
  ];
  // shadcn registry installs fail on a fresh app until init has run; say it once, non-interactively.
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
      // Why the slot is there: the brief's words, or the look or site that needs it. Builders skipped a look's shader
      // hero that the plan listed with no reason, as if it were optional.
      const why = i === 0 ? (it.components?.length ? "its parts for this page" : undefined) : it.asked ?? ((p.site?.needs.includes(it.kind) && `a ${p.site.name} needs it`) || (p.look.needs?.includes(it.kind) && `the ${p.look.name} look needs it`) || DEFAULT_WHY[it.kind] || undefined);
      const cmd = i === 0 ? kitInstall(it.pick.lib, p.framework, it.components ?? [], p.shadcn) : undefined;
      out.push(`${it.pick.lib.addOn ? `add-on for ${base?.id ?? "the kit"}` : it.kind}${why ? ` (${why})` : ""} -> ${planLine(it.pick, p.framework, base, cmd)}${rest}`);
      // Each specialist brings its usage: builders that saw only an install hand-wrote the part instead. Not the base kit
      // or motion where the user acts, which builders install and know. Icons do: builders knew lucide but set size and
      // stroke per icon (26/18/18px, strokes 2.2 and 3 on one page); the usage sets them once. The usage is written for the default install; another
      // framework's or kit's package has its own API (vue-sonner, @blocknote/shadcn). Its indentation and blank lines
      // go: they were a quarter of it.
      if (i > 0 && (it.kind === "icons" || why !== DEFAULT_WHY[it.kind]) && install(it.pick.lib, p.framework, base) === it.pick.lib.install) out.push(it.pick.lib.usage.split("\n").flatMap((l) => (l.trim() ? [`  ${l.trim()}`] : [])).join("\n"));
    }
  }
  if (p.items.length) out.push("Check each requested interaction, including custom work and failure states.");
  out.push(
    "",
    ...rules(p.look),
    ...(p.site ? [formatSite(p.site)] : []),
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
