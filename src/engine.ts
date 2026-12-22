// Selection engine: pure functions over the registry. The MCP server formats what these return.
// Everything is deterministic keyword scoring; the calling agent makes the final judgment from the reasons.

import { supportsDate, pickPart, seatMap, shadcnSetup } from "./parts.ts";
import { artDirection, dateChoice, decisions, htmlOnly, matchesSeatMap, negations, noInstall } from "./decisions.ts";
import { paywalled } from "./atlas.ts";
import { siteTypes } from "./registry/index.ts";
import type { Aesthetic, AestheticId, Framework, Kind, Library, SiteType } from "./registry/schema.ts";
import { STOP, stem, stems } from "./words.ts";

export { negations };

// Words that mean the same job. Keys and values are stems (see `stem`).
const SYN: Record<string, string[]> = {
  notification: ["toast"], snackbar: ["toast"], alert: ["toast"],
  modal: ["dialog"], popup: ["dialog", "popover"], sheet: ["drawer"], bottomsheet: ["drawer"],
  counter: ["number"], streak: ["number"], price: ["number"], stat: ["number"], ticker: ["number"], balance: ["number"], balanc: ["number"], pric: ["number"], // "balancing", "pricing"
  palette: ["command"], spotlight: ["command"], cmdk: ["command"],
  glassmorphism: ["glass"], frost: ["glass"], translucent: ["glass"],
  graph: ["chart"], plot: ["chart"], analytic: ["chart", "dashboard"],
  gradient: ["background", "shader"], shader: ["background"], hero: ["background", "landing"],
  earn: ["confetti"], achievement: ["confetti"], // "stars earned", an achievement: a celebration; not "unlock" (Face ID unlock)
  gallery: ["carousel"], lookbook: ["carousel"], lightbox: ["carousel"], productpage: ["gallery", "carousel"],
  carousel: ["slider", "swipe"], swipe: ["gesture"], drag: ["gesture", "dnd"],
  chat: ["agent", "message"], llm: ["agent", "chat"], ai: ["agent"], typ: ["typewriter"],
  resiz: ["resizable"], animation: ["motion", "animate"], animate: ["motion"], transition: ["motion"],
  morph: ["text", "transition"], icon: ["icon"], webgl: ["3d"], three: ["3d"],
};

const expand = (ws: Iterable<string>) => {
  const out = new Set<string>();
  for (const s of ws) {
    out.add(s);
    for (const x of SYN[s] ?? []) out.add(x);
  }
  return out;
};
/** A text's words and their synonyms, for scoring. */
export const terms = (text: string) => expand(stems(text));

/** A job's words, each with its synonyms, and the terms it scores with. */
type Job = { ws: string[][]; all: Set<string> };
const wordsOf = (text: string) => [...new Map(stems(text).map((s) => [s, [s, ...(SYN[s] ?? [])]])).values()];
const jobOf = (text: string): Job => ({ ws: wordsOf(text), all: terms(text) });

/** Stemmed words padded with spaces: `words(a).includes(words(b))` is a whole-word phrase match ("dev-tool" = "dev tool"). */
export const words = (s: string) => ` ${s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map(stem).join(" ")} `;

// Registry text is fixed for the life of the Worker, so parse each string once (keeps a plan well under 10ms CPU):
// its words, and with their synonyms.
const parsed = new Map<string, { raw: string[]; all: Set<string> }>();
const parse = (text: string) => {
  let p = parsed.get(text);
  if (!p) {
    const raw = stems(text);
    parsed.set(text, (p = { raw, all: expand(raw) }));
  }
  return p;
};
const overlap = (q: Set<string>, text: string) => {
  let n = 0;
  for (const w of parse(text).all) if (q.has(w)) n++;
  return n;
};
// How many of a job's words a text names, for fit and avoid decisions (scores use `overlap`). A word counts once
// however many synonyms match, and so does a text word two job words share ("number counter" vs "a number"). A job
// word matches a text that says it, a synonym of it, or a word it is a synonym of; never through two hops ("hero" ->
// background <- "gradient").
const matched = ({ ws, all }: Job, text: string, shared = overlap(all, text)) => {
  if (!shared) return 0;
  const { all: t, raw } = parse(text);
  let n = 0;
  for (const [w, ...syn] of ws) if (t.has(w!) || syn.some((a) => raw.includes(a))) n++;
  return Math.min(n, shared);
};
// A use case without what it rules out: "projects that avoid Tailwind entirely" is no reason for a Tailwind brief.
// Keyed by the registry's own arrays, not the library: merging stats makes new library objects every minute
// (server.ts), and a cache keyed by those started empty on every first request, after the Worker's warm-up too.
const uses = new WeakMap<string[], string[]>();
const usesOf = (l: Library) => uses.get(l.useFor) ?? uses.set(l.useFor, l.useFor.map((u) => negations(u).want)).get(l.useFor)!;
// The situation each avoid line describes: the text before its colon, not the alternative it names.
const situations = new WeakMap<string[], string[]>();
// Negated words describe what the situation lacks ("no Tailwind in the stack"), so a brief that says Tailwind is no match.
const situationsOf = (l: Library) => situations.get(l.avoidWhen) ?? situations.set(l.avoidWhen, l.avoidWhen.map((a) => negations(a.split(":")[0]!).want)).get(l.avoidWhen)!;
/** How closely a library's own avoidWhen describes the job (counted from `least` words), and the line that does when
 * it shares 2+ words. */
function avoidance(l: Library, job: Job, least = 2) {
  let n = 0, i = -1;
  situationsOf(l).forEach((sit, j) => {
    const t = overlap(job.all, sit);
    const m = t >= least && t > n ? matched(job, sit, t) : 0; // never above its term overlap
    if (m > n) [n, i] = [m, j];
  });
  return { n, line: n >= 2 ? l.avoidWhen[i] : undefined };
}

// Brief words -> the kinds of library an app needs. Order is the order needs are reported in.
const NEEDS: [Kind, RegExp][] = [
  ["motion", /\b(animat|motion|transition|spring|micro.?interaction|delight|breath|inhale|exhale)/], // not "smooth": a smooth checkout is frictionless, not animated
  ["text-effects", /\b(morph|text effect|scramble|typewriter|typing|counters?\b|(?<!phone )numbers?\b|prices?\b|stats?\b|balances?\b|ticker|copy button|streaks?\b|monthly (?:and|or|\/) (?:yearly|annual)|pricing (?:toggle|switch))/], // not "score": a score gauge is a chart
  ["interaction", /\b(drawer|sheet|bottom.?sheet|carousel|slider|swipe|gesture|drag|sortable|reorder|kanban|lookbook|lightbox|product page)/], // not "gallery": controls over one can be glass
  ["feedback", /\b(toast|notification|snackbar|alert|skeleton|loading|loader|spinner|confetti|celebrat|(?:lesson|level|quiz|course|workout) complete|stars? earned|achievement)/], // not "progress": a progress bar is a kit part
  ["command", /\b(command|cmd.?k|spotlight|quick search|search palette)|⌘k/],
  ["glass", /\b(glass(?!es)|translucent|frosted|refract|visionos)/],
  ["background", /\b((?<!solid |solid colou?r |plain |white |black )background|gradient|shader|aurora|grain|noise|dither|particle)/], // a solid colour background is CSS
  ["3d", /\b(3d|webgl|three\.?js|r3f|scene|model viewer|spline)/],
  ["charts", /\b((?<!seat |seating )charts?\b|(?<!(?:node|knowledge|dependency|social|scene) )graphs?\b(?! editor)|dashboard|analytic|metric|plot|visuali|data journalism|data stor|spending by|sparkline)/], // not "breakdown" or "by category": a plan breakdown or a category filter is no chart
  ["agent-ui", /\b(chat|agent|llm|ai assistant|copilot|prompt)/], // not "stream": a video stream is no chat
  ["scroll", /\b((?<!infinite |virtual |virtualized )scroll(?!bar| area)|parallax|longform|storytelling|scrollytell)/],
  ["tables", /\b(data ?tables?|data ?grids?|spreadsheet|sortable columns|(?<!pricing |periodic |coffee |dining |kitchen |book a |reserve a )tables?\b(?! of contents| tennis| booking| reservation))/],
  ["editor", /\b(rich.?text|wysiwyg|(?:text|markdown|block|document|docs?|code|source|python|sql|json|notion.?(?:like|style)) editor|(?<!(?:video|photo|image|audio|music|level|map|pdf) )editor app|notes? app|note.?taking|flowchart|node.?based|workflow (?:builder|editor|canvas)|diagram editor|node (?:graph|editor)|nodes\b[^.,;]{0,30}\bedges|(?:connect|link) (?:the )?(?:workflow )?(?:nodes|blocks)|graph editor|mind ?map)/],
  ["code", /\b(code (?:samples?|snippets?|blocks?|examples?)|syntax highlight|highlighted code)/], // not "code editor": that is an editor
  ["icons", /\bicons?\b/],
];
// The same patterns run to the end of the word, to quote what asked for a kind ("confetti", "bottom sheet").
const QUOTE = new Map(NEEDS.map(([k, re]) => [k, new RegExp(`(?:${re.source})[a-z]*`, "g")]));
const quote = (text: string, kind: Kind) => text.match(QUOTE.get(kind)!)?.join(" ") ?? "";
const KIT = /\b(ui (library|kit)|component.?(library|kit)|design system)\b/;
const kindsIn = (text: string) => new Set(NEEDS.filter(([, re]) => re.test(text)).map(([k]) => k));
/**
 * The job's object: the last kind named in its opening phrase, before "of", "with", "showing"... ("tiny sparkline
 * showing the bitcoin price" is a chart; "animated typing headline" a text effect; "price that rolls" a number).
 */
