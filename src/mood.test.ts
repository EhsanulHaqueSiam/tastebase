import assert from "node:assert/strict";
import { test } from "node:test";
import { plan } from "./engine.ts";
import { formatPlan } from "./format.ts";
import { leans, readMood } from "./mood.ts";
import { contrast, makePalette } from "./palette.ts";
import { aesthetics, libraries } from "./registry/index.ts";

const ask = (brief: string, opts: Parameters<typeof plan>[3] = {}) => plan(libraries, aesthetics, brief, opts);

test("every generated palette is readable, light and dark, at any hue", () => {
  for (let hue = 0; hue < 360; hue += 5) for (const chroma of [0.02, 0.1, 0.22]) for (const dark of [false, true]) {
    const p = makePalette({ hue, chroma }, dark);
    for (const v of Object.values(p)) assert.match(v, /^#[0-9a-f]{6}$/);
    const pairs = [["text", "bg"], ["text", "surface"], ["muted", "bg"], ["muted", "surface"], ["accent", "bg"], ["accent", "surface"], ["onAccent", "accent"]] as const;
    for (const [a, b] of pairs) assert.ok(contrast(p[a], p[b]) >= 4.5, `${a} on ${b} at hue ${hue}, chroma ${chroma}, ${dark ? "dark" : "light"}: ${contrast(p[a], p[b]).toFixed(2)}`);
  }
});

test("every mood leads to a look we have", () => {
  const ids = new Set(aesthetics.map((a) => a.id));
  assert.deepEqual(leans.filter((l) => !ids.has(l.look)).map((l) => l.look), []);
  const words = leans.flatMap((l) => l.words);
  assert.deepEqual(words.filter((w, i) => words.indexOf(w) !== i), [], "a word leans two ways");
});

for (const [brief, feel, look, from] of [
  ["a calm journaling app for grieving parents", undefined, "organic", "grieving"],
  ["website for a medieval falconry club", undefined, "dark-academia", "medieval, falconry"],
  ["booking app for a barber", "confident", "swiss", "confident"],
  ["booking app for a barber", "playful", "playful", "playful"],
  ["an app for parents who have lost a child", undefined, "organic", "lost a child"],
  ["wedding planner", "cheerful", "playful", "cheerful"],
  ["asdkjh qwe zxc", undefined, "minimal", undefined],
  ["home page of an app for parents who have lost a child. Journal writing, recent entries", "gentle, hopeful", "organic", "gentle"],
  ["share a library from memory, record it and archive the space", undefined, "minimal", undefined],
  ["yoga booking app, no organic look", undefined, "minimal", undefined],
  ["neo-brutalism wedding site", "gentle", "neo-brutalism", undefined],
] as const)
  test(`mood: ${brief}${feel ? ` (feel: ${feel})` : ""}`, () => {
    const p = ask(brief, { feel });
    assert.deepEqual([p.look.id, p.lookFrom], [look, from]);
  });

test("a look someone chose keeps its colours unless the brief names others", () => {
  assert.equal(ask("neo-brutalism wedding shop").mood, undefined);
  assert.equal(ask("wedding shop", { prefer: { look: "glassmorphism" } }).mood, undefined);
  assert.deepEqual(ask("neo-brutalism shop in forest green").mood?.from, ["forest green"]);
  assert.equal(ask("terminal style app, green on black").mood, undefined);
  const ground = (brief: string) => contrast(ask(brief).mood!.palette!.bg, "#000000");
  assert.ok(ground("cyberpunk shop in teal") < 1.5 && ground("neo-brutalism shop in teal") > 15, "a made palette keeps the look's dark or light ground");
  assert.deepEqual(readMood("wedding site in sky blue").palette, makePalette({ hue: 235, chroma: 0.13 }, false));
});

test("the plan says where its palette came from, or how to make one", () => {
  assert.match(formatPlan(ask("bereavement support group")), /read from "bereavement"[\s\S]*\npalette \(made from "bereavement"[^\n]*accent #[0-9a-f]{6}, onAccent #/);
  assert.match(formatPlan(ask("qwe zxc")), /so defaulted[\s\S]*\npalette: the brief gives no mood/);
  assert.doesNotMatch(formatPlan(ask("glassmorphism app")), /\npalette/);
});

test("a look settles in order: the argument, the brief, the saved look, the agent's feel, then the brief's subject", () => {
  const brief = "wedding planner", feel = "playful", prefer = { look: "glassmorphism" };
  const look = (b: string, opts: Parameters<typeof plan>[3]) => ask(b, opts).look.id;
  assert.equal(look(`neo-brutalism ${brief}`, { look: "swiss", feel, prefer }), "swiss");
  assert.equal(look(`neo-brutalism ${brief}`, { feel, prefer }), "neo-brutalism");
  assert.equal(look(brief, { feel, prefer }), "glassmorphism");
  assert.equal(look(brief, { feel }), "playful");
  assert.equal(look(brief, {}), "quiet-luxury");
});
