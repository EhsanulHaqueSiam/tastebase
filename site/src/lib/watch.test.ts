/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { fromPageScript } from "./watch.ts";

// Chrome's stack for one error thrown by a click handler, as `el.click()` from a script and as a person's click.
const thrown = (stack: string) => Object.assign(new TypeError("document.querySelector(...)?.setAttribute is not a function"), { stack });
const handler = `TypeError: document.querySelector(...)?.setAttribute is not a function
    at setTheme (https://tastebase.design/_astro/theme.js:1:212)
    at onClick (https://tastebase.design/_astro/ThemeToggle.js:1:530)
    at dispatchDiscreteEvent (https://tastebase.design/_astro/client.js:1:9001)`;

test("an error from a click a script made in the page is not the site's to report", () => {
  assert.equal(fromPageScript(thrown(`${handler}\n    at <anonymous>:1:155`)), true);
  assert.equal(fromPageScript(thrown(`${handler}\n    at run (<anonymous>:3:9)`)), true);
});

test("an error from a person's click is reported", () => {
  assert.equal(fromPageScript(thrown(handler)), false);
  assert.equal(fromPageScript("a thrown string"), false);
});