const leadKind = (text: string) => {
  const head = text.split(/\b(?:of|for|with|showing|shows|that|which|in|on|to|from|by|where|when|and)\b|[,.;:]/)[0] ?? "";
  const at = (t: string) => NEEDS.map(([k, re]) => [k, Math.max(...[...t.matchAll(new RegExp(re.source, "g"))].map((m) => m.index), -1)] as const).filter(([, i]) => i >= 0);
  const found = [...(at(head).length ? at(head) : at(text))].sort((a, b) => b[1] - a[1]);
  // "Animated" or "animation" only says how; another kind named with it is the thing ("a typing animation").
  return (found.find(([k]) => k !== "motion") ?? found[0])?.[0];
};

const MATURITY = { established: 1, stable: 0.6, experimental: 0 } as const;
/** A library the asker hearted (their agent key, site/src/pages/mcp.ts): it wins a close call (within about a tenth of
 *  the leader's score), never a clear one. */
const LIKED = 1.1;

// shadcn registry items (`npx shadcn add ...`) install into a shadcn/ui project; under another kit they drag in a second setup.
const viaShadcn = (l: Library) => l.install.includes("shadcn@");
const pairs = (a: Library, b: Library) => !!(a.pairsWith?.includes(b.id) || b.pairsWith?.includes(a.id));
/** True when `lib` belongs to a different kit's ecosystem than the app's base kit. */
// Off the base kit: a shadcn registry install under another kit, or a library whose own avoidWhen names the base
// ("a shadcn/ui project already on Lucide": Phosphor is not the icon set under shadcn/ui).
const situationWords = new WeakMap<string[], string[]>();
const shunsBase = (lib: Library, base: Library) => {
  let ws = situationWords.get(lib.avoidWhen);
  if (!ws) situationWords.set(lib.avoidWhen, (ws = situationsOf(lib).map(words)));
  const { name, id } = idsOf(base);
  return ws.some((w) => w.includes(name) || w.includes(id));
};
const otherKit = (lib: Library, base: Library) => viaShadcn(lib) && base.id !== "shadcn-ui" && !viaShadcn(base);
export const offKit = (lib: Library, base: Library) => otherKit(lib, base) || shunsBase(lib, base);
const isFoundation = (k: Kind | undefined) => k === "component-kit" || k === "primitives";
const isEffectsKit = (l: Library) => l.kind === "component-kit" && !!l.alsoCovers?.some((k) => k === "motion" || k === "background" || k === "text-effects");
// A kit installed whole (Mantine, MUI) is an app's base, never the answer to one job: the project's own kit has that part.
const wholeKit = (l: Library) => l.kind === "component-kit" && !viaShadcn(l) && !isEffectsKit(l) && !l.themed;
// Whether a tagline names one of the words: whole stems, or a long stem's longer form ("animat" -> "animation").
const names = (said: string[], text: string) => {
  for (const t of parse(text).all) for (const w of said) if (t === w || (w.length >= 5 && t.startsWith(w))) return true;
  return false;
};
// Whether a library names what was asked: in its tagline or a use case, and for a kit that ships it, a part.
const namesIn = (said: string[], l: Library, parts = false) =>
  names(said, l.tagline) || l.useFor.some((u) => names(said, u)) || (parts && !!l.parts && names(said, l.parts.free.join(" ")));
// A library's id and name as `words`, built once.
const ids = new WeakMap<string[], { name: string; id: string }>();
const idsOf = (l: Library) => {
  let t = ids.get(l.useFor);
  if (!t) ids.set(l.useFor, (t = { name: words(l.name), id: words(l.id) }));
  return t;
};

export type Scored = { lib: Library; score: number; why: string; caution?: string };

// Libraries named by an everyday word: "a motion designer's portfolio" names no library. They count as named only
// when the brief says them as a library.
// Matched on the brief as `words` (lowercase, punctuation gone): "motion.dev" is "motion dev".
const EVERYDAY: Record<string, RegExp> = {
  motion: / (?:framer motion|motion dev|motion react|motion (?:library|package)|(?:use|using|with) motion) (?!design|graphic)/,
  shaders: / shader (?:com|library|package) /, // "a shader hero" asks for a shader, not for shaders.com
};
/** Whether `text` (as `words`) names the library: its id or name, said as a library when that is an everyday word. */
const namesLib = (text: string, l: Library) =>
  (text.includes(idsOf(l).name) || text.includes(idsOf(l).id)) && (!EVERYDAY[l.id] || EVERYDAY[l.id]!.test(text));

/** A brief without the look's id, name and signals. */
const lookless = (text: string, look?: Aesthetic) => (look ? [look.id, look.name.toLowerCase(), ...look.signals].reduce((t, sig) => t.replaceAll(sig, " "), text) : text);

// What a need says on its own, read once: a plan asks `pick` about one brief some thirty times, a slot and a base kit at a
// time. Only the latest is kept, since the text comes from callers.
let lastNeed: { need: string; read: ReturnType<typeof readText> } | undefined;
const readText = (need: string) => {
  const { want, not: excluded } = negations(need);
  // “No component kit” still allows a standalone toast described as a component.
  const not = excluded.replace(/\bcomponent (?:kits?|library|libraries)\b/g, "kit");
  return { want, not, own: terms(want), no: terms(not), kinds: kindsIn(want), lead: leadKind(want) };
};
const readNeed = (need: string) => (lastNeed?.need === need ? lastNeed : (lastNeed = { need, read: readText(need) })).read;

/**
 * Best libraries for one purpose ("copy button feedback", "hero background"), or for one `kind` slot of a plan.
 * Only real fits come back, so the list is empty when nothing fits. `use`: what the user said to use, which leads the
 * jobs it fits.
 */
