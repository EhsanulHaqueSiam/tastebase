import { detectLooks, isDark, negations, type Plan } from "./engine.ts";
import { contrast, makePalette, type Palette } from "./palette.ts";
import type { Aesthetic, Swatch } from "./registry/schema.ts";
import { phrase } from "./words.ts";

/** One look to choose between, with what a preview needs to draw it. Colours are CSS values: a look's ground may be a gradient. */
export type Direction = { id: string; name: string; say: string; colours: Palette; font: Swatch["font"]; radius: number; card?: string };

// Where to go from a look, and how each differs from it. A style without its own row uses its family's.
const beside: Record<string, [id: string, say: string][]> = {
  minimal: [["organic", "softer and warmer"], ["swiss", "bolder type"], ["dark-minimal", "darker"]],
  apple: [["minimal", "flatter and quieter"], ["glass", "more depth"]],
  glass: [["apple", "calmer surfaces"], ["aurora", "darker, with glow"]],
  playful: [["soft-pastel", "gentler"], ["neo-brutalism", "louder"]],
  brutalist: [["swiss", "more order"], ["neo-brutalism", "more colour"]],
  editorial: [["swiss", "sharper"], ["editorial-serif", "warmer"]],
  retro: [["neo-brutalism", "newer, still loud"], ["groovy-70s", "warmer"]],
  neon: [["dark-minimal", "quieter"], ["synthwave", "more nostalgic"]],
  corporate: [["minimal", "sparser"], ["saas-marketing", "friendlier"]],
  technical: [["dark-minimal", "smoother"], ["swiss", "lighter, bolder type"]],
  luxury: [["quiet-luxury", "lighter"], ["editorial-serif", "warmer"]],
  organic: [["scandinavian", "airier and cooler"], ["editorial-serif", "more like a letter"]],
  "soft-pastel": [["playful", "brighter"], ["organic", "more natural"]],
  earthy: [["scandinavian", "lighter and cooler"], ["editorial-serif", "more to read"]],
  scandinavian: [["earthy", "warmer"], ["swiss", "sharper"]],
  "quiet-luxury": [["editorial-serif", "warmer"], ["art-deco", "more ornate"]],
  "editorial-serif": [["magazine", "more contrast"], ["earthy", "more rustic"]],
  "dark-academia": [["earthy", "lighter"], ["swiss", "more modern"]],
  "dark-minimal": [["aurora", "more colour"], ["minimal", "plainer"]],
  swiss: [["editorial-serif", "warmer"], ["monochrome", "no colour"]],
  "oversized-type": [["kinetic-typography", "darker, in motion"], ["playful", "friendlier"]],
  "kinetic-typography": [["oversized-type", "lighter"], ["acid", "stranger"]],
};

const colours = ({ bg, surface, text, accent }: Swatch): Palette => ({
  bg,
  surface,
  text,
  accent,
  line: `color-mix(in srgb, ${text} 16%, transparent)`,
  muted: `color-mix(in srgb, ${text} 72%, ${surface})`,
  onAccent: contrast("#111111", accent) > contrast("#ffffff", accent) ? "#111111" : "#ffffff",
});

/** The plan's look, then two that go another way from it. A colour the brief names holds in all three. */
export function directions(looks: Aesthetic[], brief: string, p: Plan): Direction[] {
  const byId = new Map(looks.map((a) => [a.id, a]));
  const no = new Set(detectLooks(looks, negations(brief).not).map((a) => a.id));
  const draw = (a: Aesthetic, say: string, made?: Palette): Direction => ({
    id: a.id,
    name: a.name.split(" / ")[0]!,
    say,
    colours: made ?? colours(a.swatch),
    font: a.swatch.font,
    radius: a.swatch.radius,
    ...(a.swatch.card && !made && { card: a.swatch.card }),
  });
  const next: [string, string][] = [
    ...p.also.map((a): [string, string] => [a.id, "also in your words"]),
    ...(beside[p.look.id] ?? []),
    ...(p.look.family ? [...(beside[p.look.family] ?? []), [p.look.family, "a simpler version"] as [string, string]] : []),
  ];
  const others = [...new Map(next.reverse()).entries()].reverse().filter(([id]) => id !== p.look.id && !no.has(id) && !no.has(byId.get(id)?.family ?? ""));
  const first = p.lookFrom ? `read from “${p.lookFrom}”` : p.lookGuessed ? "a plain start" : "what you asked for";
  return [
    draw(p.look, first, p.mood?.palette),
    ...others.flatMap(([id, say]) => { const a = byId.get(id); return a ? [draw(a, say, p.mood?.tinted && p.mood.tint ? makePalette(p.mood.tint, isDark(a)) : undefined)] : []; }).slice(0, 2),
  ];
}

const PRODUCT = /\b(?:web ?)?(?:apps?|sites?|websites?|webpages?|pages?|homepage|dashboards?|portfolios?|stores?|shops?|blogs?|trackers?|planners?|games?|platforms?|portals?|marketplaces?|newsletters?|magazines?|onboarding|checkout|saas|startup|journals?|organi[sz]ers?|generator|clubs?|studios?|restaurants?|invitations?)\b/;
// "toast for my app" asks for a toast; "app with toasts" asks for an app.
const PART = /\b(?:toasts?|buttons?|icons?|carousels?|sliders?|drawers?|sheets?|modals?|dialogs?|menus?|tooltips?|charts?|graphs?|tables?|backgrounds?|shaders?|gradients?|animations?|transitions?|effects?|inputs?|pickers?|editors?|loaders?|skeletons?|spinners?|cursors?|accordions?|tabs|kits?|librar(?:y|ies)|components?|widgets?|navbars?|sidebars?|headers?|footers?|scroll\w*|glass|avatars?|cards?|forms?|badges?)\b/;

/** Words from a box or a link, made safe to hand on: one line, no control or invisible characters, 200 at most. */
export const cleanBrief = (text: string) => text.replace(/[\p{Default_Ignorable_Code_Point}\p{Cf}]+/gu, "").replace(/[\p{C}\p{Z}\s]+/gu, " ").trim().slice(0, 200).trim();

/** Whether words describe a screen or product to build, rather than one part to find. */
export function isBrief(text: string) {
  const said = phrase(text);
  const product = PRODUCT.exec(text.toLowerCase());
  if (!product || said.trim().split(" ").length < 2) return false;
  const part = PART.exec(text.toLowerCase());
  if (!part) return true;
  const after = text.toLowerCase().slice(product.index + product[0].length);
  // "app sidebar" and "page transition" name a part of one; "app with a sidebar" names the app.
  return product.index < part.index && !new RegExp(`^\\s+${part[0]}\\b`).test(after);
}
