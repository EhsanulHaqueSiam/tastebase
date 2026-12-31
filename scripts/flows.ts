import { withChrome, type Tab } from "../src/cdp.ts";
import { requireNames, target } from "./target.ts";

const [at, ...only] = process.argv.slice(2);
if (!at) throw new Error("usage: pnpm flows <url, or local> [flow ...]");
const { base, cookie, key: agentKey } = target([at]);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Size = { w: number; h: number; phone?: boolean };
const PHONE: Size = { w: 390, h: 844, phone: true };
const DESKTOP: Size = { w: 1440, h: 900 };
const WIDE: Size = { w: 2560, h: 1440 };

async function page(tab: Tab, size: Size, path: string) {
  const errors: string[] = [];
  tab.on("Runtime.exceptionThrown", (p) => errors.push(String(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text).slice(0, 300)));
  tab.on("Runtime.consoleAPICalled", (p) => p.type === "error" && errors.push(p.args?.map((a: { value?: unknown; description?: string }) => a.value ?? a.description).join(" ").slice(0, 300)));
  await tab.send("Runtime.enable");
  await tab.send("Page.enable");
  await tab.send("Emulation.setDeviceMetricsOverride", { width: size.w, height: size.h, deviceScaleFactor: 1, mobile: !!size.phone });
  if (size.phone) await tab.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  const js = async <T = unknown>(expression: string): Promise<T> => {
    const r = await tab.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`${expression.slice(0, 80)}: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value as T;
  };
  const until = async (expression: string, what: string, ms = 8000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (await js(expression).catch(() => false)) return;
    throw new Error(`timed out waiting for ${what}`);
  };
  const center = async (selector: string) => {
    await js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}), r = e?.getBoundingClientRect(); if (r && (r.top < 56 || r.bottom > innerHeight)) e.scrollIntoView({ block: "center" }); })()`);
    const at = () => js<{ x: number; y: number } | null>(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const x = r.x + r.width / 2, y = r.y + r.height / 2;
      return el.contains(document.elementFromPoint(x, y)) ? { x, y } : null;
    })()`);
    for (let i = 0, last = await at(); i < 30; i++) {
      await sleep(80);
      const box = await at();
      if (box && last && box.x === last.x && box.y === last.y) return box;
      last = box;
    }
    throw new Error(`no settled element ${selector}`);
  };
  const mouse = (type: string, x: number, y: number, extra: object = {}) => tab.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1, ...extra });
  const clickAt = async ({ x, y }: { x: number; y: number }) => (await mouse("mouseMoved", x, y), await mouse("mousePressed", x, y), await mouse("mouseReleased", x, y));
  const click = async (selector: string) => clickAt(await center(selector));
  const key = async (key: string, code = key, modifiers = 0) => {
    const vk = { Tab: 9, Enter: 13, Escape: 27, ArrowLeft: 37, ArrowRight: 39, k: 75 }[key] ?? 0;
    // Enter needs its text to activate the focused link or button.
    await tab.send("Input.dispatchKeyEvent", { type: key === "Enter" ? "keyDown" : "rawKeyDown", key, code, modifiers, windowsVirtualKeyCode: vk, ...(key === "Enter" && { text: "\r" }) });
    await tab.send("Input.dispatchKeyEvent", { type: "keyUp", key, code, modifiers, windowsVirtualKeyCode: vk });
  };
  const type = (text: string) => tab.send("Input.insertText", { text });
  const signIn = async (session: string) => {
    for (const pair of session.split("; ")) {
      const at = pair.indexOf("=");
      await tab.send("Network.setCookie", { name: pair.slice(0, at), value: pair.slice(at + 1), url: base, path: "/" });
    }
    await js(`localStorage.setItem("tastebase:account", "1")`);
  };
  const go = async (p: string) => (await tab.send("Page.navigate", { url: base + p }), await until(`document.readyState === "complete"`, "load"), await sleep(1200));
  await go(path);
  /** Lets the session cookie run out, as it does a minute after Clerk's script leaves the page. */
  const expire = async () => {
    const { cookies } = await tab.send("Network.getCookies", { urls: [base] });
    for (const c of cookies as { name: string }[]) if (c.name.startsWith("__session")) await tab.send("Network.deleteCookies", { name: c.name, url: base });
  };
  return { js, until, click, clickAt, center, key, type, mouse, go, signIn, expire, errors, back: () => js("history.back()"), forward: () => js("history.forward()") };
}
type P = Awaited<ReturnType<typeof page>>;

const expect = (ok: unknown, what: string) => {
  if (!ok) throw new Error(what);
};
const CARD = '[data-sheet-host] a[href^="/browse/"]';
const ON_SCREEN = "[data-flow-card]";
const markCard = (p: P) => p.js<string>(`(() => { document.querySelector("${ON_SCREEN}")?.removeAttribute("data-flow-card"); const a = [...document.querySelectorAll('${CARD}')].find((a) => { const r = a.getBoundingClientRect(); return r.top > 80 && r.bottom < innerHeight - 80; }); a.dataset.flowCard = ""; return a.pathname; })()`);
const SHEET = '[role=dialog][aria-label=Library]';
const sheetReady = (p: P) => p.until(`document.querySelector('${SHEET} iframe')?.contentDocument?.querySelector("[data-detail]")`, "the sheet's page");
const openSheet = async (p: P) => (await markCard(p), await p.click(ON_SCREEN), await sheetReady(p));
const closed = (p: P, what: string) => p.until(`!document.querySelector('${SHEET}') && !document.documentElement.hasAttribute("data-sheet") && location.pathname === "/browse"`, what);
// A page's suggested cards sit at its end and hydrate once seen, as a person scrolling to them would find.
const reachCards = async (p: P) => {
  await p.js(`[...document.querySelectorAll("[data-detail] h2")].find((h) => h.textContent === "Try these").scrollIntoView({ block: "start" })`);
  await p.until(`!!document.querySelector('[data-detail] button[aria-label$=" to a folder"]')`, "the suggested cards to hydrate");
};
const noSideScroll = async (p: P) => expect(await p.js("document.documentElement.scrollWidth <= innerWidth"), "the page scrolls sideways");
const scrollTo = async (p: P, y: number) => {
  for (let i = 0; i < 8 && (await p.js<number>("scrollY")) < y - 5; i++) await p.js(`scrollTo({ top: ${y}, behavior: "instant" })`), await sleep(400);
  return p.js<number>("scrollY");
};

const flows: Record<string, [Size, string, (p: P) => Promise<void | string>][]> = {
  "sheet-layout": [DESKTOP, WIDE].map((s) => [s, "/browse", async (p) => {
    const rail = await p.js<number>(`document.querySelector("main").getBoundingClientRect().left + parseFloat(getComputedStyle(document.querySelector("main")).paddingLeft)`);
    expect(Math.abs((await p.js<number>(`document.querySelector("aside[aria-label=Jobs]").getBoundingClientRect().left`)) - rail) < 2, "the job list is not against the nav rail");
    await openSheet(p);
    const r = await p.js<{ aside: number; sheet: number; right: number }>(`(() => { const a = document.querySelector("aside[aria-label=Jobs]").getBoundingClientRect(), s = document.querySelector('${SHEET}').getBoundingClientRect(); return { aside: a.left, sheet: s.left - a.right, right: s.right }; })()`);
    expect(Math.abs(r.aside - rail) < 2, `folded, the job list sits ${r.aside - rail}px from the nav rail`);
    expect(r.sheet < 40, `the sheet starts ${r.sheet}px after the folded job list`);
    expect(r.right <= s.w, "the sheet is wider than the window");
    await noSideScroll(p);
  }]),
  "sheet-close": [[DESKTOP, "/browse", async (p) => {
    await scrollTo(p, 1200);
    const y = await p.js<number>("scrollY");
    for (const [how, close] of [
      ["×", () => p.click(`${SHEET} button[aria-label=Close]`)],
      ["Esc", () => p.key("Escape")],
      ["the backdrop", () => p.clickAt({ x: DESKTOP.w - 30, y: DESKTOP.h / 2 })],
      ["Back", () => p.back()],
    ] as const) {
      await markCard(p);
      const top = () => p.js<number>(`document.querySelector('${ON_SCREEN}').getBoundingClientRect().top`);
      const before = await top();
      await p.click(ON_SCREEN), await sheetReady(p);
      expect((await p.js<string>("location.pathname")).startsWith("/browse/"), "the URL does not follow the sheet");
      await close();
      await closed(p, `${how} to close the sheet`);
      expect(Math.abs((await p.js<number>("scrollY")) - y) < 4, `${how} lost the grid's scroll`);
      await sleep(400); // anything that arrives above the grid now has pushed it by then
      expect(Math.abs((await top()) - before) < 4, `after ${how}, the card moved ${Math.round((await top()) - before)}px`);
    }
    await p.forward();
    await p.until(`!!document.querySelector('${SHEET}')`, "Forward to reopen the sheet");
  }]],
  "sheet-inside": [[DESKTOP, "/browse", async (p) => {
    await openSheet(p);
    const first = await p.js<string>("location.pathname");
    await p.js(`document.querySelector('${SHEET} iframe').contentDocument.querySelector('[data-detail] a[href^="/browse/"]:not([href="${first}"])').click()`);
    await p.until(`location.pathname !== "${first}" && location.pathname.startsWith("/browse/")`, `"Try these" to load in the sheet`);
    await sheetReady(p);
    await p.click(`${SHEET} button[aria-label=Close]`);
    await closed(p, "× after Try these to come back to the grid");
    await openSheet(p);
    await p.click('aside[aria-label=Jobs] button:nth-of-type(5)');
    await p.until(`!document.querySelector('${SHEET}') && new URL(location.href).searchParams.has("job")`, "a job to close the sheet and filter");
  }]],
  "browse-back": [DESKTOP, PHONE].map((s) => [s, "/browse", async (p) => {
    await p.go("/browse?q=react&sort=stars");
    expect(await p.js(`document.querySelector('[data-sheet-host] input[type=search]').value === "react"`), "?q= did not fill the search");
    const y = await scrollTo(p, 5000);
    await p.go("/about");
    await p.back();
    await p.until(`location.pathname === "/browse" && location.search.includes("q=react") && location.search.includes("sort=stars")`, "Back to keep the filters");
    await sleep(800);
    const at = await p.js<{ y: number; bottom: number }>("({ y: scrollY, bottom: document.documentElement.scrollHeight - innerHeight })");
    expect(Math.abs(at.y - y) < 60, `Back put the scroll at ${at.y}, not ${y}`);
    expect(at.bottom - at.y > 400, "Back landed at the footer");
  }]),
  "browse-bottom": [[DESKTOP, "/browse", async (p) => {
    await p.js(`scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" })`);
    await sleep(2000);
    const left = await p.js<number>("document.documentElement.scrollHeight - innerHeight - scrollY");
    expect(left > 400, `the view stayed at the footer (${left}px from the bottom) while cards loaded`);
  }]],
  "phone-library": [[PHONE, "/browse", async (p) => {
    const y = await scrollTo(p, 7000);
    await markCard(p);
    await p.click(ON_SCREEN);
    await p.until(`location.pathname.startsWith("/browse/") && !!document.querySelector("[data-detail]")`, "the library page");
    await sleep(600);
    await p.back();
    await p.until(`location.pathname === "/browse"`, "Back to the grid");
    await sleep(1000);
    const at = await p.js<number>("scrollY");
    expect(Math.abs(at - y) < 60, `Back put the scroll at ${at}, not ${y}`);
  }]],
  "detail-panels": [[DESKTOP, "/browse/ark-ui", async (p) => {
    const over = await p.center("[data-detail] > section");
    for (let i = 0; i < 25; i++) await p.mouse("mouseWheel", over.x, over.y, { deltaX: 0, deltaY: 600 });
    await sleep(500);
    expect((await p.js<number>("scrollY")) === 0, "the left column scrolled the page");
  }], [DESKTOP, "/browse/react-aria", async (p) => {
    await p.until(`[...document.querySelectorAll("[data-detail] img")].some((i) => i.src.includes("/shots/full/") && i.complete)`, "the full-page capture");
    const box = await p.js<{ x: number; y: number }>(`(() => { const r = [...document.querySelectorAll("[data-detail] img")].find((i) => i.src.includes("/shots/full/")).getBoundingClientRect(); return { x: r.x + r.width / 2, y: Math.min(r.y + 200, innerHeight - 100) }; })()`);
    for (let i = 0; i < 25; i++) await p.mouse("mouseWheel", box.x, box.y, { deltaX: 0, deltaY: 600 });
    await sleep(500);
    expect((await p.js<number>("scrollY")) === 0, "the full-page capture scrolled the page");
  }]],
  survey: [PHONE, DESKTOP].map((s) => [s, "/", async (p) => {
    await p.until(`!document.getElementById("taste")?.hidden`, "the taste banner");
    await p.click("#taste [data-start]");
    await p.until(`!!document.querySelector('[aria-label="Cards done"]')`, "the survey deck");
    const done = () => p.js<number>(`+document.querySelector('[aria-label="Cards done"]')?.getAttribute("aria-valuenow")`);
    const step = async (how: string, act: () => Promise<unknown>) => {
      const n = await done();
      await act();
      await p.until(`+document.querySelector('[aria-label="Cards done"]')?.getAttribute("aria-valuenow") === ${n + 1} || !document.querySelector('[aria-label="Cards done"]')`, `${how} to decide a card`);
      await sleep(150);
    };
    const drag = async (dx: number) => {
      const c = await p.center('[aria-label="Cards done"] + div > div:last-child');
      await p.mouse("mouseMoved", c.x, c.y);
      await p.mouse("mousePressed", c.x, c.y);
      for (let i = 1; i <= 10; i++) await p.mouse("mouseMoved", c.x + (dx * i) / 10, c.y, { buttons: 1 }), await sleep(16);
      await p.mouse("mouseReleased", c.x + dx, c.y);
    };
    await step("Like", () => p.click('button[aria-label="Like"]'));
    await step("Skip", () => p.click('button[aria-label="Skip"]'));
    await step("→", () => p.key("ArrowRight"));
    await step("←", () => p.key("ArrowLeft"));
    await step("a drag right", () => drag(180));
    await step("a drag left", () => drag(-180));
    while (await p.js(`!!document.querySelector('[aria-label="Cards done"]')`)) await step("Like", () => p.click('button[aria-label="Like"]'));
    await p.until(`[...document.querySelectorAll("button")].some((b) => b.textContent === "Save to my hearts")`, "the result's Save to my hearts");
    await p.js(`[...document.querySelectorAll("button")].find((b) => b.textContent === "Save to my hearts").click()`);
    await p.until(`JSON.parse(localStorage.getItem("tastebase:saved") || "[]").length > 0`, "the liked libraries to be hearted");
    const hearts = await p.js<string>(`localStorage.getItem("tastebase:saved")`);
    await p.go("/browse");
    expect(await p.js(`localStorage.getItem("tastebase:saved") === ${JSON.stringify(hearts)}`), "the hearts did not survive a page load");
  }]),
  "card-buttons": [PHONE, DESKTOP].map((s) => [s, "/browse", async (p) => {
    const id = await p.js<string>(`document.querySelector('${CARD}').pathname.slice(8)`);
    await p.click(`button[aria-label^="Save "]`);
    await p.until(`JSON.parse(localStorage.getItem("tastebase:saved") || "[]").includes("${id}")`, "the heart to save");
    for (const button of ['button[aria-label$=" to a folder"]', 'button[aria-label^="Hide "]']) {
      await p.go("/browse/ark-ui");
      await reachCards(p);
      await p.until(`!!document.querySelector('${button}')`, `${button} to hydrate`);
      await p.click(button);
      await p.until(`[...document.querySelectorAll("dialog[open] h2")].some((h) => h.textContent === "Sign in")`, `${button} to open sign in`);
      await p.key("Escape");
    }
  }]),
  // Every anonymous visit that called the Worker or Clerk would spend a quota all visitors share.
  "signed-out": [[DESKTOP, "/", async (p) => {
    for (const path of ["/", "/browse", "/browse/ark-ui", "/looks", "/atlas"]) {
      await p.go(path);
      const asked = await p.js<string[]>(`performance.getEntriesByType("resource").map((r) => r.name).filter((n) => /\\/api\\/me\\b|clerk/i.test(n))`);
      expect(!asked.length, `a signed-out visit to ${path} requested ${asked.join(", ")}`);
    }
  }]],
  "cancelled-nav": [[DESKTOP, "/browse", async (p) => {
    await p.js(`(() => { for (const [id, href] of [["flow-go", "/atlas"], ["flow-stay", "#dir-title"]]) { const a = document.createElement("a"); a.id = id; a.href = href; document.querySelector("main").append(a); } document.getElementById("flow-go").click(); })()`);
    await sleep(20);
    await p.js(`document.getElementById("flow-stay").click()`);
    await sleep(1500);
    const blank = await p.js<number>(`[...document.querySelectorAll("main img")].filter((i) => i.src.startsWith("data:")).length`);
    expect(blank === 0, `${blank} screenshots stayed blank after a cancelled navigation`);
  }]],
  palette: [[DESKTOP, "/about", async (p) => {
    await p.js(`document.querySelector('[data-shell="header"] .island button').focus()`);
    await p.key("k", "KeyK", 4);
    await p.until(`!!document.querySelector("[cmdk-input]")`, "⌘K to open the palette");
    await p.key("Escape");
    await p.key("Tab");
    await p.until(`!document.querySelector("[cmdk-input]")`, "Esc to close the palette");
    expect(await p.js("document.activeElement !== document.body && !document.activeElement.closest('[data-shell=\"header\"] .island')"), "Tab right after closing the palette did not move on from the Search pill");
    await p.key("k", "KeyK", 4);
    await p.until(`document.activeElement?.matches("[data-palette] [cmdk-input]")`, "the palette's input to take focus");
    await p.key("Escape");
    await sleep(120);
    await p.key("k", "KeyK", 4);
    await sleep(300);
    expect(await p.js(`document.activeElement?.matches("[data-palette] [cmdk-input]")`), "a palette reopened as it closed does not have the typing focus");
  }], [PHONE, "/about", async (p) => {
    await p.click('nav[data-shell="tabbar"] a[href="/browse"]');
    await p.until(`location.pathname === "/browse"`, "the tab bar to reach /browse");
    await noSideScroll(p);
  }]],
  "new-build": [[DESKTOP, "/about#main", async (p) => {
    const go = (href: string) => p.js(`(() => { window.flowMark = 1; const a = document.createElement("a"); a.href = "${href}"; document.querySelector("main").append(a); a.click(); })()`);
    const old = () => p.js(`document.querySelector('meta[name="tb-build"]').content = "old"`);
    await go("/terms");
    await p.until(`location.pathname === "/terms"`, "a client navigation");
    expect(await p.js("window.flowMark === 1"), "a navigation within one build loaded the page whole");
    await old();
    await p.js("window.flowMark = 1");
    await p.back();
    await p.until(`location.pathname === "/about" && document.readyState === "complete"`, "Back from an old build");
    await sleep(500);
    expect(await p.js("window.flowMark === undefined"), "Back from an old build swapped the page instead of loading it");
    await old();
    await go("/terms");
    await p.until(`location.pathname === "/terms" && document.readyState === "complete"`, "the navigation from an old build");
    await sleep(500);
    expect(await p.js("window.flowMark === undefined"), "a navigation from an old build swapped the page instead of loading it");
  }]],
  keyboard: [[DESKTOP, "/browse", async (p) => {
    const focused = () => p.js<string>(`(document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent ?? "").trim()`);
    await p.key("Tab");
    expect((await focused()) === "Skip to content", `the first Tab lands on "${await focused()}", not the skip link`);
    await p.key("Enter");
    expect(await p.js(`document.activeElement?.id === "main"`), `the skip link left focus on "${await focused()}"`);
    const href = await markCard(p);
    await p.js(`document.querySelector("${ON_SCREEN}").focus()`);
    await p.key("Enter");
    await sheetReady(p);
    await p.until(`document.activeElement === document.querySelector('${SHEET} iframe')`, "the loaded sheet to take keyboard focus");
    await p.key("Escape");
    await closed(p, "Esc to close the sheet");
    expect(await p.js(`document.activeElement?.pathname === "${href}"`), `closing the sheet left focus on "${await focused()}", not the card`);
    await p.js(`document.querySelector("${ON_SCREEN}").focus()`);
    await p.key("Enter");
    await sheetReady(p);
    await p.js(`document.querySelector("aside[aria-label=Jobs] button:nth-of-type(5)").focus()`);
    await p.key("Enter");
    await p.until(`!document.querySelector('${SHEET}') && location.pathname === "/browse" && new URL(location.href).searchParams.has("job")`, "Enter on a job to close the sheet and filter");
    await p.js(`document.querySelector('button[aria-label="Sign in"]').focus()`);
    await p.key("Enter");
    await p.until(`!!document.activeElement?.closest("dialog[open]")`, "the sign-in dialog to take focus");
    await p.key("Escape");
    await p.until(`document.activeElement?.getAttribute("aria-label") === "Sign in"`, "focus back on Sign in");
  }]],
  // A brief typed on the home page ends in something an agent can use, for whichever look is chosen.
  brief: [[DESKTOP, "/", async (p) => {
    await p.click("#ask");
    await p.type("a calm journaling app for grieving parents");
    await p.until(`document.querySelectorAll("[data-direction]").length === 3`, "three looks");
    await p.click('[data-direction="editorial-serif"]');
    await p.until(`document.querySelector('[data-direction="editorial-serif"]').ariaPressed === "true" && !document.querySelector('[aria-label="Libraries for Editorial serif"][aria-busy=true]')`, "the chosen look's libraries");
    await p.js(`Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { window.copied = t; } }, configurable: true })`);
    await p.js(`[...document.querySelectorAll("button")].find((b) => b.textContent.includes("Copy for my agent")).setAttribute("data-flow", "")`);
    await p.click("[data-flow]");
    expect(await p.js(`/look id: editorial-serif/.test(window.copied) && /accent #[0-9a-f]{6}/.test(window.copied) && /npm i|npx/.test(window.copied)`), "the copied prompt lacks the look, its colours or an install");
    await p.js(`[...document.querySelectorAll("button")].find((b) => b.textContent.startsWith("Search libraries for these")).click()`);
    await p.until(`!document.querySelector("[data-direction]") && !!document.querySelector('[aria-live=polite]')?.textContent`, "libraries instead of looks");
    await noSideScroll(p);
  }], [PHONE, "/?q=landing+page+for+a+bakery", async (p) => {
    await p.until(`document.querySelectorAll("[data-direction]").length === 3`, "three looks from a link");
    await p.js(`document.querySelector("[data-direction]").closest("ul").scrollTo({ left: 9999, behavior: "instant" })`);
    await p.until(`[...document.querySelectorAll("[data-direction]")].at(-1).ariaPressed === "true"`, "swiping to the last look to choose it");
    await noSideScroll(p);
  }]],
  "sign-in-failed": [[DESKTOP, "/looks?q=clay&signin=failed&error=access_denied", async (p) => {
    const recovered = async (message: string) => {
      await p.until(`document.querySelector("dialog[open] [role=alert]")?.textContent.includes(${JSON.stringify(message)})`, `"${message}" in the sign-in dialog`);
      await p.until(`location.pathname + location.search === "/looks?q=clay"`, "a clean address");
      await p.until(`localStorage.getItem("tastebase:account") === null`, "a failed sign-in to stop counting as signed in");
    };
    await recovered("You cancelled sign-in");
    await p.go("/looks?q=clay&signin=failed&error=unfinished");
    await recovered("didn't finish");
    if (cookie) return;
    // Under `pnpm dev`: out to the provider, then back through Clerk as if they pressed Cancel there.
    await p.until(`document.activeElement?.matches("dialog[open] [data-provider]")`, "the first provider to take focus");
    await p.key("Enter");
    await p.until(`!location.href.startsWith(${JSON.stringify(base)}) && new URL(location.href).searchParams.has("redirect_uri")`, "the provider's page", 15000);
    const back = await p.js<string>(`(() => { const q = new URL(location.href).searchParams; return q.get("redirect_uri") + "?error=access_denied&state=" + encodeURIComponent(q.get("state") ?? q.get("part")); })()`);
    await p.js(`location.assign(${JSON.stringify(back)})`);
    await recovered("You cancelled sign-in");
  }]],
  ...(cookie && agentKey && {
    dashboard: [DESKTOP, PHONE].map((s): [Size, string, (p: P) => Promise<void>] => [s, "/terms", async (p) => {
      await p.signIn(cookie);
      const agent = async (need: string) => {
        const r = await fetch(`${base}/mcp`, { method: "POST", headers: { authorization: `Bearer ${agentKey}`, "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "pick", arguments: { need } } }) });
        return ((await r.json()) as { result: { content: { text: string }[] } }).result.content[0]!.text;
      };
      const row = (job: string) => `[...document.querySelectorAll("main li > button[aria-expanded]")].find((b) => b.textContent.startsWith(${JSON.stringify(job)}))`;
      const verdict = (lib: string, v: string) => `[...document.querySelectorAll('[aria-label="Verdict on ${lib}"] button')].find((b) => b.textContent === "${v}")`;
      const press = async (expression: string) => (await p.js(`(() => { document.querySelector("[data-flow]")?.removeAttribute("data-flow"); ${expression}.setAttribute("data-flow", ""); })()`), await p.click("[data-flow]"));
      await p.go("/account");
      await p.until(`!!${row("Sheets")}`, "the stack");
      expect(await p.js(`${row("Sheets")}.textContent.includes("Vaul")`), "the stack does not start on Vaul");
      await press(row("Sheets"));
      await press(verdict("Vaul", "Never"));
      await p.until(`!${row("Sheets")}.textContent.includes("Vaul")`, "the row to leave Vaul");
      expect(!/^vaul:/m.test(await agent("bottom sheet")), "the agent still gets what the page ruled out");
      await p.js(`document.querySelector('[aria-label="Reason for Vaul"]').focus()`);
      await p.type("slow");
      await p.key("Enter");
      await p.until(`fetch("/api/me").then((r) => r.json()).then((m) => m.reviews.find((r) => r.id === "vaul")?.reason === "slow")`, "the reason to be saved");
      await press(verdict("Vaul", "Use"));
      await p.until(`${row("Sheets")}.textContent.includes("yours")`, "the row to say yours");
      expect(/^vaul: [^\n]*the user's pick: slow/m.test(await agent("bottom sheet")), "the agent does not lead with the user's pick and reason");
      await press(verdict("Vaul", "Use"));
      await p.until(`fetch("/api/me").then((r) => r.json()).then((m) => !m.reviews.some((r) => r.id === "vaul"))`, "pressing it again to forget it");
      await p.click('nav[aria-label="Account"] a[href="#activity"]');
      await p.until(`[...document.querySelectorAll("main li")].some((l) => l.textContent.includes("bottom sheet"))`, "the agent's question in Activity");
      await p.click('nav[aria-label="Account"] a[href="#reviews"]');
      await p.until(`!!document.querySelector('[aria-label="Find a library to review"]')`, "Reviews");
      await p.back();
      await p.until(`document.querySelector("#panel-title")?.textContent === "Activity"`, "Back to Activity");
      for (const [hash, title] of [["key", "Settings"], ["hidden", "Reviews"], ["hearts", "Folders"], ["connect", "Settings"]]) {
        await p.go(`/account#${hash}`);
        await p.js("location.reload()"), await sleep(300);
        await p.until(`document.querySelector("#panel-title")?.textContent === ${JSON.stringify(title)}`, `#${hash} to open ${title}`);
      }
      await noSideScroll(p);
    }]),
  }),
  ...(/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(base) && {
    "signed-in": [[DESKTOP, "/browse/ark-ui", async (p) => {
      const keyCount = () => p.js<number>('fetch("/api/me").then(r => r.json()).then(m => m.keys.length)');
      if (cookie) await p.signIn(cookie);
      else {
        const { ticket } = await p.js<{ ticket?: string }>(`fetch("/api/dev/ticket", { method: "POST" }).then((r) => (r.ok ? r.json() : {}))`);
        if (!ticket) return "No Clerk development keys configured";
        await p.click('button[aria-label="Sign in"]');
        await p.until("!!window.Clerk?.loaded", "Clerk to load with the dialog", 15000);
        await p.js(`(async () => { const s = await Clerk.client.signIn.create({ strategy: "ticket", ticket: ${JSON.stringify(ticket)} }); await Clerk.setActive({ session: s.createdSessionId }); localStorage.setItem("tastebase:account", "1"); })()`);
      }
      const before = await keyCount();
      if (!before) {
        await p.js(`sessionStorage.setItem("tastebase:signing-in", "1")`);
        await p.go("/browse/ark-ui");
        await p.until(`document.querySelector("dialog[open] h2")?.textContent === "Connect your agent"`, "the connect step after a first sign-in");
        await p.go("/");
        await p.until(`document.querySelector("dialog[open] h2")?.textContent === "Connect your agent"`, "the connect step to survive a reload");
        await p.js(`fetch("/api/agent-key", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })`);
        await p.until(`document.querySelector("dialog[open] h2")?.textContent.endsWith("is connected")`, "the dialog to notice the agent", 12000);
        await p.js(`[...document.querySelectorAll("dialog[open] button")].find((b) => b.textContent === "Done").click()`);
      }
      const connected = await keyCount();
      await p.go("/browse/ark-ui");
      await p.until(`!!document.querySelector('[aria-label^="Account: "]')`, "the account button");
      await reachCards(p);
      const saved = 'fetch("/api/me").then(r => r.json()).then(m => m.saved.includes("base-ui"))';
      if (await p.js(saved)) {
        await p.click('button[aria-label="Unsave Base UI"]');
        await p.until(saved + ".then(on => !on)", "Base UI to leave saved libraries");
      }
      if (!cookie) await p.expire(); // saving must renew the session by itself
      await p.click('button[aria-label="Save Base UI"]');
      await p.until(saved, "Base UI to reach the account");
      await p.click('button[aria-label="Add Base UI to a folder"]');
      await p.until(`!!document.querySelector('input[aria-label="New folder name"]')`, "the folder picker");
      await p.js(`(() => { const i = document.querySelector('input[aria-label="New folder name"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, "Flows"); i.dispatchEvent(new Event("input", { bubbles: true })); [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Create").click(); })()`);
      await p.until(`fetch("/api/me").then((r) => r.json()).then((m) => m.folders.some((f) => f.name === "Flows" && f.libs.includes("base-ui")))`, "a new folder holding the library");
      await p.key("Escape");
      await p.until(`!document.querySelector('input[aria-label="New folder name"]')`, "the folder picker to close");
      await p.click('button[aria-label="Hide Base UI from my agent"]');
      await p.until(`fetch("/api/me").then((r) => r.json()).then((m) => m.reviews.some((r) => r.id === "base-ui" && r.verdict === "never"))`, "hiding to reach the account");
      await p.go("/account#key");
      await p.until(`[...document.querySelectorAll("main button")].some((b) => b.textContent === "Make a key")`, "the connect section");
      await p.js(`[...document.querySelectorAll("main button")].find((b) => b.textContent === "Make a key").click()`);
      await p.until(`[...document.querySelectorAll("main code")].some((c) => c.textContent.startsWith("tb_sk_"))`, "the new key");
      const mcp = await p.js<number>(`fetch("/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: "Bearer " + [...document.querySelectorAll("main code")].find((c) => c.textContent.startsWith("tb_sk_")).textContent }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }).then((r) => r.status)`);
      expect(mcp === 200, `/mcp answered the new key with ${mcp}`);
      expect(await keyCount() === connected + 1, "the account does not list its key");
      if (cookie) return;
      await p.expire();
      await p.go("/account#data");
      await p.until(`[...document.querySelectorAll("main button")].some((b) => b.textContent.startsWith("Delete"))`, "the account to open with an expired cookie", 15000);
      const press = (label: string) => p.js(`[...document.querySelectorAll("main button")].find((b) => ${label}).click()`);
      await press(`b.textContent.startsWith("Delete")`);
      await sleep(400);
      await press(`b.textContent.startsWith("Delete")`);
      await p.until(`localStorage.getItem("tastebase:account") === null && !!document.querySelector('button[aria-label="Sign in"]')`, "the account to be deleted", 15000);
      expect(await p.js(`fetch("/api/me").then((r) => r.json()).then((m) => m.user === null)`), "a deleted account still answers as signed in");
    }]],
  }),
};

requireNames("flow", only, Object.keys(flows));
let failed = 0, skipped = 0;
await withChrome(async (openTab) => {
  for (const [name, runs] of Object.entries(flows)) {
    if (only.length && !only.includes(name)) continue;
    for (const [size, path, run] of runs) {
      const label = `${name} @${size.w}`;
      const tab = await openTab();
      const t = Date.now();
      try {
        const p = await page(tab, size, path);
        const reason = await run(p);
        if (p.errors.length) throw new Error(`console: ${p.errors[0]}`);
        if (reason) {
          skipped++;
          console.log(`SKIP  ${label}: ${reason}`);
          continue;
        }
        console.log(`ok    ${label} (${((Date.now() - t) / 1000).toFixed(1)}s)`);
      } catch (e) {
        failed++;
        console.log(`FAIL  ${label}: ${(e as Error).message}`);
      } finally {
        await tab.close();
      }
    }
  }
});
console.log(failed || skipped ? `${failed} failed, ${skipped} skipped` : "all flows passed");
process.exit(failed ? 1 : 0);