export function pick(
  libs: Library[],
  need: string,
  opts: { framework?: Framework; look?: Aesthetic; kind?: Kind; limit?: number; base?: Library; like?: ReadonlySet<string>; use?: ReadonlySet<string> } = {},
): Scored[] {
  const { want, not, own, no, kinds, lead } = readNeed(need);
  if (!opts.kind && noInstall(need)) return [];
  if (!opts.kind && matchesSeatMap(want)) {
    const project = libs.find(l => namesKit(l, words(want)) && !isEffectsKit(l));
    if (project && project.id !== "shadcn-ui") return [];
    const lib = seatMap(libs, opts.framework ?? "react", not);
    return lib && opts.limit !== 0 ? [{ lib, score: 1, why: "Seat Map supports taken and accessible seat ids. Verify keyboard navigation and offer a labelled list." }] : [];
  }
  // The words themselves, without synonyms: "no shaders" rules out shadergradient, not every background library.
  // "no shaders" also rules out what shaders run on (WebGL, three.js), not only libraries that say shader.
  const noWords = [...new Set(words(not).split(" ").filter((w) => w.length > 3 && !STOP.has(w)).flatMap((w) => [w, ...(NO_ALSO[w] ?? [])]))];
  const hits = new Set(kinds);
  if (KIT.test(want)) hits.add("component-kit");
  const { look, kind: slot } = opts;
  const foundation = isFoundation(slot);
  // A slot's own word ("chart") ranks inside it; "component kit" says nothing every kit does not. Words that asked for
  // another slot are no reason here: "a data table and toasts" does not make a skeleton loader fit the toasts.
  const elsewhere = slot && !foundation ? terms(NEEDS.filter(([k]) => k !== slot).map(([k]) => quote(want, k)).join(" ")) : undefined;
  const q = elsewhere ? new Set([...[...own].filter((t) => !elsewhere.has(t)), ...terms(`${slot} ${quote(want, slot!)}`)]) : own;
  const ownW = jobOf(want);
  // In a plan slot, where the brief is a whole page, an avoid line is matched on its own words, not their synonyms: "a
  // photo carousel and a reservation form" is not bencho's "form controls (select, slider, switch)" via carousel ->
  // slider. A single job and the base kit keep synonyms ("landing page with animations" is shadcn's "whole point is
  // motion").
  const plainW: Job = { ws: ownW.ws.map((w) => [w[0]!]), all: new Set(stems(want)) };
  const qW: Job = elsewhere ? { ws: [...new Map([...ownW.ws.filter((w) => !elsewhere.has(w[0]!)), ...wordsOf(`${slot} ${quote(want, slot!)}`)].map((w) => [w[0], w])).values()], all: q } : ownW;
  // A kind the look added (springs for apple) is filled by its picks only: brief words that happen to match are not a reason.
  const unasked = slot && !foundation && !hits.has(slot);
  if (slot) hits.add(slot);
  const family = look && (look.family ?? look.id);
  // The look's own words name the look, not a library: "liquid glass music player" is not the liquid-glass library.
  const task = lookless(want, look);
  const said = words(task);
  // An explicit empty list is the look's decision to use no library for the kind (glassmorphism's glass is CSS).
  // It holds unless the brief asks for the kind outside the look's own words ("like linear ... with a shader hero").
  const none = !!slot && look?.picks[slot]?.length === 0 && !kindsIn(look.signals.reduce((t, sig) => t.replaceAll(sig, " "), want)).has(slot);
  const usable = opts.framework ? new Set(libs.filter((l) => l.frameworks.includes(opts.framework!)).map((l) => l.id)) : undefined;
  const out: (Scored & { home: boolean; fit: number; picked: boolean; mine: boolean })[] = [];
  // The fit of the closest library its own avoidWhen ruled out: the job is that situation, so anything that fits it less
  // goes too ("drag and drop file upload": not dnd-kit, so not vaul either), and when it does the job's own kind, so
  // does anything that fits only as well ("gantt chart": recharts says no, and no chart library names gantt). A base
  // layer is chosen on other grounds.
  let ruled = 0;
  let peer = false;
  const spared = new Set<string>(); // what the ruling avoid lines send the job to ("...: use recharts")
  for (const lib of libs) {
    if (opts.framework && !lib.frameworks.includes(opts.framework)) continue;
    // A base layer is a foundation kit: not a library that also ships a few components (glisse, agent-ui sets), nor an
    // effects kit (Aceternity), which surfaces under motion or background instead.
    if (slot && (foundation ? lib.kind !== slot || isEffectsKit(lib) : lib.kind !== slot && !lib.alsoCovers?.includes(slot))) continue;
    const named = namesLib(said, lib);
    if (none && !named) continue;
    // One job is a part of the project's kit, not a reason to adopt a second whole kit (a date picker is not MUI).
    if (!foundation && !named && wholeKit(lib) && lib !== opts.base && !hits.has("component-kit")) continue;
    // The user's pick for this slot stands as the look's own would: they chose their icons, whatever the look draws.
    // It holds for its own kind: "use shadcn/ui" makes it the base, not the chat UI over a chat specialist.
    const mine = !!opts.use?.has(lib.id) && (slot ? lib.kind === slot : !hits.size || hits.has(lib.kind));
    const picked = (mine && !!slot) || (!!look && [...(slot ? [slot] : hits)].some((k) => look.picks[k]?.includes(lib.id)));
    let best = "", bestN = 0, sum = 0, bestW = 0;
    for (const [k, u] of lib.useFor.entries()) {
      const t = usesOf(lib)[k]!;
      const n = overlap(q, t);
      sum += n;
      if (n > bestN) [best, bestN] = [u, n];
      if (n > bestW) bestW = Math.max(bestW, matched(qW, t, n)); // never above n, q's term overlap
    }
    const fit = Math.max(bestW, matched(qW, lib.tagline)); // job words its best use case or tagline names
    const kindFit = hits.has(lib.kind) ? (hits.size > 1 ? (lib.kind === (slot ?? lead) ? 6 : -1) : 4) : lib.alsoCovers?.some((k) => hits.has(k)) ? 1.5 : 0;
    // A real fit: named, the look's pick, or the job's words in a use case or the tagline of a library of its kind.
    // Kits that are a look (98.css, NES.css) come only with that look, or for a job that describes them closely.
    if (!named && !picked) {
      // With a look, only that look's picks (Windows XP gets xp-css, never 7.css); without one, a job that describes the
      // kit in its own words ("windows 95 settings dialog"), not the slot's ("component kit"), and names its theme: the
      // tagline before the colon. "Progress bar" is not NES.css, whose tagline lists progress bars after it.
      if (lib.themed && (look || !matched(ownW, lib.tagline.split(":")[0]!) || Math.max(matched(ownW, lib.tagline), ...lib.useFor.map((u) => matched(ownW, u))) < 2)) continue;
      if (!foundation && (unasked || (hits.size ? !kindFit || fit < 1 : fit < 2))) continue;
    }
    // A kind the look added ranks in the look's own order; words in the brief are about other things. A base kit serves
    // the whole app, so one word its use cases share with the brief is no reason ("invoicing tool" is not Mantine's
    // "internal tool", glass "panels" not an admin panel), unless that word is the kit's own name (Nuxt UI for "nuxt").
    const stray = foundation && !named && fit < 2 && !overlap(q, `${lib.id} ${lib.name}`);
    let score = unasked ? 0 : stray ? kindFit : bestN * 3 + (sum - bestN) + kindFit + overlap(q, `${lib.id} ${lib.name} ${lib.tagline}`) * 2 + overlap(q, lib.note) * 0.5;
    if (look) score += lookBonus(lib, look, usable);
    if (opts.base && opts.base !== lib) score += offKit(lib, opts.base) ? -6 : pairs(lib, opts.base) ? 2 : 0;
    // The situation before the colon counts, not the alternative it names. Closer than the library's best use case:
    // not this library ("Python code editor" is not tiptap), nor anything that fits the job less; as close: a warning.
    const { n: avoid, line } = named ? { n: 0, line: undefined } : avoidance(lib, slot && !foundation ? plainW : ownW);
    // A base kit whose avoid line sends the job to an effects kit stays the base, with the warning: effects kits sit on
    // top of one (shadcn/ui: "start from magic-ui ..., keep shadcn for forms").
    const ontop = foundation && !!line && libs.some((l) => isEffectsKit(l) && line.includes(l.id));
    // The look's own pick for its slot yields only to a close match, not two stray words ("one big button" is not
    // number-flow's "big one-off stat").
    const kept = !!slot && picked && avoid < 3;
    if (line && avoid > bestW && !ontop && !kept) {
      // In a plan slot only a library of the slot's own kind rules the rest out: a kit's "forms, tables, menus" line
      // is about another part of a restaurant page, not its photo carousel.
      if (!foundation && fit >= ruled && (!slot || lib.kind === slot)) {
        if (fit > ruled) {
          peer = false;
          spared.clear();
        }
        ruled = fit;
        peer ||= hits.has(lib.kind);
        const remedy = line.slice(line.indexOf(":"));
        for (const l of libs) if (remedy.includes(l.id)) spared.add(l.id);
      }
      continue;
    }
    // A still look (minimal, corporate, civic: "nothing moves unless the user did something") warns about motion it did
    // not pick: an on-load text effect or ambient shader breaks its own rule.
    const restless = !!look && !picked && !named && !mine && [lib.kind, ...(lib.alsoCovers ?? [])].some((k) => MOVING.includes(k)) && STILL.test(look.motion);
    const caution = line && avoid >= bestW ? line : restless ? `${look!.name} keeps still: ${look!.motion.match(STILL)![0]}` : undefined;
    if (caution) score -= restless ? 8 : 3;
    // "no shaders": not paper-shaders or shadergradient (inside an id), nor a tagline that says shader.
    if (!named && noWords.some((w) => `${lib.id} ${lib.name}`.toLowerCase().includes(w) || words(`${lib.tagline} ${best}`).includes(` ${w} `))) continue;
    if (no.size && overlap(no, `${best} ${lib.tagline}`)) score -= 3; // "no animation and charts": not the animated charts
    if (score <= 0 && !named && !(mine && picked)) continue;
    score += Math.min(1.5, (lib.stats?.starsWeek ?? 0) / 400); // momentum breaks ties, never overrides fit
    const home = named || picked || mine || !family || lib.aesthetic.includes(family as AestheticId);
    const why = named ? "named in the brief" : (!unasked && !stray && best) || (picked ? "look's pick" : lib.tagline);
    out.push({ lib, score: (score + MATURITY[lib.maturity]) * (opts.like?.has(lib.id) ? LIKED : 1), why, caution, home, fit, picked, mine });
  }
  // What asked for each kind ("typewriter", "confetti", "bottom sheet"), not counting the look's own words ("aurora").
  const asks = new Map<Kind, string[][]>();
  for (const k of slot ? (unasked ? [] : [slot]) : hits) {
    const a = QUOTE.has(k) ? wordsOf(quote(task, k)) : [];
    if (a.length) asks.set(k, a);
  }
  // Names every word of it, each as itself or a synonym: "data journalism" is not echarts' "big data".
  const says = (s: Scored, k: Kind) => s.why === "named in the brief" || asks.get(k)!.every((w) => namesIn(w, s.lib));
  // Go outside the look only when nothing curated for it fits, or only outsiders name what was asked: a minimal
  // counter gets number-flow, not rough-notation; a playful bottom sheet gets vaul, not a set of tactile sliders.
  const answers = (s: Scored) => hits.has(s.lib.kind) && (!asks.has(s.lib.kind) || says(s, s.lib.kind));
  // A library that names the asked word itself beats one that names only a synonym of it: an organic "photo gallery
  // carousel" is embla-carousel, not use-gesture's "swipe".
  const exact = (s: Scored) => hits.has(s.lib.kind) && (!asks.has(s.lib.kind) || s.why === "named in the brief" || asks.get(s.lib.kind)!.every((w) => namesIn([w[0]!], s.lib)));
  const inLook = out.filter((s) => s.home && hits.has(s.lib.kind));
  const outside = (f: (s: Scored) => boolean) => out.some((s) => !s.home && f(s));
  const homeFits = !foundation && inLook.length > 0 && (inLook.some(exact) || (!outside(exact) && (inLook.some(answers) || !outside(answers))));
  const fits = out.filter((s) => (!homeFits || s.home) && (s.fit > ruled || (s.fit === ruled && !peer) || spared.has(s.lib.id) || s.why === "named in the brief" || (!!slot && s.picked)));
  // One job: when a library of the asked kind names the ask, the rest of the kind do not fit (a typewriter headline is
  // not a hand-drawn underline). A plan slot leads with the one that names it instead, and keeps its alternatives.
  const off = new Set<Scored>();
  if (!slot)
    for (const k of asks.keys()) {
      const covers = (s: Scored) => s.lib.kind === k || !!s.lib.alsoCovers?.includes(k);
      if (fits.some((s) => covers(s) && says(s, k))) for (const s of fits) if (covers(s) && !says(s, k)) off.add(s);
    }
  // A transition for a toast cannot supply the toast itself.
  if (!slot && /\btoasts?\b/.test(want) && !hits.has("motion") && fits.some(s => s.lib.kind === "feedback"))
    for (const s of fits) if (s.lib.kind === "motion" && !s.mine && !s.picked && s.why !== "named in the brief") off.add(s);
  const date = !slot && dateChoice.test(want);
  return fits
    .filter((s) => !off.has(s) && (!date || supportsDate(s.lib)))
    .sort((a, b) => Number(b.mine) - Number(a.mine) || b.score - a.score)
    .slice(0, opts.limit ?? 3)
    .map(({ home: _, fit: __, picked: ___, mine: ____, ...s }) => slot ? s : { ...s, lib: pickPart(s.lib, want) });
}

