import { mkdirSync, writeFileSync } from "node:fs";
import { withChrome, type Tab } from "../src/cdp.ts";
import { requireNames, target } from "./target.ts";

const args = process.argv.slice(2);
const at = target(args), { cookie } = at;
const base = at.secure ?? at.base;
if (at.secure) process.env.TB_CHROME_FLAGS = `${process.env.TB_CHROME_FLAGS ?? ""} --ignore-certificate-errors`;
const flag = (name: string) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const runs = Number(flag("runs") ?? 3);
const min = Number(flag("min") ?? 9.5);
const jobs = Number(flag("jobs") ?? 1);
const only = args.includes("--only") ? (flag("only") ?? "").split(",") : undefined;
if (![runs, jobs].every(n => Number.isSafeInteger(n) && n > 0)) throw new Error("Use positive integers for --runs and --jobs.");

const pages: { name: string; path: string; live?: boolean; bare?: boolean; user?: boolean; controls?: string }[] = [
  { name: "home", path: "/" },
  { name: "browse", path: "/browse" },
  { name: "browse-vaul", path: "/browse/vaul", live: true },
  { name: "browse-gsap", path: "/browse/gsap", live: true },
  { name: "browse-shadcn", path: "/browse/shadcn-ui", live: true },
  { name: "atlas", path: "/atlas" },
  { name: "looks", path: "/looks" },
  { name: "components", path: "/components" },
  { name: "tools", path: "/tools" },
  { name: "fonts", path: "/fonts" },
  { name: "tool-detail", path: "/tools/figma" },
  { name: "alternatives", path: "/alternatives" },
  { name: "alternatives-detail", path: "/alternatives/recharts-alternatives" },
  { name: "best", path: "/best" },
  { name: "best-detail", path: "/best/best-component-kits" },
  { name: "integrations", path: "/integrations" },
  { name: "match", path: "/match" },
  { name: "account", path: "/account" },
  ...["stack", "activity", "reviews", "look", "folders", "settings"].map((p, i) => ({ name: `dashboard-${p}`, path: `/account#${p}`, user: true, bare: true, controls: i ? undefined : "nav[aria-label=Account] a" })),
  { name: "about", path: "/about" },
  { name: "submit", path: "/submit" },
  { name: "contribute", path: "/contribute" },
  { name: "sponsor", path: "/sponsor" },
  { name: "feedback", path: "/feedback" },
  { name: "terms", path: "/terms" },
  { name: "embed", path: "/embed/vaul", bare: true },
  { name: "not-found", path: "/no-such-page" },
].filter((p) => (!only || only.includes(p.name)) && (cookie || !("user" in p && p.user)));
requireNames("page", only ?? [], pages.map(p => p.name));
if (!cookie) console.log("no signed-in account here, so the dashboard is measured signed out only; `pnpm bench local` measures it signed in");

const curves = {
  desktop: { fcp: [934, 1600], lcp: [1200, 2400], tbt: [150, 350], cls: [0.1, 0.25] },
  mobile: { fcp: [1800, 3000], lcp: [2500, 4000], tbt: [200, 600], cls: [0.1, 0.25] },
} as const;
const weights = { fcp: 0.1 / 0.9, lcp: 0.25 / 0.9, tbt: 0.3 / 0.9, cls: 0.25 / 0.9 } as const;
const inpCurve = [200, 500] as const;

function erf(x: number) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return Math.sign(x) * y;
}
function logNormal(value: number, [p10, median]: readonly [number, number]) {
  if (value <= 0) return 1;
  const sigma = Math.log(median / p10) / (Math.SQRT2 * 0.9061938024368232);
  const z = (Math.log(value) - Math.log(median)) / (Math.SQRT2 * sigma);
  return Math.min(1, Math.max(0, (1 - erf(z)) / 2));
}
const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

