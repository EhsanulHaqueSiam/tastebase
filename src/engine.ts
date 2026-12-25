import { supportsDate, datePicker, seatMap, shadcnSetup } from "./parts.ts";
import { artDirection, dateChoice, decisions, htmlOnly, matchesSeatMap, negations, noInstall } from "./decisions.ts";
import { paywalled } from "./atlas.ts";
import { siteTypes } from "./registry/index.ts";
import type { Aesthetic, AestheticId, Framework, Kind, Library, SiteType } from "./registry/schema.ts";
import { readMood, type Mood } from "./mood.ts";
import { phrase, STOP, stem, stems } from "./words.ts";

export { negations };

const SYN: Record<string, string[]> = {
  notification: ["toast"], snackbar: ["toast"], alert: ["toast"],
  modal: ["dialog"], popup: ["dialog", "popover"], sheet: ["drawer"], bottomsheet: ["drawer"],
  counter: ["number"], streak: ["number"], price: ["number"], stat: ["number"], ticker: ["number"], balance: ["number"], balanc: ["number"], pric: ["number"],
  palette: ["command"], spotlight: ["command"], cmdk: ["command"],
  glassmorphism: ["glass"], frost: ["glass"], translucent: ["glass"],
  graph: ["chart"], plot: ["chart"], analytic: ["chart", "dashboard"],
  gradient: ["background", "shader"], shader: ["background"], hero: ["background", "landing"],
  earn: ["confetti"], achievement: ["confetti"],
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
export const terms = (text: string) => expand(stems(text));

type Job = { ws: string[][]; all: Set<string> };
const wordsOf = (text: string) => [...new Map(stems(text).map((s) => [s, [s, ...(SYN[s] ?? [])]])).values()];
const jobOf = (text: string): Job => ({ ws: wordsOf(text), all: terms(text) });

export const words = (s: string) => ` ${s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map(stem).join(" ")} `;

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
const matched = ({ ws, all }: Job, text: string, shared = overlap(all, text)) => {
  if (!shared) return 0;
  const { all: t, raw } = parse(text);
  let n = 0;
  for (const [w, ...syn] of ws) if (t.has(w!) || syn.some((a) => raw.includes(a))) n++;
  return Math.min(n, shared);
};
const uses = new WeakMap<string[], string[]>();
const usesOf = (l: Library) => uses.get(l.useFor) ?? uses.set(l.useFor, l.useFor.map((u) => negations(u).want)).get(l.useFor)!;
const situations = new WeakMap<string[], string[]>();
const situationsOf = (l: Library) => situations.get(l.avoidWhen) ?? situations.set(l.avoidWhen, l.avoidWhen.map((a) => negations(a.split(":")[0]!).want)).get(l.avoidWhen)!;
function avoidance(l: Library, job: Job, least = 2) {
  let n = 0, i = -1;
  situationsOf(l).forEach((sit, j) => {
    const t = overlap(job.all, sit);
    const m = t >= least && t > n ? matched(job, sit, t) : 0;
    if (m > n) [n, i] = [m, j];
  });
  return { n, line: n >= 2 ? l.avoidWhen[i] : undefined };
}

const NEEDS: [Kind, RegExp][] = [
  ["motion", /\b(animat|motion|transition|spring|micro.?interaction|delight|breath|inhale|exhale)/],
  ["text-effects", /\b(morph|text effect|scramble|typewriter|typing|counters?\b|(?<!phone )numbers?\b|prices?\b|stats?\b|balances?\b|ticker|copy button|streaks?\b|monthly (?:and|or|\/) (?:yearly|annual)|pricing (?:toggle|switch))/],
  ["interaction", /\b(drawer|sheet|bottom.?sheet|carousel|slider|swipe|gesture|drag|sortable|reorder|kanban|lookbook|lightbox|product page)/],
  ["feedback", /\b(toast|notification|snackbar|alert|skeleton|loading|loader|spinner|confetti|celebrat|(?:lesson|level|quiz|course|workout) complete|stars? earned|achievement)/],
  ["command", /\b(command|cmd.?k|spotlight|quick search|search palette)|⌘k/],
  ["glass", /\b(glass(?!es)|translucent|frosted|refract|visionos)/],
  ["background", /\b((?<!solid |solid colou?r |plain |white |black )background|gradient|shader|aurora|grain|noise|dither|particle)/],
  ["3d", /\b(3d|webgl|three\.?js|r3f|scene|model viewer|spline)/],
  ["charts", /\b((?<!seat |seating )charts?\b|(?<!(?:node|knowledge|dependency|social|scene) )graphs?\b(?! editor)|dashboard|analytic|metric|plot|visuali|data journalism|data stor|spending by|sparkline)/],
  ["agent-ui", /\b(chat|agent|llm|ai assistant|copilot|prompt)/],
  ["scroll", /\b((?<!infinite |virtual |virtualized )scroll(?!bar| area)|parallax|longform|storytelling|scrollytell)/],
  ["tables", /\b(data ?tables?|data ?grids?|spreadsheet|sortable columns|(?<!pricing |periodic |coffee |dining |kitchen |book a |reserve a )tables?\b(?! of contents| tennis| booking| reservation))/],
  ["editor", /\b(rich.?text|wysiwyg|(?:text|markdown|block|document|docs?|code|source|python|sql|json|notion.?(?:like|style)) editor|(?<!(?:video|photo|image|audio|music|level|map|pdf) )editor app|notes? app|note.?taking|flowchart|node.?based|workflow (?:builder|editor|canvas)|diagram editor|node (?:graph|editor)|nodes\b[^.,;]{0,30}\bedges|(?:connect|link) (?:the )?(?:workflow )?(?:nodes|blocks)|graph editor|mind ?map)/],
  ["code", /\b(code (?:samples?|snippets?|blocks?|examples?)|syntax highlight|highlighted code)/],
  ["icons", /\bicons?\b/],
];
const QUOTE = new Map(NEEDS.map(([k, re]) => [k, new RegExp(`(?:${re.source})[a-z]*`, "g")]));
const quote = (text: string, kind: Kind) => text.match(QUOTE.get(kind)!)?.join(" ") ?? "";
const KIT = /\b(ui (library|kit)|component.?(library|kit)|design system)\b/;
const kindsIn = (text: string) => new Set(NEEDS.filter(([, re]) => re.test(text)).map(([k]) => k));
const leadKind = (text: string) => {
  const head = text.split(/\b(?:of|for|with|showing|shows|that|which|in|on|to|from|by|where|when|and)\b|[,.;:]/)[0] ?? "";
  const at = (t: string) => NEEDS.map(([k, re]) => [k, Math.max(...[...t.matchAll(new RegExp(re.source, "g"))].map((m) => m.index), -1)] as const).filter(([, i]) => i >= 0);
  const found = [...(at(head).length ? at(head) : at(text))].sort((a, b) => b[1] - a[1]);
  return (found.find(([k]) => k !== "motion") ?? found[0])?.[0];
};

const MATURITY = { established: 1, stable: 0.6, experimental: 0 } as const;
const LIKED = 1.1;

const viaShadcn = (l: Library) => l.install.includes("shadcn@");
const pairs = (a: Library, b: Library) => !!(a.pairsWith?.includes(b.id) || b.pairsWith?.includes(a.id));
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
const wholeKit = (l: Library) => l.kind === "component-kit" && !viaShadcn(l) && !isEffectsKit(l) && !l.themed;
const names = (said: string[], text: string) => {
  for (const t of parse(text).all) for (const w of said) if (t === w || (w.length >= 5 && t.startsWith(w))) return true;
  return false;
};
const namesIn = (said: string[], l: Library, parts = false) =>
  names(said, l.tagline) || l.useFor.some((u) => names(said, u)) || (parts && !!l.parts && names(said, l.parts.free.join(" ")));
const ids = new WeakMap<string[], { name: string; id: string }>();
const idsOf = (l: Library) => {
  let t = ids.get(l.useFor);
  if (!t) ids.set(l.useFor, (t = { name: words(l.name), id: words(l.id) }));
  return t;
};

export type Scored = { lib: Library; score: number; why: string; caution?: string };

const EVERYDAY: Record<string, RegExp> = {
  motion: / (?:framer motion|motion dev|motion react|motion (?:library|package)|(?:use|using|with) motion) (?!design|graphic)/,
  shaders: / shader (?:com|library|package) /,
};
const namesLib = (text: string, l: Library) =>
  (text.includes(idsOf(l).name) || text.includes(idsOf(l).id)) && (!EVERYDAY[l.id] || EVERYDAY[l.id]!.test(text));

const lookless = (text: string, look?: Aesthetic) => (look ? [look.id, look.name.toLowerCase(), ...look.signals].reduce((t, sig) => t.replaceAll(sig, " "), text) : text);

let lastNeed: { need: string; read: ReturnType<typeof readText> } | undefined;
const readText = (need: string) => {
  const { want, not: excluded } = negations(need);
  const not = excluded.replace(/\bcomponent (?:kits?|library|libraries)\b/g, "kit");
  const ownW = jobOf(want);
  const plainW: Job = { ws: ownW.ws.map(w => [w[0]!]), all: new Set(ownW.ws.map(w => w[0]!)) };
  const quotes = new Map<Kind, string>();
  const quoted = (kind: Kind) => {
    if (!quotes.has(kind)) quotes.set(kind, quote(want, kind));
    return quotes.get(kind)!;
  };
  return { want, not, ownW, plainW, quoted, no: terms(not), kinds: kindsIn(want), lead: leadKind(want) };
};
const readNeed = (need: string) => (lastNeed?.need === need ? lastNeed : (lastNeed = { need, read: readText(need) })).read;

export function pick(
  libs: Library[],
  need: string,
  opts: { framework?: Framework; look?: Aesthetic; kind?: Kind; limit?: number; base?: Library; like?: ReadonlySet<string>; use?: ReadonlySet<string> } = {},
): Scored[] {
  const { want, not, ownW, plainW, quoted, no, kinds, lead } = readNeed(need);
  const own = ownW.all;
  if (!opts.kind && noInstall(need)) return [];
  if (!opts.kind && matchesSeatMap(want)) {
    const project = libs.find(l => namesKit(l, words(want)) && !isEffectsKit(l));
    if (project && project.id !== "shadcn-ui") return [];
    const lib = seatMap(libs, opts.framework ?? "react", not);
    return lib && opts.limit !== 0 ? [{ lib, score: 1, why: "Seat Map supports taken and accessible seat ids. Verify keyboard navigation and offer a labelled list." }] : [];
  }
  const noWords = [...new Set(words(not).split(" ").filter((w) => w.length > 3 && !STOP.has(w)).flatMap((w) => [w, ...(NO_ALSO[w] ?? [])]))];
  const hits = new Set(kinds);
  if (KIT.test(want)) hits.add("component-kit");
  const { look, kind: slot } = opts;
  const foundation = isFoundation(slot);
  const elsewhere = slot && !foundation ? terms(NEEDS.filter(([k]) => k !== slot).map(([k]) => quoted(k)).join(" ")) : undefined;
  const q = elsewhere ? new Set([...[...own].filter((t) => !elsewhere.has(t)), ...terms(`${slot} ${quoted(slot!)}`)]) : own;
  const qW: Job = elsewhere ? { ws: [...new Map([...ownW.ws.filter((w) => !elsewhere.has(w[0]!)), ...wordsOf(`${slot} ${quoted(slot!)}`)].map((w) => [w[0], w])).values()], all: q } : ownW;
  const unasked = slot && !foundation && !hits.has(slot);
  if (slot) hits.add(slot);
  const family = look && (look.family ?? look.id);
  const task = lookless(want, look);
  const said = words(task);
  const none = !!slot && look?.picks[slot]?.length === 0 && !kindsIn(look.signals.reduce((t, sig) => t.replaceAll(sig, " "), want)).has(slot);
  const usable = opts.framework ? new Set(libs.filter((l) => l.frameworks.includes(opts.framework!)).map((l) => l.id)) : undefined;
  const out: (Scored & { home: boolean; fit: number; picked: boolean; mine: boolean })[] = [];
  let ruled = 0;
  let peer = false;
  const spared = new Set<string>();
  for (const lib of libs) {
    if (opts.framework && !lib.frameworks.includes(opts.framework)) continue;
    if (slot && (foundation ? lib.kind !== slot || isEffectsKit(lib) : lib.kind !== slot && !lib.alsoCovers?.includes(slot))) continue;
    const named = namesLib(said, lib);
    if (none && !named) continue;
    if (!foundation && !named && wholeKit(lib) && lib !== opts.base && !hits.has("component-kit")) continue;
    const mine = !!opts.use?.has(lib.id) && (slot ? lib.kind === slot : !hits.size || hits.has(lib.kind));
    const picked = (mine && !!slot) || (!!look && [...(slot ? [slot] : hits)].some((k) => look.picks[k]?.includes(lib.id)));
    let best = "", bestN = 0, sum = 0, bestW = 0;
    for (const [k, u] of lib.useFor.entries()) {
      const t = usesOf(lib)[k]!;
      const n = overlap(q, t);
      sum += n;
      if (n > bestN) [best, bestN] = [u, n];
      if (n > bestW) bestW = Math.max(bestW, matched(qW, t, n));
    }
    const fit = Math.max(bestW, matched(qW, lib.tagline));
    const kindFit = hits.has(lib.kind) ? (hits.size > 1 ? (lib.kind === (slot ?? lead) ? 6 : -1) : 4) : lib.alsoCovers?.some((k) => hits.has(k)) ? 1.5 : 0;
    if (!named && !picked) {
      if (lib.themed && (look || !matched(ownW, lib.tagline.split(":")[0]!) || Math.max(matched(ownW, lib.tagline), ...lib.useFor.map((u) => matched(ownW, u))) < 2)) continue;
      if (!foundation && (unasked || (hits.size ? !kindFit || fit < 1 : fit < 2))) continue;
    }
    const stray = foundation && !named && fit < 2 && !overlap(q, `${lib.id} ${lib.name}`);
    let score = unasked ? 0 : stray ? kindFit : bestN * 3 + (sum - bestN) + kindFit + overlap(q, `${lib.id} ${lib.name} ${lib.tagline}`) * 2 + overlap(q, lib.note) * 0.5;
    if (look) score += lookBonus(lib, look, usable);
    if (opts.base && opts.base !== lib) score += offKit(lib, opts.base) ? -6 : pairs(lib, opts.base) ? 2 : 0;
    const { n: avoid, line } = named ? { n: 0, line: undefined } : avoidance(lib, slot && !foundation ? plainW : ownW);
    const ontop = foundation && !!line && libs.some((l) => isEffectsKit(l) && line.includes(l.id));
    const kept = !!slot && picked && avoid < 3;
    if (line && avoid > bestW && !ontop && !kept) {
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
    const restless = !!look && !picked && !named && !mine && [lib.kind, ...(lib.alsoCovers ?? [])].some((k) => MOVING.includes(k)) && STILL.test(look.motion);
    const caution = line && avoid >= bestW ? line : restless ? `${look!.name} keeps still: ${look!.motion.match(STILL)![0]}` : undefined;
    if (caution) score -= restless ? 8 : 3;
    if (!named && noWords.some((w) => `${lib.id} ${lib.name}`.toLowerCase().includes(w) || words(`${lib.tagline} ${best}`).includes(` ${w} `))) continue;
    if (no.size && overlap(no, `${best} ${lib.tagline}`)) score -= 3;
    if (score <= 0 && !named && !(mine && picked)) continue;
    score += Math.min(1.5, (lib.stats?.starsWeek ?? 0) / 400);
    const home = named || picked || mine || !family || lib.aesthetic.includes(family as AestheticId);
    const why = named ? "named in the brief" : (!unasked && !stray && best) || (picked ? "look's pick" : lib.tagline);
    out.push({ lib, score: (score + MATURITY[lib.maturity]) * (opts.like?.has(lib.id) ? LIKED : 1), why, caution, home, fit, picked, mine });
  }
  const asks = new Map<Kind, string[][]>();
  for (const k of slot ? (unasked ? [] : [slot]) : hits) {
    const a = QUOTE.has(k) ? wordsOf(quote(task, k)) : [];
    if (a.length) asks.set(k, a);
  }
  const says = (s: Scored, k: Kind) => s.why === "named in the brief" || asks.get(k)!.every((w) => namesIn(w, s.lib));
  const answers = (s: Scored) => hits.has(s.lib.kind) && (!asks.has(s.lib.kind) || says(s, s.lib.kind));
  const exact = (s: Scored) => hits.has(s.lib.kind) && (!asks.has(s.lib.kind) || s.why === "named in the brief" || asks.get(s.lib.kind)!.every((w) => namesIn([w[0]!], s.lib)));
  const inLook = out.filter((s) => s.home && hits.has(s.lib.kind));
  const outside = (f: (s: Scored) => boolean) => out.some((s) => !s.home && f(s));
  const homeFits = !foundation && inLook.length > 0 && (inLook.some(exact) || (!outside(exact) && (inLook.some(answers) || !outside(answers))));
  const fits = out.filter((s) => (!homeFits || s.home) && (s.fit > ruled || (s.fit === ruled && !peer) || spared.has(s.lib.id) || s.why === "named in the brief" || (!!slot && s.picked)));
  const off = new Set<Scored>();
  if (!slot)
    for (const k of asks.keys()) {
      const covers = (s: Scored) => s.lib.kind === k || !!s.lib.alsoCovers?.includes(k);
      if (fits.some((s) => covers(s) && says(s, k))) for (const s of fits) if (covers(s) && !says(s, k)) off.add(s);
    }
  if (!slot && /\btoasts?\b/.test(want) && !hits.has("motion") && fits.some(s => s.lib.kind === "feedback"))
    for (const s of fits) if (s.lib.kind === "motion" && !s.mine && !s.picked && s.why !== "named in the brief") off.add(s);
  const date = !slot && dateChoice.test(want);
  return fits
    .filter((s) => !off.has(s) && (!date || supportsDate(s.lib)))
    .sort((a, b) => Number(b.mine) - Number(a.mine) || b.score - a.score)
    .slice(0, opts.limit ?? 3)
    .map(({ lib, score, why, caution }) => ({ lib: date ? datePicker(lib, want) : lib, score, why, caution }));
}

function lookBonus(lib: Library, look: Aesthetic, usable?: Set<string>): number {
  let b = 0;
  const i = lib.aesthetic.indexOf(look.family ?? look.id);
  if (i >= 0) b += 2 - i * 0.4;
  for (const ids of Object.values(look.picks)) {
    const r = (usable ? ids?.filter((id) => usable.has(id)) : ids)?.indexOf(lib.id) ?? -1;
    if (r >= 0) b = Math.max(b, 8 - 2 * r);
  }
  return b;
}

const FILLER = new Set(["bar", "component", "element", "widget"]);
const NO_ALSO: Record<string, string[]> = { shader: ["webgl", "webgpu", "glsl", "three"], webgl: ["shader", "webgpu", "three"] };
const STILL = /no looping animation[^.;]*|nothing moves unless[^.;]*|^(?:almost )?none\b[^.;]*/i;
const MOVING: Kind[] = ["motion", "text-effects", "background"];
const KIND_OF = new Set(["masonry", "gantt", "org", "infinite", "virtual", "virtualized", "kanban", "tree", "flame", "sankey", "radar", "nested"].map(stem));

const partWords = new Map<string, string[]>();
const wordsOfPart = (part: string) => partWords.get(part) ?? partWords.set(part, words(part.replace(/([a-z])([A-Z])/g, "$1 $2")).trim().split(" ")).get(part)!;

export function kitParts(libs: Library[], need: string, opts: { framework?: Framework; look?: Aesthetic } = {}) {
  const { want: lower, not } = negations(need);
  const no = words(not).split(" ").filter((w) => w.length > 3 && !STOP.has(w));
  const all = lower.split(/[^a-z0-9]+/).filter((w) => w && !STOP.has(w)).map(stem);
  const said = all.filter((w) => !FILLER.has(w));
  if (!said.length) return [];
  const q = new Set([...terms(lower), ...all]);
  const framework = opts.framework ?? "react";
  const min = Math.min(2, said.length);
  const tokens = lower.split(/[^a-z0-9]+/).filter((w) => w && !FILLER.has(stem(w)));
  const modified = tokens.slice(0, -1).some((w) => KIND_OF.has(stem(w)));
  const last = kindsIn(lower).size || modified ? undefined : said.at(-1);
  return libs
    .filter((l) => (l.kind === "component-kit" || l.kind === "primitives") && l.frameworks.includes(framework) && (!l.themed || (!!opts.look && lookBonus(l, opts.look) >= 4)))
    .flatMap((lib) => {
      const part = lib.parts?.free.filter((p) => {
        const w = wordsOfPart(p);
        return (w.length >= min || (last !== undefined && w.length === 1 && q.has(w[0]!))) && w.every((t) => q.has(t)) && !w.some((t) => no.includes(t));
      }).sort((x, y) => y.split(/\s+/).length - x.split(/\s+/).length)[0];
      return part ? [{ lib, part, rank: (opts.look ? lookBonus(lib, opts.look) : 0) + MATURITY[lib.maturity] }] : [];
    })
    .sort((a, b) => b.rank - a.rank)
    .slice(0, 3);
}


const WEAK = new Set(["smooth", "fluid", "soft", "clean", "simple", "raw", "fun", "calm", "warm", "quiet", "premium", "elegant", "natural", "friendly", "sheet", "bottom sheet", "gesture", "table", "blur", "physical"].map(phrase));
const QUALIFIERS = ["look", "style", "styled", "aesthetic", "vibe", "theme", "feel", "inspired"];
type Phrases = { sigs: string[]; bare: string[]; all: string[] };
const phrases = new WeakMap<Aesthetic, Phrases>();
function phrasesOf(a: Aesthetic): Phrases {
  let p = phrases.get(a);
  if (p) return p;
  const sigs = a.signals.map(phrase);
  const names = a.family ? [a.id, ...a.name.replace(/\(.*?\)/g, "").split("/")].map(phrase) : [phrase(a.id), phrase(a.name)];
  const bare = a.family ? names.filter((n) => n.trim().includes(" ")) : names;
  phrases.set(a, (p = { sigs, bare, all: [...new Set([...names, ...sigs])] }));
  return p;
}

const FRUIT = / apple (pie|cider|orchard|crumble|juice|picking|farm|tree|tart) /g;

export function detectLooks(looks: Aesthetic[], brief: string): Aesthetic[] {
  const text = phrase(brief).replace(FRUIT, " $1 ");
  const found = looks.filter(a => phrasesOf(a).all.some(term => text.includes(term))).map((a) => {
    const p = phrasesOf(a);
    const named = p.bare.filter((n) => text.includes(n));
    for (const n of p.all) if (text.includes(n)) {
      for (const w of QUALIFIERS) if (text.includes(`${n}${w} `)) named.push(`${n}${w} `);
      if (text.includes(` look${n}`)) named.push(` look${n}`);
      if (text.includes(` like${n}`)) named.push(` like${n}`);
    }
    return { a, named, sigs: p.sigs.filter((s) => text.includes(s)) };
  });
  const mine = new Map(found.map((f) => [f.a, new Set([...f.named, ...f.sigs])]));
  const firstAt = (a: Aesthetic) => Math.min(...[...mine.get(a)!].map((t) => text.indexOf(t)).filter((i) => i >= 0), Infinity);
  const all = found.flatMap((f) => [...mine.get(f.a)!].map((t) => [t, f.a] as const));
  const shadowed = (s: string, a: Aesthetic) => all.some(([t, b]) => b !== a && t.length > s.length && t.includes(s) && !mine.get(a)!.has(t));
  const own = new Map(
    found.map(({ a, named, sigs }) => {
      const strong = named.some((n) => !shadowed(n, a)) ? 2 : 0;
      let s = strong, weak = 0;
      const byId = (w: string) => w === phrase(a.id) && !strong && a.family !== "corporate" ? 2 : 0;
      for (const w of sigs) if (!shadowed(w, a)) WEAK.has(w) ? (weak += 0.5) : (s += w.trim().split(" ").length + byId(w));
      return [a.id, s > 0 ? s + weak : 0] as const;
    }),
  );
  const total = (a: Aesthetic) => own.get(a.id)! + (a.family && own.get(a.id)! > 0 ? own.get(a.family) ?? 0 : 0);
  return found
    .map(({ a }) => ({ a, s: total(a) }))
    .filter((x) => own.get(x.a.id)! > 0)
    .sort((x, y) => y.s - x.s || Number(!!y.a.family) - Number(!!x.a.family) || firstAt(x.a) - firstAt(y.a))
    .map((x) => x.a);
}

function detectSite(brief: string): SiteType | undefined {
  const text = phrase(brief);
  const said = (s: SiteType) => s.signals.map(phrase).filter((sig) => text.includes(sig)).reduce((n, sig) => n + sig.trim().split(" ").length, 0);
  return siteTypes.map((s) => ({ s, n: said(s) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n)[0]?.s;
}

export type PlanItem = {
  kind: Kind;
  pick?: Scored;
  alternatives: Scored[];
  part?: string;
  asked?: string;
  components?: string[];
};
export type Plan = {
  look: Aesthetic;
  lookGuessed: boolean;
  lookSaved?: boolean;
  /** What the brief's subject, feeling and colours say, for a look or a palette nobody named. */
  mood?: Mood;
  /** The words an unnamed look was read from. */
  lookFrom?: string;
  also: Aesthetic[];
  site?: SiteType;
  decisions: string[];
  shadcn?: ReturnType<typeof shadcnSetup>;
  items: PlanItem[];
  framework: Framework;
  frameworkGuessed: boolean;
  frameworkSaved?: boolean;
  skipped: Kind[];
  uncurated?: string;
  darkOnLight?: boolean;
  mobile?: boolean;
};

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
  ["solid", /\bsolid(?:-?js\b| js\b| ?start\b)/],
  ["angular", /angular/],
  ["vanilla", /vanilla|no framework|plain html/],
  ["react", /react|next\.?js|remix|tanstack|vite/],
];

const rankIn = (ids: string[], id: string) => (ids.includes(id) ? ids.indexOf(id) : ids.length);

export const detectFramework = (brief: string) => FRAMEWORK_WORDS.find(([, re]) => re.test(brief.toLowerCase()))?.[0];
export const jobFramework = (need: string): Framework => detectFramework(negations(need).want) ?? "react";

export function stillWanted(libs: Library[], looks: Aesthetic[], text: string, prefer?: { look?: string; framework?: Framework }) {
  const { want, not } = negations(text);
  const no = new Set(prefer?.look && not ? detectLooks(looks, not).map((a) => a.id) : []);
  const look = looks.find((a) => a.id === prefer?.look && !no.has(a.id) && !no.has(a.family ?? ""));
  if (!prefer?.framework) return { look, framework: undefined };
  const said = words(want);
  const alias = ELSEWHERE.find(([, re]) => re.test(want))?.[0];
  const kits = libs.filter((l) => namesKit(l, said, alias, false));
  const fw = prefer?.framework;
  const refused = FRAMEWORK_WORDS.some(([f, re]) => f === fw && re.test(not.toLowerCase()));
  const framework = fw && !refused && (!kits.length || kits.some((k) => k.frameworks.includes(fw))) ? fw : undefined;
  return { look, framework };
}

const namesKit = (l: Library, said: string, alias?: string, ports = true) =>
  (l.kind === "component-kit" || l.kind === "primitives") && (said.includes(idsOf(l).id) || said.includes(idsOf(l).name) || l.id === alias || (ports && l.id.startsWith("shadcn-") && said.includes(" shadcn ")));

const ELSEWHERE: [string, RegExp][] = [
  ["chakra-ui", /\bchakra\b/], ["ant-design", /\bant ?design\b|\bantd\b/], ["bootstrap", /\bbootstrap\b(?! (?:a|an|the|my|our|this|new)\b)/],
  ["bulma", /\bbulma\b/], ["primereact", /\bprime ?react\b/], ["blueprintjs", /\bblueprint ?js\b/],
  ["element-plus", /\belement[ -]?plus\b/], ["quasar", /\bquasar\b/], ["naive-ui", /\bnaive[ -]?ui\b/],
  ["semantic-ui", /\bsemantic[ -]?ui\b/], ["flowbite", /\bflowbite\b/], ["tamagui", /\btamagui\b/],
  ["gluestack-ui", /\bgluestack\b/], ["ionic", /\bionic\b/], ["carbon", /\bcarbon design\b/], ["polaris", /\bpolaris\b/],
];

const GENERIC = new Set(["css", "ui", "js", "react", "kit", "components"]);
const RAW: AestheticId[] = ["brutalist", "editorial", "luxury", "retro"];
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
const PART_KIND: Record<string, Kind> = {
  carousel: "interaction", drawer: "interaction", sheet: "interaction", "action sheet": "interaction", chart: "charts",
  command: "command", spotlight: "command", sonner: "feedback", toast: "feedback", notification: "feedback",
  skeleton: "feedback", spinner: "feedback", "data table": "tables", message: "agent-ui", bubble: "agent-ui",
  "message scroller": "agent-ui", messages: "agent-ui", messagebar: "agent-ui", attachment: "agent-ui", "code block": "code",
};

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

/** Whether a look sits on a dark ground, by its text: the ground itself may be a gradient. */
export const isDark = ({ swatch }: Aesthetic) => (luminance(swatch.text) ?? 0) > 0.4;
const ruledOutLook = (looks: Aesthetic[], brief: string, look: Aesthetic) => detectLooks(looks, negations(brief).not).some((a) => a.id === look.id || a.id === look.family);
/** A look someone chose keeps its own colours unless the brief names others ("neo-brutalism in forest green"). */
const colourMood = (look: Aesthetic, want: string): Mood | undefined => {
  const { palette, tinted, tint } = readMood(lookless(want, look), "", isDark(look) ? "dark" : "light");
  return tinted ? { from: [tinted], palette, tinted, tint } : undefined;
};

export function planLook(libs: Library[], looks: Aesthetic[], brief: string, opts: { look?: string; feel?: string; prefer?: { look?: string; framework?: Framework } }) {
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
  const settled = found[0] ?? saved;
  if (settled) return { look: settled, found, saved, prefer, direction, mood: colourMood(settled, want) };
  const feel = negations(opts.feel ?? "").want;
  const mood = readMood(want, feel);
  const felt = detectLooks(looks, feel)[0];
  if (felt) return { look: felt, lookFrom: feel, found, saved, prefer, direction, mood };
  const leaned = looks.find((a) => a.id === mood.look && !ruledOutLook(looks, brief, a));
  return { look: leaned ?? fallback, lookFrom: leaned && mood.from.join(", "), found, saved, prefer, direction, mood };
}

export function plan(libs: Library[], looks: Aesthetic[], brief: string, opts: { framework?: Framework; look?: string; feel?: string; like?: ReadonlySet<string>; use?: ReadonlySet<string>; prefer?: { look?: string; framework?: Framework } } = {}): Plan {
  const { want, not } = negations(brief);
  const mobileWords = /\b(mobile|phones?|iphone|android|ios app|pwa|expo|react native)\b/.test(want);
  const { look, found, saved, prefer, direction, mood, lookFrom } = planLook(libs, looks, brief, opts);
  const family = look.family ?? look.id;
  const detected = opts.framework ?? detectFramework(want) ?? (htmlOnly(want) ? "vanilla" : undefined);
  const savedFw = detected ? undefined : prefer.framework;
  const named = detected ?? savedFw;
  const site = detectSite(want);
  const famWords = looks.find((a) => a.id === look.family)?.signals ?? [];
  const tuned = { ...look, signals: [...look.signals, ...famWords], picks: site ? { ...look.picks, ...site.picks } : look.picks };
  const framework = named ?? "react";
  const mobile = mobileWords || framework === "react-native";

  const saysKind = (k: Kind) => new RegExp(`\\b(${k === "motion" ? "motion|animat" : k.replace(/s$/, "")})`).test(not);
  const ruledOut = new Set([...kindsIn(not)].filter((k) => saysKind(k) || !kindsIn(want).has(k)));
  const restricted = noInstall(brief);
  const context = {
    look,
    lookGuessed: !found.length && !saved,
    ...(saved && { lookSaved: true }),
    mood,
    lookFrom,
    also: found.slice(1, 3),
    site,
    decisions: [...decisions(brief, framework, { want, not }, restricted), ...direction.notes],
    framework,
    frameworkGuessed: !named,
    ...(savedFw && { frameworkSaved: true }),
    skipped: [...ruledOut],
    darkOnLight: !mood?.palette && /\bdark\b/.test(want) && (luminance(look.swatch.bg) ?? 0) > 0.5,
    mobile,
  };
  if (restricted) return { ...context, items: [] };

  const said = words(want);
  const alias = ELSEWHERE.find(([, re]) => re.test(want))?.[0];
  const kit = libs.find((l) => l.frameworks.includes(framework) && namesKit(l, said, alias));
  const fam = looks.find((a) => a.id === look.family);
  const ownKind = fam && (["component-kit", "primitives"] as const).find((k) => look.picks[k]?.length && look.picks[k]!.join() !== fam.picks[k]?.join());
  const uncurated = kit ? undefined : alias;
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
  const yours = uncurated || (own && found.length) ? undefined : [...(opts.use ?? [])].map((id) => libs.find((l) => l.id === id)).find((l) => l && isFoundation(l.kind) && l.frameworks.includes(framework) && !isEffectsKit(l) && !l.addOn);
  const chosen = kit ?? yours ?? own;
  const baseKind: Kind = kit?.kind ?? yours?.kind ?? (own && ownKind) ?? (RAW.includes(family) && !uncurated ? "primitives" : "component-kit");
  const kits = kit || uncurated ? [] : pick(libs, brief, { framework, look, kind: baseKind, limit: 8, like: opts.like, use: opts.use });
  const proven = (s: Scored) => s.lib.maturity !== "experimental" || !!look.picks[baseKind]?.includes(s.lib.id);
  const fitKits = kits.filter((s) => s.lib !== chosen && !paywalled(s.lib) && !s.lib.addOn && !(chosen && s.caution));
  const ranked = [...fitKits].sort((a, b) => Number(proven(b)) - Number(proven(a)));
  const others = (s?: Scored) => fitKits.filter((x) => x !== s).slice(0, 2);
  const addOn: PlanItem[] = kits[0]?.lib.addOn ? [{ kind: baseKind, pick: kits[0], alternatives: [] }] : [];
  const chosenItem: PlanItem = chosen
    ? { kind: baseKind, pick: { lib: chosen, score: 0, why: kit ? "named in the brief" : yours ? "the user's pick" : "look's own kit" }, alternatives: others() }
    : { kind: baseKind, pick: ranked[0], alternatives: others(ranked[0]) };

  const asked = kindsIn(want);
  const extras = new Set<Kind>(look.needs);
  if (look.picks.motion?.length) extras.add("motion");
  for (const k of avoided(look)) extras.delete(k);
  if (asked.has("3d")) extras.delete("background");
  for (const k of site?.needs ?? []) extras.add(k);
  for (const k of site?.drops ?? []) extras.delete(k);
  const needs = new Set([...asked, ...extras, "icons" as const]);
  const slotSaid = words(lookless(want, look));
  const jobs = (kind: Kind, items: PlanItem[], base: Library | undefined): PlanItem[] => {
    const [first] = items;
    if (!first?.pick || !asked.has(kind)) return items;
    const phrases = [...new Set(want.match(QUOTE.get(kind)!) ?? [])];
    const covers = (l: Library, m: string) => wordsOf(m).every((w) => namesIn(w, l));
    const out: PlanItem[] = [{ ...first }];
    const owner = new Map<string, PlanItem>();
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
  const slot = (kind: Kind, layer: Library | undefined, base: Library | undefined): PlanItem[] => {
    const r = pick(libs, brief, { framework, look: tuned, kind, limit: 8, base, like: opts.like, use: opts.use }).filter((s) => !(uncurated && viaShadcn(s.lib)));
    const mine = libs.find((l) => l.kind === kind && l.frameworks.includes(framework) && namesLib(slotSaid, l));
    if (mine) return [{ kind, pick: r.find((s) => s.lib === mine) ?? { lib: mine, score: 20, why: "named in the brief" }, alternatives: r.filter((s) => s.lib !== mine).slice(0, 2) }];
    const asks = [...terms(quote(want, kind))];
    const lead = (s: Scored) => 2 * Number(s.lib.kind === kind && !(base && offKit(s.lib, base))) + Number(names(asks, `${s.lib.tagline} ${s.why}`));
    r.sort((x, y) => lead(y) - lead(x));
    const first = site?.picks[kind];
    if (first) r.sort((x, y) => rankIn(first, x.lib.id) - rankIn(first, y.lib.id));
    const says = (s: Scored) => names(asks, `${s.lib.tagline} ${s.why}`);
    const theirs = r.find((s) => opts.use?.has(s.lib.id) && s.lib.kind === kind && !(base && otherKit(s.lib, base)) && (says(s) || !says(r[0]!)));
    if (theirs) r.unshift(...r.splice(r.indexOf(theirs), 1));
    if (!theirs && base?.alsoCovers?.includes(kind) && (!asks.length || namesIn(asks, base, true)) && !r.some((s) => s.lib.kind === kind && pairs(s.lib, base))) {
      const ships = r.find((s) => s.lib === base) ?? { lib: base, score: 0, why: base.tagline };
      return [{ kind, pick: ships, alternatives: r.filter((s) => s !== ships && lead(s) >= 2).slice(0, 2) }];
    }
    const mate = !theirs && base && r[0] && offKit(r[0].lib, base) ? libs.find((l) => l.kind === kind && l.frameworks.includes(framework) && base.pairsWith?.includes(l.id)) : undefined;
    if (mate) return [{ kind, pick: { lib: mate, score: r[0]!.score + 8, why: `pairs with ${base!.name}` }, alternatives: r.slice(0, 2) }];
    if (r[0]) return [{ kind, pick: r[0], alternatives: r.slice(1, 3) }];
    if (!asked.has(kind)) return [];
    const gap = !libs.some((l) => l.kind === kind && l.frameworks.includes(framework));
    const part = gap && layer && kitParts([layer], quote(want, kind), { framework })[0]?.part;
    return [part ? { kind, pick: { lib: layer, score: 0, why: part }, alternatives: [], part } : { kind, alternatives: [] }];
  };
  const total = (b: Scored | undefined, items: PlanItem[]) => (b?.score ?? 0) + items.reduce((n, i, j) => n + (items.findIndex((x) => x.kind === i.kind) === j ? i.pick?.score ?? 0 : 0), 0);
  let baseItem = chosenItem;
  let items = slots(chosenItem.pick?.lib);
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