/** `usable`: ids that run on the plan's framework, so a Svelte plan ranks shadcn-svelte as the look's first kit. */
function lookBonus(lib: Library, look: Aesthetic, usable?: Set<string>): number {
  let b = 0;
  const i = lib.aesthetic.indexOf(look.family ?? look.id); // libraries are tagged with families; a style inherits
  if (i >= 0) b += 2 - i * 0.4;
  for (const ids of Object.values(look.picks)) {
    const r = (usable ? ids?.filter((id) => usable.has(id)) : ids)?.indexOf(lib.id) ?? -1;
    if (r >= 0) b = Math.max(b, 8 - 2 * r); // the look's own picks should usually win
  }
  return b;
}

// Words after a part's own name that add nothing ("progress bar" is the Progress part).
const FILLER = new Set(["bar", "component", "element", "widget"]);
const NO_ALSO: Record<string, string[]> = { shader: ["webgl", "webgpu", "glsl", "three"], webgl: ["shader", "webgpu", "three"] };
const STILL = /no looping animation[^.;]*|nothing moves unless[^.;]*|^(?:almost )?none\b[^.;]*/i;
const MOVING: Kind[] = ["motion", "text-effects", "background"];
// Words that turn a part into another thing a kit's part of that name is not.
const KIND_OF = new Set(["masonry", "gantt", "org", "infinite", "virtual", "virtualized", "kanban", "tree", "flame", "sankey", "radar", "nested"].map(stem));
const QUALITY = new Set(["accessible", "simple", "basic", "custom", "styled", "responsive", "modern", "clean", "nice", "good", "small", "large", "big", "mobile", "keyboard", "searchable"].map(stem));

/** Kits whose own parts cover a job no specialist fits ("tabs" -> shadcn-ui's Tabs), the look's kit first. */
export function kitParts(libs: Library[], need: string, opts: { framework?: Framework; look?: Aesthetic } = {}) {
  // Only what the job asks for: "a striking hero, no gradients, no shaders" is no kit's Gradient Background.
  const { want: lower, not } = negations(need);
  const no = words(not).split(" ").filter((w) => w.length > 3 && !STOP.has(w));
  const all = lower.split(/[^a-z0-9]+/).filter((w) => w && !STOP.has(w)).map(stem);
  const said = all.filter((w) => !FILLER.has(w));
  if (!said.length) return [];
  const q = new Set([...terms(lower), ...all]);
  const framework = opts.framework ?? "react"; // plans assume React too
  // A part must be named whole by the job, and name two of its words when it has two or more ("rich text editor", not
  // "Text"); a one-word part may be any word of a job that names no kind ("tabs, we use shadcn" -> Tabs): a gantt
  // chart is not a kit's Chart, nor a map's draggable marker its Marker.
  const min = Math.min(2, said.length);
  // ...unless the word right before it makes it a different thing: "masonry grid" is no kit's Grid, while "pricing
  // tabs", "profile avatar" and "with a progress bar" keep Tabs, Avatar and Progress.
  const tokens = lower.split(/[^a-z0-9]+/).filter((w) => w && !FILLER.has(stem(w)));
  const modified = tokens.slice(0, -1).some((w) => KIND_OF.has(stem(w)));
  const last = kindsIn(lower).size || modified ? undefined : said.at(-1); // set: one-word parts may match
  return libs
    .filter((l) => (l.kind === "component-kit" || l.kind === "primitives") && l.frameworks.includes(framework) && (!l.themed || (!!opts.look && lookBonus(l, opts.look) >= 4)))
    .flatMap((lib) => {
      // The most complete match wins: "OTP input" is a kit's Input OTP, not its Input.
      const part = lib.parts?.free.filter((p) => {
        const w = words(p.replace(/([a-z])([A-Z])/g, "$1 $2")).trim().split(" ");
        return (w.length >= min || (last !== undefined && w.length === 1 && q.has(w[0]!))) && w.every((t) => q.has(t)) && !w.some((t) => no.includes(t));
      }).sort((x, y) => y.split(/\s+/).length - x.split(/\s+/).length)[0];
      return part ? [{ lib, part, rank: (opts.look ? lookBonus(lib, opts.look) : 0) + MATURITY[lib.maturity] }] : [];
    })
    .sort((a, b) => b.rank - a.rank)
    .slice(0, 3);
}


/** Whole lowercase words with plurals folded ("glass cards" = "glass card"), padded with spaces. No other stemming:
 * a look's words must be said as written, so "weather" is not "weathered". */