const OBSERVE = `(() => {
  const m = window.__bench = { fcp: 0, lcp: 0, cls: 0, longTasks: [], events: [], frames: [], navs: [], errors: [] };
  const po = (type, fn, opts = {}) => { try { new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({ type, buffered: true, ...opts }); } catch {} };
  po("paint", (e) => { if (e.name === "first-contentful-paint") m.fcp = e.startTime; });
  po("largest-contentful-paint", (e) => { m.lcp = e.startTime; const el = e.element; m.lcpEl = el ? el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\\s+/).slice(0, 2).join(".") : "") + (e.url ? " " + e.url.split("/").pop() : "") : ""; });
  po("layout-shift", (e) => { if (!e.hadRecentInput) m.cls += e.value; });
  po("longtask", (e) => m.longTasks.push([e.startTime, e.duration]));
  po("event", (e) => { if (e.interactionId) m.events.push([e.name, e.duration, e.startTime, e.processingEnd]); }, { durationThreshold: 16 });
  po("long-animation-frame", (e) => m.frames.push([e.startTime, e.startTime + e.duration]));
  document.addEventListener("astro:page-load", () => m.navs.push(performance.now()));
  addEventListener("error", (e) => m.errors.push(String(e.message || e.target?.src || e.type)), true);
  // The live preview: when, from navigation start, it shows the site (or its screenshot, for sites that refuse framing).
  const t = setInterval(() => {
    const f = document.querySelector('iframe[title$="website"]');
    // The panel's own fallback, found by its message: detail pages have another "<name> website" image for phones.
    const note = [...document.querySelectorAll("p")].find((p) => p.textContent.includes("Here is how it looks"));
    const shot = note?.parentElement?.parentElement?.querySelector('img[alt$="website"]');
    const state = f ? (f.parentElement.querySelector('[aria-hidden="true"]') ? "live" : "") : shot && shot.complete && shot.naturalWidth ? "screenshot" : "";
    if (state) { m.live = state; m.liveAt = performance.now(); clearInterval(t); }
  }, 25);
  setTimeout(() => clearInterval(t), 30000);
})();`;

type Interaction = { name: string; inp: number; ms?: number; note?: string };
type Result = {
  page: string; profile: "desktop" | "mobile";
  ttfb: number; fcp: number; lcp: number; cls: number; tbt: number;
  transferKB: number; jsKB: number; requests: number; domNodes: number; lcpEl: string;
  loadScore: number; interactions: Interaction[]; interactionScore: number;
  overflow: boolean; consoleErrors: string[]; failed: string[]; uncached: string[];
  liveMs?: number; live?: string;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const evaluate = async <T,>(tab: Tab, expression: string): Promise<T> =>
  (await tab.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result?.value as T;

async function networkIdle(inflight: () => number, quietMs = 600, maxMs = 15_000) {
  const end = Date.now() + maxMs;
  let quietSince = Date.now();
  while (Date.now() < end) {
    if (inflight() > 0) quietSince = Date.now();
    else if (Date.now() - quietSince >= quietMs) return;
    await sleep(100);
  }
}

async function click(tab: Tab, selector: string, index = 0, touch = false) {
  const box = await evaluate<{ x: number; y: number; label: string } | null>(tab, `(() => {
    const els = [...document.querySelectorAll(${JSON.stringify(selector)})].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; });
    const el = els[${index}]; if (!el) return null;
    document.querySelectorAll("[data-bench-target]").forEach((e) => e.removeAttribute("data-bench-target"));
    el.setAttribute("data-bench-target", "");
    el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
    const pressed = el.getAttribute("aria-pressed") === "true" || el.hasAttribute("aria-current") ? "(pressed) " : "";
    return { x: 0, y: 0, label: pressed + (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().replace(/\\s+/g, ' ').slice(0, 32) };
  })()`);
  if (!box) return null;
  await sleep(1000);
  const at = await evaluate<{ x: number; y: number; hit: boolean } | null>(tab, `(() => {
    const el = document.querySelector("[data-bench-target]"); if (!el) return null;
    const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, top = document.elementFromPoint(x, y);
    return { x, y, hit: !!top && (el === top || el.contains(top)) };
  })()`);
  if (!at) return null;
  if (!at.hit) return `${box.label} (covered by another element)`;
  if (touch) {
    await tab.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: at.x, y: at.y }] });
    await tab.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"] as const)
      await tab.send("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, button: "left", clickCount: type === "mouseMoved" ? 0 : 1 });
  return box.label;
}

