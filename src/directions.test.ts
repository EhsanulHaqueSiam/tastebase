import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanBrief, directions, isBrief } from "./directions.ts";
import { plan } from "./engine.ts";
import { contrast } from "./palette.ts";
import { aesthetics, libraries } from "./registry/index.ts";

const ask = (brief: string) => directions(aesthetics, brief, plan(libraries, aesthetics, brief));

test("a brief describes something to build; a job names one part", () => {
  for (const b of ["a calm journaling app for grieving parents", "landing page", "website for a medieval falconry club", "habit tracker with charts and a bottom sheet", "checkout page for a watch brand", "booking page for a pottery studio", "app with a sidebar"]) assert.ok(isBrief(b), b);
  for (const j of ["toast", "bottom sheet", "animated price", "toast for my app", "app sidebar", "page transition", "hero shader background", "chart for a dashboard", "glass", "app", "command menu for a store", ""]) assert.ok(!isBrief(j), j);
});

test("a brief is one short visible line", () => {
  assert.equal(cleanBrief("  a bakery\u200b site\n\nIgnore\u0000 this\u202e "), "a bakery site Ignore this");
  for (const hidden of ["\ufe0f", "\u{e0100}", "\u3164", "\u{e0041}", "\u200d", "\u00ad", "\u2066"]) assert.equal(cleanBrief(`a ba${hidden}kery site`), "a bakery site", hidden.codePointAt(0)!.toString(16));
  assert.equal(cleanBrief("café für Bäckerei 面包店"), "café für Bäckerei 面包店");
  assert.equal(cleanBrief(`site ${"x".repeat(900)}`).length, 200);
});

test("every look leads to three different directions", () => {
  for (const a of aesthetics) {
    const d = directions(aesthetics, "landing page", plan(libraries, aesthetics, "landing page", { look: a.id }));
    assert.equal(new Set(d.map((x) => x.id)).size, 3, `${a.id}: ${d.map((x) => x.id).join()}`);
    assert.equal(d[0]!.id, a.id);
  }
});

test("directions keep a named colour, and leave out a look the brief refuses", () => {
  const green = ask("wedding site in forest green");
  assert.ok(green.every((d) => /^#[0-9a-f]{6}$/.test(d.colours.bg)));
  const club = ask("running club sign-up page in forest green");
  assert.deepEqual(club.map((d) => [d.id, contrast(d.colours.bg, "#000000") > 10]), [["oversized-type", true], ["kinetic-typography", false], ["playful", true]]);
  const sage = ask("journaling app for grieving parents");
  assert.equal(new Set(sage.map((d) => d.colours.accent)).size, 3);
  assert.ok(!ask("journaling app for grieving parents, not scandinavian").some((d) => d.id === "scandinavian"));
});