const plain = (s: string) =>
  ` ${s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map((w) => (w.length > 4 && w.endsWith("ies") ? `${w.slice(0, -3)}y` : w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w)).join(" ")} `;
// Everyday words that also name a look ("a smooth checkout", "clean code") and component words ("bottom sheet for
// filters") count for little and never pick a look on their own.
const WEAK = new Set(["smooth", "fluid", "soft", "clean", "simple", "raw", "fun", "calm", "warm", "quiet", "premium", "elegant", "natural", "friendly", "sheet", "bottom sheet", "gesture", "table", "blur", "physical"].map(plain));
// "in the Fluent look", "windows 98 style": a look's name or signal said with one of these names it outright.
const QUALIFIERS = ["look", "style", "styled", "aesthetic", "vibe", "theme", "feel", "inspired"];
type Phrases = { sigs: string[]; bare: string[]; all: string[] };
const phrases = new WeakMap<Aesthetic, Phrases>();
function phrasesOf(a: Aesthetic): Phrases {
  let p = phrases.get(a);
  if (p) return p;
  const sigs = a.signals.map(plain);
  // A family's id or name counts said bare ("playful fintech app"). So does a style's when it is two words or more
  // ("neo-brutalism", "Material You"); a one-word style name is an everyday word ("Fluent", "Memphis") until qualified.
  const names = a.family ? [a.id, ...a.name.replace(/\(.*?\)/g, "").split("/")].map(plain) : [plain(a.id), plain(a.name)];
  const bare = a.family ? names.filter((n) => n.trim().includes(" ")) : names;
  phrases.set(a, (p = { sigs, bare, all: [...new Set([...names, ...sigs])] }));
  return p;
}

/** Which looks a brief asks for, strongest first. Phrases beat single words; on a tie a style beats its family. */
export function detectLooks(looks: Aesthetic[], brief: string): Aesthetic[] {
  const text = plain(brief);
  // Each look's matched phrases: signals, names said bare, and names or signals said with a qualifier.
  const found = looks.map((a) => {
    const p = phrasesOf(a);
    const named = p.bare.filter((n) => text.includes(n));
    for (const n of p.all) if (text.includes(n)) {
      for (const w of QUALIFIERS) if (text.includes(`${n}${w} `)) named.push(`${n}${w} `);
      if (text.includes(` look${n}`)) named.push(` look${n}`); // "look: fluent", the site's copy-prompt form
      if (text.includes(` like${n}`)) named.push(` like${n}`); // "like Vercel": a reference brand names the look
    }
    return { a, named, sigs: p.sigs.filter((s) => text.includes(s)) };
  });
  // A phrase inside a longer one another look matched belongs to that look: "material design 3" is Material You, not
  // Material Design, and "bloomberg terminal style" is data-dense, not terminal.
  const mine = new Map(found.map((f) => [f.a, new Set([...f.named, ...f.sigs])]));
  const firstAt = (a: Aesthetic) => Math.min(...[...mine.get(a)!].map((t) => text.indexOf(t)).filter((i) => i >= 0), Infinity);
  const all = found.flatMap((f) => [...mine.get(f.a)!].map((t) => [t, f.a] as const));
  const shadowed = (s: string, a: Aesthetic) => all.some(([t, b]) => b !== a && t.length > s.length && t.includes(s) && !mine.get(a)!.has(t));
  const own = new Map(
    found.map(({ a, named, sigs }) => {
      const strong = named.some((n) => !shadowed(n, a)) ? 2 : 0;
      let s = strong, weak = 0;
      // A signal that is the look's own id ("cottagecore") names it outright, like a bare family name; not for the
      // corporate family's industry styles, whose ids are domains ("fintech app" is a domain, "playful" the look).
      const byId = (w: string) => w === plain(a.id) && !strong && a.family !== "corporate" ? 2 : 0;
      for (const w of sigs) if (!shadowed(w, a)) WEAK.has(w) ? (weak += 0.5) : (s += w.trim().split(" ").length + byId(w));
      // Weak and component words alone never pick a look: "a smooth checkout flow" stays on the default.
      return [a.id, s > 0 ? s + weak : 0] as const;
    }),
  );
  // A style refines its family, so words for the family count toward a style the brief also names
  // ("native ios ... bottom sheet" is ios-native, not just apple). A family still wins when no style matches.
  const total = (a: Aesthetic) => own.get(a.id)! + (a.family && own.get(a.id)! > 0 ? own.get(a.family) ?? 0 : 0);
  return looks
    .map((a) => ({ a, s: total(a) }))
    .filter((x) => own.get(x.a.id)! > 0)
    // Tied, the look the brief says first ("a risograph printed zine" is risograph; zine is the format).
    .sort((x, y) => y.s - x.s || Number(!!y.a.family) - Number(!!x.a.family) || firstAt(x.a) - firstAt(y.a))
    .map((x) => x.a);
}