async function key(tab: Tab, k: string, modifiers = 0) {
  const code = k.length === 1 ? `Key${k.toUpperCase()}` : k;
  await tab.send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code, modifiers, windowsVirtualKeyCode: k.length === 1 ? k.toUpperCase().charCodeAt(0) : k === "Escape" ? 27 : 13, text: modifiers ? undefined : k.length === 1 ? k : undefined });
  await tab.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, modifiers });
}

async function slowestSince(tab: Tab, from: number) {
  await sleep(1500); // event and frame entries arrive after the frame they describe
  const { events, frames } = await evaluate<{ events: [string, number, number, number][]; frames: [number, number][] }>(tab, "({ events: window.__bench.events, frames: window.__bench.frames })");
  return Math.max(0, ...events.slice(from).map(([, duration, start, processed]) => {
    const frame = frames.find(([s, e]) => s <= processed && processed <= e);
    return Math.round(Math.min(duration, (frame ? frame[1] : processed + 16) - start));
  }));
}
const eventCount = (tab: Tab) => evaluate<number>(tab, "window.__bench.events.length");
const MUTATIONS = "(window.__muts ??= (new MutationObserver((l) => (window.__mutCount = (window.__mutCount ?? 0) + l.length)).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true }), true)) && (window.__mutCount ?? 0) + (location.pathname + location.hash + location.search).length * 1e6";

const CONTROLS = "nav.tabs a, .seg button, .rfilter button, [role=tab], [data-set-view], [data-set-free], main button[aria-pressed]";