/** What carries the page (3D, scroll motion, photo and video), if the brief says: most signal words, whole words only. */
function detectSite(brief: string): SiteType | undefined {
  const text = plain(brief);
  const said = (s: SiteType) => s.signals.map(plain).filter((sig) => text.includes(sig)).reduce((n, sig) => n + sig.trim().split(" ").length, 0);
  return siteTypes.map((s) => ({ s, n: said(s) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n)[0]?.s;
}

export type PlanItem = {
  kind: Kind;
  pick?: Scored;
  alternatives: Scored[];
  /** The base kit's part that covers it. */
  part?: string;
  /** The brief's words this pick answers ("bottom sheet"); unset for what the look added unasked. */
  asked?: string;
  /** For the base kit: the parts the page's sections need ("Accordion" for an FAQ), in the kit's own names. */
  components?: string[];
};
export type Plan = {
  look: Aesthetic;
  lookGuessed: boolean;
  /** The brief named no look and the user's saved one stood in (`prefer`). */
  lookSaved?: boolean;
  also: Aesthetic[];
  /** What carries the page apart from its look (3D, scroll motion, media): its picks lead their kinds. */
  site?: SiteType;
  /** Jobs that need guidance beyond a package. A dependency-free plan has only these. */
  decisions: string[];
  shadcn?: ReturnType<typeof shadcnSetup>;
  items: PlanItem[];
  framework: Framework;
  frameworkGuessed: boolean;
  frameworkSaved?: boolean;
  /** Kinds the brief ruled out ("no animation"). */
  skipped: Kind[];
  /** A kit the brief names that the registry does not curate ("we use chakra"): the plan keeps it and has no base pick. */
  uncurated?: string;
  /** The brief asks for dark but the look's ground is light (fintech is white by default). */
  darkOnLight?: boolean;
  /** A phone screen: touch targets and the on-screen keyboard matter. */
  mobile?: boolean;
};

/** Relative luminance of a #rgb/#rrggbb colour; undefined for gradients and other values. */
const luminance = (c: string) => {
  const h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c)?.[1];
  if (!h) return undefined;
  const [r, g, b] = (h.length === 3 ? [...h].map((x) => x + x) : [h.slice(0, 2), h.slice(2, 4), h.slice(4)]).map((x) => parseInt(x, 16) / 255);
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};

const FRAMEWORK_WORDS: [Framework, RegExp][] = [
  ["react-native", /react native|expo\b/],
  ["vue", /\bvue\b|nuxt/],
  ["svelte", /svelte/],
  ["solid", /\bsolid(?:-?js\b| js\b| ?start\b)/], // "solid colour background" is not SolidJS
  ["angular", /angular/],
  ["vanilla", /vanilla|no framework|plain html/],
  ["react", /react|next\.?js|remix|tanstack|vite/],
];

const rankIn = (ids: string[], id: string) => (ids.includes(id) ? ids.indexOf(id) : ids.length);

/** Framework a brief names, if any. Pass the brief with its negations cut out: "not Angular" names no framework. */
export const detectFramework = (brief: string) => FRAMEWORK_WORDS.find(([, re]) => re.test(brief.toLowerCase()))?.[0];
/** The framework a single job runs on: the one it names, else React, as plans assume ("a Vue bottom sheet" is Vue). */
export const jobFramework = (need: string): Framework => detectFramework(negations(need).want) ?? "react";

/** The user's saved look and framework, minus what the text rules out ("no glassmorphism", "not vue or angular"). A
 *  text naming curated kits none of which run on the saved framework ("we use mantine" for a Vue user) drops it.
 *  Detection in
 *  the text still wins over both. */
export function stillWanted(libs: Library[], looks: Aesthetic[], text: string, prefer?: { look?: string; framework?: Framework }) {
  const { want, not } = negations(text);
  const no = new Set(prefer?.look && not ? detectLooks(looks, not).map((a) => a.id) : []);
  const look = looks.find((a) => a.id === prefer?.look && !no.has(a.id) && !no.has(a.family ?? ""));
  const said = words(want);
  const alias = ELSEWHERE.find(([, re]) => re.test(want))?.[0];
  // Bare "shadcn" names no framework (it has ports for most), so it does not count here; "shadcn/ui" names the React one.
  const kits = libs.filter((l) => namesKit(l, said, alias, false));
  const fw = prefer?.framework;
  const refused = FRAMEWORK_WORDS.some(([f, re]) => f === fw && re.test(not.toLowerCase()));
  const framework = fw && !refused && (!kits.length || kits.some((k) => k.frameworks.includes(fw))) ? fw : undefined;
  return { look, framework };
}

/** Whether a brief's words name this kit: its id, its name, a popular alias, or (with `ports`) "shadcn" for every shadcn-* port. */
const namesKit = (l: Library, said: string, alias?: string, ports = true) =>
  (l.kind === "component-kit" || l.kind === "primitives") && (said.includes(words(l.id)) || said.includes(words(l.name)) || l.id === alias || (ports && l.id.startsWith("shadcn-") && said.includes(" shadcn ")));

// Popular kits by the names people call them ("antd", "chakra"). A curated one is the base; naming one the registry does
// not curate keeps the project's kit instead of quietly swapping in another.
const ELSEWHERE: [string, RegExp][] = [
  ["chakra-ui", /\bchakra\b/], ["ant-design", /\bant ?design\b|\bantd\b/], ["bootstrap", /\bbootstrap\b(?! (?:a|an|the|my|our|this|new)\b)/],
  ["bulma", /\bbulma\b/], ["primereact", /\bprime ?react\b/], ["blueprintjs", /\bblueprint ?js\b/],
  ["element-plus", /\belement[ -]?plus\b/], ["quasar", /\bquasar\b/], ["naive-ui", /\bnaive[ -]?ui\b/],
  ["semantic-ui", /\bsemantic[ -]?ui\b/], ["flowbite", /\bflowbite\b/], ["tamagui", /\btamagui\b/],
  ["gluestack-ui", /\bgluestack\b/], ["ionic", /\bionic\b/], ["carbon", /\bcarbon design\b/], ["polaris", /\bpolaris\b/],
];

// Id words that name no particular kit ("xp-css" is named by "xp", not "css").
const GENERIC = new Set(["css", "ui", "js", "react", "kit", "components"]);
// Raw looks build on unstyled primitives; a kit would impose its own look.
const RAW: AestheticId[] = ["brutalist", "editorial", "luxury", "retro"];
// Bare nouns in a look's `avoid` list rule a kind out ("gradients and glass"); qualified ones ("gradients behind text") do not.
const BARE: [Kind, string[]][] = [
  ["background", ["shader", "gradient", "shader background", "gradient background", "animated background"]],
  ["motion", ["animation", "motion"]],
  ["glass", ["glass", "glassmorphism", "blur"]],
  ["scroll", ["smooth scroll", "smooth scroll library", "scroll jacking"]],
];
const avoided = (look: Aesthetic) => {
  const items = new Set(look.avoid.flatMap((a) => a.split(":")[0]!.split(/,|\bor\b|\band\b/).map(words)));
  return new Set(BARE.filter(([, nouns]) => nouns.some((n) => items.has(words(n)))).map(([k]) => k));
};

// Kit parts a page's sections call for: what in the brief asks, then the parts, each as the names kits give the same
// part ("Input|Text Field"); the first the base kit ships is taken.
const SECTIONS: [RegExp, string[]][] = [
  [/\b(faq|frequently asked)/, ["Accordion"]],
  [/\b(pricing|plans?|tiers?|subscriptions?)\b/, ["Card", "Badge|Chip"]],
  [/\b(leaderboard|rankings?|high ?scores?)\b/, ["Leaderboard|Table"]],
  [/\b(tables?|shipments|orders|invoices|transactions)\b/, ["Table"]],
  [/\b(form|sign ?up|log ?in|contact|checkout|add (?:a|an))\b/, ["Input|Text Field|Text Input|List Input", "Label"]],
  [/\b(settings?|preferences)\b/, ["Switch|Toggle", "Select|Native Select"]],
  [/\btabs?\b/, ["Tabs"]],
  [/\b(dialog|modal|confirm)\b/, ["Dialog|Modal"]],
  [/\bsearch\b/, ["Search Field|Searchbar|Input"]],
  [/\b(avatars?|profiles?|team|testimonials?|reviews?|authors?|players?)\b/, ["Avatar"]],
  [/\b(dashboard|kpis?|stats?|metrics|overview|home screen|cards?)\b/, ["Card"]],
  [/\bsidebar\b/, ["Sidebar"]],
  [/\b(progress|streaks?|goals?)\b/, ["Progress|Progress Bar|Progressbar"]],
  [/\b(sliders?|volume|seek|scrub|now.playing|music player)\b/, ["Slider|Range"]],
  [/\b(thumbs|ratings?|votes?)\b/, ["Toggle Group|Toggle"]],
  [/\b(chat|assistant)\b/, ["Textarea|Text Area", "Scroll Area"]],
  [dateChoice, ["Date Picker|DatePicker|Date Input"]],
  [/\b(calendar|schedul\w*)\b/, ["Calendar"]],
  [/\b(habits?|todos?|checklist|tasks?)\b/, ["Checkbox"]],
  [/\b(sizes?|metals?|variants?|colou?r options?)\b/, ["Radio Group|Toggle Group|Segmented|Segmented Control"]],
  [/\b(suggested|suggestions?|tags?|status)\b/, ["Badge|Chip"]],
  [/\bdropdown\b/, ["Dropdown Menu|Menu"]],
];
// Kit parts a specialist in the plan does instead: the kit's Carousel is not used next to embla-carousel.
const PART_KIND: Record<string, Kind> = {
  carousel: "interaction", drawer: "interaction", sheet: "interaction", "action sheet": "interaction", chart: "charts",
  command: "command", spotlight: "command", sonner: "feedback", toast: "feedback", notification: "feedback",
  skeleton: "feedback", spinner: "feedback", "data table": "tables", message: "agent-ui", bubble: "agent-ui",
  "message scroller": "agent-ui", messages: "agent-ui", messagebar: "agent-ui", attachment: "agent-ui", "code block": "code",
};

/** The base kit's parts a page needs: a Button always, then each section's parts the kit ships, then any part the
 * brief names outright ("a leaderboard"), minus what a specialist in the plan does instead. */
export function kitComponents(kit: Library, text: string, items: PlanItem[]): string[] {
  const parts = kit.parts?.free ?? [];
  if (!parts.length) return [];
  const has = new Map(parts.map((p) => [p.toLowerCase(), p]));
  const taken = new Set(items.filter((i) => i.pick && i.pick.lib !== kit).map((i) => i.kind));
  const out = new Set<string>();
  const add = (names: string) => {
    const p = names.toLowerCase().split("|").map((n) => has.get(n)).find(Boolean);
    if (p && !(PART_KIND[p.toLowerCase()] && taken.has(PART_KIND[p.toLowerCase()]!))) out.add(p);
  };
  add("Button");
  const said = words(text);
  for (const [re, ps] of SECTIONS) if (re.test(text)) ps.forEach(add);
  for (const p of parts) if (p.includes(" ") || p.length > 5) if (said.includes(words(p))) add(p);
  return [...out].slice(0, 8);
}

/** The look a plan builds in, and how it was settled: the one passed, else the brief's own, else the user's saved one,
 *  else Minimal. */
export function planLook(libs: Library[], looks: Aesthetic[], brief: string, opts: { look?: string; prefer?: { look?: string; framework?: Framework } }) {
  const { want } = negations(brief);
  const direction = artDirection(want);
  const found = opts.look ? looks.filter((a) => a.id === opts.look) : detectLooks(looks, direction.page);
  if (!opts.look && !found.length && direction.hint && direction.page === want) {
    const implied = looks.find(a => a.id === direction.hint);
    if (implied) found.push(implied);
  }
  const fallback = looks.find((a) => a.id === "minimal") ?? looks[0];
  if (!fallback) throw new Error("registry has no aesthetics");
  const prefer = stillWanted(libs, looks, brief, opts.prefer);
  const saved = found.length ? undefined : prefer.look;
  return { look: found[0] ?? saved ?? fallback, found, saved, prefer, direction };
}

/** Picks for a whole app brief: the base kit first, then one per job, ranked to fit that kit and the look. A kind holds
 * several when the brief names several jobs in it ("a carousel and a drawer"). `prefer`: the user's saved look and
 * framework, used only where neither the call nor the brief names one. `use`: the libraries they said to use, which lead
 * their jobs unless the brief names another. */
export function plan(libs: Library[], looks: Aesthetic[], brief: string, opts: { framework?: Framework; look?: string; like?: ReadonlySet<string>; use?: ReadonlySet<string>; prefer?: { look?: string; framework?: Framework } } = {}): Plan {
  const { want, not } = negations(brief);
  const mobileWords = /\b(mobile|phones?|iphone|android|ios app|pwa|expo|react native)\b/.test(want);
  const { look, found, saved, prefer, direction } = planLook(libs, looks, brief, opts);
  const family = look.family ?? look.id;
  const detected = opts.framework ?? detectFramework(want) ?? (htmlOnly(want) ? "vanilla" : undefined);
  const savedFw = detected ? undefined : prefer.framework;
  const named = detected ?? savedFw;
  const site = detectSite(want);
  // The site type's picks score as the look's own in its slots, so they are candidates even where the look has none.
  // A style's family words are look words too ("frosted" for visionOS): they ask for the look, not for a library.
  const famWords = looks.find((a) => a.id === look.family)?.signals ?? [];
  const tuned = { ...look, signals: [...look.signals, ...famWords], picks: site ? { ...look.picks, ...site.picks } : look.picks };
  const framework = named ?? "react";
  const mobile = mobileWords || framework === "react-native";

  // Saying no to the kind itself ("without charts", "no animation") rules it out. Saying no to one technique while
  // asking for the kind in other words ("soft gradients, no shaders") keeps the slot; pick drops the shaders.
  const saysKind = (k: Kind) => new RegExp(`\\b(${k === "motion" ? "motion|animat" : k.replace(/s$/, "")})`).test(not);
  const ruledOut = new Set([...kindsIn(not)].filter((k) => saysKind(k) || !kindsIn(want).has(k)));
  const restricted = noInstall(brief);
  const context = {
    look,
    lookGuessed: !found.length && !saved,
    ...(saved && { lookSaved: true }),
    also: found.slice(1, 3),
    site,
    decisions: [...decisions(brief, framework, { want, not }, restricted), ...direction.notes],
    framework,
    frameworkGuessed: !named,
    ...(savedFw && { frameworkSaved: true }),
    skipped: [...ruledOut],
    darkOnLight: /\bdark\b/.test(want) && (luminance(look.swatch.bg) ?? 0) > 0.5,
    mobile,
  };
  if (restricted) return { ...context, items: [] };

  // A kit the brief names ("we use mantine", "on shadcn") is the base, whatever the look prefers.
  const said = words(want);
  const alias = ELSEWHERE.find(([, re]) => re.test(want))?.[0];
  const kit = libs.find((l) => l.frameworks.includes(framework) && namesKit(l, said, alias));
  // Next, a style's own kit (pixel-art's 8bitcn, neo-brutalism's restyled shadcn/ui) beats its family's base layer.
  // Picks a style leaves out are its family's (merged in the registry index), so "own" means different from the family's.
  const fam = looks.find((a) => a.id === look.family);
  const ownKind = fam && (["component-kit", "primitives"] as const).find((k) => look.picks[k]?.length && look.picks[k]!.join() !== fam.picks[k]?.join());
  const uncurated = kit ? undefined : alias;
  // Only a foundation kit can be the base: magazine's device-mockup set (opensource-ui) is an extra, not an app's kit.
  // One whose own avoidWhen fits the brief better than its use cases is out ("Mac OS 9 Platinum": not 1-bit system.css),
  // and one whose avoidWhen fits it as well goes behind the rest ("federal benefits form": govuk-frontend says uswds).
  // Of several, the one the brief names by its id ("Windows XP" -> xp-css over 98-css), else one whose use cases it
  // clearly describes ("a coding-agent CLI in Ink" -> termcn over webtui), else the first.
  const ws = jobOf(want);
  const describes = (l: Library) => Math.max(0, ...usesOf(l).map((u) => matched(ws, u)));
  const avoids = (l: Library) => avoidance(l, ws, 1).n;
  const fitting = (ownKind && !uncurated ? look.picks[ownKind]! : [])
    .flatMap((id) => libs.filter((l) => l.id === id && l.frameworks.includes(framework) && !isEffectsKit(l)))
    .filter((l) => avoids(l) < 2 || avoids(l) <= describes(l));
  const clear = fitting.filter((l) => !avoids(l) || avoids(l) < describes(l));
  const ownKits = clear.length ? clear : fitting;
  const own =
    ownKits.find((l) => l.id.split("-").some((w) => !GENERIC.has(w) && said.includes(` ${w} `))) ??
    ownKits.reduce<Library | undefined>((b, l) => (b && describes(l) < describes(b) + 2 ? b : l), undefined);
  // The user's own base kit comes after a kit or a look the brief names (Windows 98 needs 98.css), before the default.
  const yours = uncurated || (own && found.length) ? undefined : [...(opts.use ?? [])].map((id) => libs.find((l) => l.id === id)).find((l) => l && isFoundation(l.kind) && l.frameworks.includes(framework) && !isEffectsKit(l) && !l.addOn);
  const chosen = kit ?? yours ?? own;
  const baseKind: Kind = kit?.kind ?? yours?.kind ?? (own && ownKind) ?? (RAW.includes(family) && !uncurated ? "primitives" : "component-kit");
  // Unforced, never a kit that is mostly paid (Kobra): the base is the one thing a plan cannot swap out later.
  // An alternative base its own avoidWhen warns about is no alternative ("US government": not govuk-frontend).
  // Nor an add-on (audiocn's players and meters): it sits on a kit. One that fits the brief best gets its own line.
  const kits = kit || uncurated ? [] : pick(libs, brief, { framework, look, kind: baseKind, limit: 8, like: opts.like, use: opts.use });
  // An experimental kit (boardui) goes behind proven ones unless the look picks it: "dashboard" made a new copy-in kit
  // the base over shadcn/ui, and builders could not run its CLI.
  const proven = (s: Scored) => s.lib.maturity !== "experimental" || !!look.picks[baseKind]?.includes(s.lib.id);
  const fitKits = kits.filter((s) => s.lib !== chosen && !paywalled(s.lib) && !s.lib.addOn && !(chosen && s.caution));
  const ranked = [...fitKits].sort((a, b) => Number(proven(b)) - Number(proven(a)));
  // It is still offered, as an alternative in its fit order.
  const others = (s?: Scored) => fitKits.filter((x) => x !== s).slice(0, 2);
  const addOn: PlanItem[] = kits[0]?.lib.addOn ? [{ kind: baseKind, pick: kits[0], alternatives: [] }] : [];
  const chosenItem: PlanItem = chosen
    ? { kind: baseKind, pick: { lib: chosen, score: 0, why: kit ? "named in the brief" : yours ? "the user's pick" : "look's own kit" }, alternatives: others() }
    : { kind: baseKind, pick: ranked[0], alternatives: others(ranked[0]) };

  const asked = kindsIn(want);
  // What the look adds unasked (glass adds a backdrop), minus what its own rules avoid (Memphis is flat: no shader). A
  // page gets no shader just for being a landing page, and a 3D scene is the page's one showpiece: no backdrop with it.
  const extras = new Set<Kind>(look.needs);
  // A default every page gets: motion where the user acts (presses, drags, menus, entrances), with the look's own
  // motion library, unless the look has none (corporate, civic: CSS transitions only). It covers gestures too; a sheet
  // or carousel library comes only with a part that asks for one: builders never used one added for a phone screen.
  if (look.picks.motion?.length) extras.add("motion");
  for (const k of avoided(look)) extras.delete(k);
  if (asked.has("3d")) extras.delete("background");
  // A site type adds what carries it (a motion-led site scrubs and smooths scroll) whatever the look's motion rule, and
  // drops what fights it (a shader behind a video); what the brief itself asks for stays.
  for (const k of site?.needs ?? []) extras.add(k);
  for (const k of site?.drops ?? []) extras.delete(k);
  const needs = new Set([...asked, ...extras, "icons" as const]);
  const slotSaid = words(lookless(want, look));
  // One kind can hold several jobs ("a photo carousel and a size-guide drawer"). Each phrase the slot's pick does not
  // name gets the library of that kind that does, when there is one; a phrase nothing names stays with the slot's pick.
  const jobs = (kind: Kind, items: PlanItem[], base: Library | undefined): PlanItem[] => {
    const [first] = items;
    if (!first?.pick || !asked.has(kind)) return items;
    const phrases = [...new Set(want.match(QUOTE.get(kind)!) ?? [])];
    const covers = (l: Library, m: string) => wordsOf(m).every((w) => namesIn(w, l));
    const out: PlanItem[] = [{ ...first }];
    const owner = new Map<string, PlanItem>();
    // The libraries the brief names for this kind ("we use Swiper and Vaul") are its picks, and nothing else is added;
    // otherwise each further job gets the library that names it, within the brief's exclusions ("no vaul").
    const lead = first.pick.lib, notSaid = words(not);
    const named = libs.filter((l) => l.kind === kind && l.frameworks.includes(framework) && namesLib(slotSaid, l) && l !== lead);
    for (const l of named) out.push({ kind, pick: { lib: l, score: 20, why: "named in the brief" }, alternatives: [] });
    const exact = (l: Library, m: string) => wordsOf(m).every((w) => namesIn([w[0]!], l));
    for (const m of phrases) {
      let it = out.find((i) => exact(i.pick!.lib, m)) ?? out.find((i) => covers(i.pick!.lib, m));
      const s = it || named.length || namesLib(slotSaid, lead) ? undefined : pick(libs, m, { framework, look: tuned, kind, limit: 8, base, like: opts.like, use: opts.use }).find((s) => s.lib.kind === kind && covers(s.lib, m) && !namesLib(notSaid, s.lib));
      if (s && !out.some((i) => i.pick!.lib === s.lib)) out.push((it = { kind, pick: s, alternatives: [] }));
      owner.set(m, it ?? out[0]!);
    }
    for (const it of out) it.asked = phrases.filter((m) => owner.get(m) === it).join(", ") || undefined;
    return out;
  };
  const slots = (layer: Library | undefined) => {
    const base = layer?.kind === "component-kit" ? layer : undefined;
    return NEEDS.map(([k]) => k).filter((k) => needs.has(k) && k !== baseKind && !ruledOut.has(k)).flatMap((kind) => jobs(kind, slot(kind, layer, base), base));
  };
  // The best pick for one kind under this base layer, with its alternatives.
  const slot = (kind: Kind, layer: Library | undefined, base: Library | undefined): PlanItem[] => {
    // Under a kit we do not curate, shadcn registry items would drag in a second setup.
    const r = pick(libs, brief, { framework, look: tuned, kind, limit: 8, base, like: opts.like, use: opts.use }).filter((s) => !(uncurated && viaShadcn(s.lib)));
    // The project wins: a library the brief names for this job ("we use Tabler Icons") is the pick, like a named kit.
    const mine = libs.find((l) => l.kind === kind && l.frameworks.includes(framework) && namesLib(slotSaid, l));
    if (mine) return [{ kind, pick: r.find((s) => s.lib === mine) ?? { lib: mine, score: 20, why: "named in the brief" }, alternatives: r.filter((s) => s.lib !== mine).slice(0, 2) }];
    // Libraries built for this kind lead, unless they belong to another kit; kits that merely cover it follow.
    // Among them, one whose tagline names what the brief asked for ("confetti") leads the look's general pick.
    const asks = [...terms(quote(want, kind))];
    const lead = (s: Scored) => 2 * Number(s.lib.kind === kind && !(base && offKit(s.lib, base))) + Number(names(asks, `${s.lib.tagline} ${s.why}`));
    r.sort((x, y) => lead(y) - lead(x));
    // The site type's picks lead their kinds whatever the look: a motion-led site scrubs with GSAP.
    const first = site?.picks[kind];
    if (first) r.sort((x, y) => rankIn(first, x.lib.id) - rankIn(first, y.lib.id));
    // The user's pick leads them all, unless it installs into another kit or misses the asked thing the leader names
    // ("confetti" is not Sonner, whoever said to use Sonner). A note that it does not suit the kit (Phosphor under
    // shadcn/ui) is advice they already weighed.
    const says = (s: Scored) => names(asks, `${s.lib.tagline} ${s.why}`);
    const theirs = r.find((s) => opts.use?.has(s.lib.id) && s.lib.kind === kind && !(base && otherKit(s.lib, base)) && (says(s) || !says(r[0]!)));
    if (theirs) r.unshift(...r.splice(r.indexOf(theirs), 1));
    // Prefer what the base kit already ships over an extra install, unless a specialist is made to pair with it. It
    // must ship the thing asked for, not just the kind: Mantine's notifications are toasts, not confetti.
    if (!theirs && base?.alsoCovers?.includes(kind) && (!asks.length || namesIn(asks, base, true)) && !r.some((s) => s.lib.kind === kind && pairs(s.lib, base))) {
      const ships = r.find((s) => s.lib === base) ?? { lib: base, score: 0, why: base.tagline };
      return [{ kind, pick: ships, alternatives: r.filter((s) => s !== ships && lead(s) >= 2).slice(0, 2) }];
    }
    // The look's pick shuns the base kit (Phosphor under shadcn/ui): the base kit's own pairing for this kind leads,
    // scored as the look's pick would have been on-kit (its -6 undone, +2 for pairing) so the stack is not docked.
    const mate = !theirs && base && r[0] && offKit(r[0].lib, base) ? libs.find((l) => l.kind === kind && l.frameworks.includes(framework) && base.pairsWith?.includes(l.id)) : undefined;
    if (mate) return [{ kind, pick: { lib: mate, score: r[0]!.score + 8, why: `pairs with ${base!.name}` }, alternatives: r.slice(0, 2) }];
    if (r[0]) return [{ kind, pick: r[0], alternatives: r.slice(1, 3) }];
    if (!asked.has(kind)) return []; // the look added it, but nothing it picks runs on this framework (glass on React Native)
    // Nothing curated runs on this framework; the base kit may ship the part (panelui's BottomSheet on React Native).
    // When something does but none fits the job (a gantt chart), the kit's generic part does not either.
    const gap = !libs.some((l) => l.kind === kind && l.frameworks.includes(framework));
    const part = gap && layer && kitParts([layer], quote(want, kind), { framework })[0]?.part;
    return [part ? { kind, pick: { lib: layer, score: 0, why: part }, alternatives: [], part } : { kind, alternatives: [] }];
  };
  // A kind's extra jobs do not count: a base kit is judged by its best pick per kind, not by how many jobs a kind has.
  const total = (b: Scored | undefined, items: PlanItem[]) => (b?.score ?? 0) + items.reduce((n, i, j) => n + (items.findIndex((x) => x.kind === i.kind) === j ? i.pick?.score ?? 0 : 0), 0);
  let baseItem = chosenItem;
  let items = slots(chosenItem.pick?.lib);
  // Unforced, choose the base by the whole stack it leads to: a kit that wins on its own words but strands the
  // best specialist for the brief's main job (Astryx vs assistant-ui for a chat app) loses to one that pairs.
  if (!chosen && !uncurated && baseKind === "component-kit")
    for (const cand of ranked.slice(1, 3)) {
      if (!proven(cand)) continue;
      const alt = slots(cand.lib);
      if (total(cand, alt) > total(baseItem.pick, items)) [baseItem, items] = [{ kind: baseKind, pick: cand, alternatives: others(cand) }, alt];
    }
  if (baseItem.pick) baseItem = { ...baseItem, components: kitComponents(baseItem.pick.lib, lookless(want, look), items) };
  const shadcn = baseItem.pick?.lib.id === "shadcn-ui" ? shadcnSetup(want) : undefined;
  if (shadcn) context.decisions.push(shadcn.note);
  if (baseItem.pick?.lib.id === "shadcn-ui" && matchesSeatMap(want)) {
    const lib = seatMap(libs, framework, not);
    if (lib) items.push({ kind: "interaction", asked: "seat map", pick: { lib, score: 1, why: "Seat Map supports taken and accessible seat ids" }, alternatives: [] });
  }
  return { ...context, items: [baseItem, ...addOn, ...items], uncurated, shadcn };
}