async function measure(openTab: () => Promise<Tab>, page: (typeof pages)[number], profile: "desktop" | "mobile"): Promise<Result> {
  const tab = await openTab();
  const mobile = profile === "mobile";
  const consoleErrors: string[] = [], failed: string[] = [], uncached: string[] = [];
  let inflight = 0, transfer = 0, js = 0, requests = 0, ttfb = 0;
  const types = new Map<string, string>();
  // The local copy names a sign-in host that does not exist, so opening the dialog there always fails to reach it.
  const offline = new Set<string>();
  tab.on("Network.requestWillBeSent", (p) => { inflight++, requests++; if (/^https:\/\/clerk\.local\.test\//.test(p.request.url)) offline.add(p.requestId); });
  tab.on("Network.responseReceived", (p) => {
    types.set(p.requestId, p.type);
    const r = p.response;
    if (p.type === "Document" && !ttfb && r.timing) ttfb = r.timing.receiveHeadersEnd;
    if (r.status >= 400 && !/favicon/.test(r.url) && !(p.type === "Document" && page.name === "not-found" && r.status === 404)) failed.push(`${r.status} ${r.url}`);
    const cc = String(Object.entries(r.headers).find(([k]) => k.toLowerCase() === "cache-control")?.[1] ?? "");
    if (/\/_astro\//.test(r.url) && !/immutable|max-age=(3\d{6,}|[4-9]\d{6,}|\d{8,})/.test(cc)) uncached.push(r.url.replace(base, ""));
  });
  tab.on("Network.loadingFinished", (p) => { inflight = Math.max(0, inflight - 1); transfer += p.encodedDataLength; if (types.get(p.requestId) === "Script") js += p.encodedDataLength; });
  tab.on("Network.loadingFailed", (p) => { inflight = Math.max(0, inflight - 1); if (!p.canceled && p.errorText !== "net::ERR_ABORTED" && !offline.has(p.requestId)) failed.push(`${p.errorText} ${p.requestId}`); });
  tab.on("Runtime.exceptionThrown", (p) => consoleErrors.push(String(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text).split("\n")[0]!));
  tab.on("Runtime.consoleAPICalled", (p) => { if (p.type === "error") consoleErrors.push(p.args.map((a: { value?: unknown; description?: string }) => a.value ?? a.description).join(" ").slice(0, 200)); });
  try {
    await tab.send("Network.enable");
    await tab.send("Runtime.enable");
    await tab.send("Page.enable");
    await tab.send("Network.setCacheDisabled", { cacheDisabled: true });
    await tab.send("Page.addScriptToEvaluateOnNewDocument", { source: OBSERVE });
    await tab.send("Emulation.setDeviceMetricsOverride", mobile ? { width: 390, height: 844, deviceScaleFactor: 3, mobile: true } : { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    if (mobile) {
      await tab.send("Emulation.setTouchEmulationEnabled", { enabled: true });
      await tab.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      // Chrome's "Slow 4G", which is Lighthouse's simulated mobile network applied per request: 150ms RTT x 3.75 because
      // request-level latency skips connection setup and slow start. Lighthouse's phone curves assume this network.
      await tab.send("Network.emulateNetworkConditions", { offline: false, latency: 562.5, downloadThroughput: (1474.56 * 1024) / 8, uploadThroughput: (675 * 1024) / 8 });
    }
    if (page.user) {
      for (const pair of cookie!.split("; ")) {
        const at = pair.indexOf("=");
        await tab.send("Network.setCookie", { name: pair.slice(0, at), value: pair.slice(at + 1), url: base });
      }
      await tab.send("Page.addScriptToEvaluateOnNewDocument", { source: `if (location.origin === ${JSON.stringify(base)}) localStorage.setItem("tastebase:account", "1")` });
    }
    await tab.send("Page.navigate", { url: base + page.path });
    await networkIdle(() => inflight);
    await sleep(1500);
    const m = await evaluate<{ fcp: number; lcp: number; cls: number; lcpEl: string; longTasks: [number, number][] }>(tab, "window.__bench");
    const loaded = { transfer, js, requests };
    const tbt = m.longTasks.filter(([s]) => s >= m.fcp).reduce((sum, [, d]) => sum + Math.max(0, d - 50), 0);
    const domNodes = await evaluate<number>(tab, "document.getElementsByTagName('*').length");
    let overflow = await evaluate<boolean>(tab, "document.documentElement.scrollWidth > document.documentElement.clientWidth + 1");
    const c = curves[profile];
    const parts = { fcp: m.fcp, lcp: m.lcp || m.fcp, tbt, cls: m.cls };
    const loadScore = 10 * Object.entries(weights).reduce((s, [k, w]) => s + w * logNormal(parts[k as keyof typeof parts], c[k as keyof typeof c]), 0);

    const interactions: Interaction[] = [];
    const tap = (selector: string, index = 0) => click(tab, selector, index, mobile);
    const covered = (label: string) => (label.endsWith("(covered by another element)") ? "the control was covered by another element" : undefined);
    let liveMs: number | undefined, live: string | undefined;
    if (page.live && !mobile) {
      for (const end = Date.now() + 15_000; Date.now() < end && !(await evaluate<string>(tab, "window.__bench.live ?? ''")); await sleep(200));
      const p = await evaluate<{ live?: string; liveAt?: number }>(tab, "({ live: window.__bench.live, liveAt: window.__bench.liveAt })");
      live = p.live ?? "never loaded";
      liveMs = p.liveAt ? round(p.liveAt, 0) : undefined;
      interactions.push({ name: `live preview shows the ${live === "screenshot" ? "screenshot" : "site"}`, inp: 0, ms: liveMs, note: live === "never loaded" ? "the live preview never loaded" : live === "screenshot" ? "showed the fallback screenshot, not the live site" : undefined });
    }
    const controlsOf = page.controls ?? CONTROLS;
    const controls = await evaluate<number>(tab, `document.querySelectorAll(${JSON.stringify(controlsOf)}).length`);
    for (let i = 0; i < Math.min(controls, 8); i++) {
      const before = await eventCount(tab);
      const mark = await evaluate<number>(tab, MUTATIONS);
      const label = await tap(controlsOf, i);
      if (label) {
        const inp = await slowestSince(tab, before);
        const idle = !label.startsWith("(pressed)") && (await evaluate<number>(tab, MUTATIONS)) === mark;
        interactions.push({ name: `click "${label}"`, inp, note: covered(label) ?? (idle ? "the click changed nothing" : undefined) });
        if (await evaluate<boolean>(tab, "!!document.querySelector('dialog[open], [role=dialog]')")) await key(tab, "Escape"), await sleep(600);
      }
    }
    if (await evaluate<boolean>(tab, `!!document.querySelector('main input[type=search], main input[type=text], main textarea')`)) {
      const before = await eventCount(tab);
      const input = await tap("main input[type=search], main input[type=text], main textarea");
      if (input && covered(input)) interactions.push({ name: input, inp: 0, note: covered(input) });
      else if (input) {
        for (const ch of "toast") await key(tab, ch);
        interactions.push({ name: "type in search", inp: await slowestSince(tab, before) });
      }
    }
    if (!mobile && !page.bare) {
      const before = await eventCount(tab);
      await key(tab, "k", 4);
      const opened = await evaluate<boolean>(tab, `new Promise((r) => setTimeout(() => r(!!document.querySelector('[cmdk-root], [role=dialog]')), 400))`);
      interactions.push({ name: "open ⌘K palette", inp: await slowestSince(tab, before), note: opened ? undefined : "palette did not open" });
      await key(tab, "Escape");
      await sleep(600);
    }
    {
      const shell = mobile ? '[data-shell="header"] button, nav[data-shell="tabbar"] button' : '[data-shell="header"] button, nav[data-shell="rail"] button';
      const n = page.bare ? 0 : await evaluate<number>(tab, `[...document.querySelectorAll(${JSON.stringify(shell)})].filter((e) => e.getBoundingClientRect().width > 0).length`);
      for (let i = 0; i < Math.min(n, 6); i++) {
        const before = await eventCount(tab);
        const label = await tap(shell, i);
        if (label) interactions.push({ name: `shell "${label}"`, inp: await slowestSince(tab, before), note: covered(label) });
        await key(tab, "Escape");
        await sleep(600);
      }
    }
    overflow ||= await evaluate<boolean>(tab, "document.documentElement.scrollWidth > document.documentElement.clientWidth + 1");
    {
      const navs = await evaluate<number>(tab, "window.__bench.navs.length");
      const before = await eventCount(tab);
      const target = (await tap(`main a[href^="/browse/"], main a[href^="/best/"], main a[href="/atlas"]`)) ?? (await tap(`main a[href^="/"]:not([href^="/api"]):not([href$=".txt"]):not([href$=".md"])`));
      const t0 = Date.now();
      if (target) {
        let ms: number | undefined;
        for (; Date.now() - t0 < 10_000; await sleep(50)) if ((await evaluate<number>(tab, "window.__bench?.navs.length ?? 0")) > navs || (await evaluate<number>(tab, "performance.getEntriesByType('navigation').length")) === 1 && (await evaluate<string>(tab, "location.pathname")) !== page.path) { ms = Date.now() - t0; break; }
        interactions.push({ name: "click through to a page", inp: await slowestSince(tab, before).catch(() => 0), ms, note: ms ? undefined : `navigation did not finish (clicked "${target}", now at ${await evaluate<string>(tab, "location.pathname")})` });
      }
    }
    const worst = Math.max(0, ...interactions.map((i) => i.inp));
    const timed = interactions.filter((i) => i.ms !== undefined).map((i) => logNormal(i.ms!, i.name.startsWith("live preview") ? curves.mobile.lcp : c.lcp));
    const interactionScore = interactions.length ? 10 * Math.min(logNormal(worst || 1, inpCurve), ...timed) * (interactions.some((i) => i.note) ? 0.5 : 1) : 10;
    return {
      page: page.name, profile, ttfb: round(ttfb, 0), fcp: round(m.fcp, 0), lcp: round(m.lcp || m.fcp, 0), cls: round(m.cls, 3), tbt: round(tbt, 0),
      transferKB: round(loaded.transfer / 1024, 0), jsKB: round(loaded.js / 1024, 0), requests: loaded.requests, domNodes, lcpEl: m.lcpEl ?? "", loadScore: round(loadScore, 2),
      interactions, interactionScore: round(interactionScore, 2), overflow, consoleErrors, failed, uncached: [...new Set(uncached)], liveMs, live,
    };
  } finally {
    await tab.close();
  }
}

await Promise.all(pages.map((p) => fetch(at.base + p.path).then((r) => r.arrayBuffer()).catch(() => {})));

const results: Result[] = [];
await withChrome(async (openTab) => {
  const queue = pages.flatMap((page) => (["desktop", "mobile"] as const).map((profile) => ({ page, profile })));
  await Promise.all(Array.from({ length: jobs }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const { page, profile } = next;
      const tries: Result[] = [];
      for (let r = 0; r < runs; r++) tries.push(await measure(openTab, page, profile));
      const mid = [...tries].sort((a, b) => a.loadScore - b.loadScore)[Math.floor(tries.length / 2)]!;
      mid.interactionScore = [...tries].sort((a, b) => a.interactionScore - b.interactionScore)[Math.floor(tries.length / 2)]!.interactionScore;
      mid.consoleErrors = [...new Set(tries.flatMap((t) => t.consoleErrors))];
      mid.interactions = [...mid.interactions, ...tries.filter((t) => t !== mid).flatMap((t) => t.interactions.filter((i) => i.note))];
      if (tries.some((t) => t.live === "never loaded")) mid.live = "never loaded";
      if (mid.interactions.some((i) => i.note)) mid.interactionScore = Math.min(mid.interactionScore, ...tries.map((t) => t.interactionScore));
      mid.uncached = [...new Set(tries.flatMap((t) => t.uncached))];
      mid.failed = [...new Set(tries.flatMap((t) => t.failed))];
      mid.overflow = tries.some((t) => t.overflow);
      results.push(mid);
      const flags = [mid.overflow && "OVERFLOW", mid.consoleErrors.length && `${mid.consoleErrors.length} console errors`, mid.failed.length && `${mid.failed.length} failed requests`, mid.uncached.length && `${mid.uncached.length} assets not immutable`, mid.live && `preview ${mid.live}${mid.liveMs ? ` in ${mid.liveMs}ms` : ""}`].filter(Boolean).join(", ");
      console.log(`${page.name.padEnd(20)} ${profile.padEnd(7)} load ${mid.loadScore.toFixed(2).padStart(5)}  ui ${mid.interactionScore.toFixed(2).padStart(5)}  ttfb ${String(mid.ttfb).padStart(4)} fcp ${String(mid.fcp).padStart(5)} lcp ${String(mid.lcp).padStart(5)} tbt ${String(mid.tbt).padStart(4)} cls ${mid.cls.toFixed(3)}  ${String(mid.transferKB).padStart(5)}KB js ${String(mid.jsKB).padStart(4)}KB  inp ${Math.max(0, ...mid.interactions.map((i) => i.inp))}ms ${flags}`);
    }
  }));
});

mkdirSync("bench-results", { recursive: true });
const file = `bench-results/${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
writeFileSync(file, JSON.stringify({ base, runs, results }, null, 1));
const low = results.filter((r) => r.loadScore < min || r.interactionScore < min || r.overflow || r.consoleErrors.length || r.failed.length || r.uncached.length || r.live === "never loaded");
const avg = (k: "loadScore" | "interactionScore", p: string) => round(results.filter((r) => r.profile === p).reduce((s, r) => s + r[k], 0) / Math.max(1, results.filter((r) => r.profile === p).length), 2);
console.log(`\nmean load: desktop ${avg("loadScore", "desktop")}, mobile ${avg("loadScore", "mobile")} · mean interaction: desktop ${avg("interactionScore", "desktop")}, mobile ${avg("interactionScore", "mobile")}`);
console.log(low.length ? `${low.length} page/profile results below ${min} or with problems. Details: ${file}` : `every page scores ${min}+ with no problems. Details: ${file}`);
process.exit(low.length ? 1 : 0);
