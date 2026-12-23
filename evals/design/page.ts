import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, normalize } from "node:path";
import { chromium } from "../../src/chromium.ts";
import { browse } from "./browser.ts";

export type Probe = {
  errors: string[];
  unnamed?: number;
  unreachable?: number;
  accents: number;
  loops: number;
  overflow: number;
  text: string;
  found: boolean[];
  click?: "missing" | "dead" | "opens";
};
export type Ask = { selectors: string[]; click?: string };

function probe(ask: Ask) {
  const errors: string[] = [];
  addEventListener("error", (e) => errors.push(String(e.message)));
  addEventListener("unhandledrejection", (e) => errors.push(String(e.reason)));
  const seen = (el: Element) => {
    const { width, height } = el.getBoundingClientRect();
    return width > 0 && height > 0 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  };
  const visible = (css: string) => [...document.querySelectorAll(css)].filter(seen);
  const dialogs = () => visible('[role="dialog"], [role="alertdialog"], dialog, [aria-modal="true"], [data-vaul-drawer], [data-sonner-toast], [role="status"]').length;
  addEventListener("load", () =>
    setTimeout(() => {
      const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
      const hues: number[] = [];
      const read = (css: string) => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = css;
        ctx.fillRect(0, 0, 1, 1);
        const pixel = ctx.getImageData(0, 0, 1, 1).data;
        if (pixel[3]! < 128) return;
        const r = pixel[0]!, g = pixel[1]!, b = pixel[2]!;
        const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 510;
        if (max === min || (max - min) / 255 / (1 - Math.abs(2 * l - 1)) < 0.4 || l < 0.15 || l > 0.9) return;
        const h = max === r ? ((g - b) / (max - min)) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4;
        hues.push((h * 60 + 360) % 360);
      };
      for (const el of document.querySelectorAll<HTMLElement>("body *")) {
        const box = el.getBoundingClientRect(), s = getComputedStyle(el);
        if (!box.width || !box.height || s.visibility === "hidden" || s.opacity === "0") continue;
        if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim())) read(s.color);
        read(s.backgroundColor);
        if (s.borderTopWidth !== "0px") read(s.borderTopColor);
      }
      hues.sort((a, b) => a - b);
      const gaps = hues.filter((h, i) => h - (hues[i - 1] ?? hues.at(-1)! - 360) > 30).length;
      const controls = visible('button, [role="button"], a[href], input, select, textarea').filter(el => !el.closest('[inert], [aria-hidden="true"]'));
      const named = (el: Element) => {
        const ids = el.getAttribute("aria-labelledby")?.split(/\s+/) ?? [];
        const labels = el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement ? el.labels : null;
        return el.getAttribute("aria-label")?.trim() || el.getAttribute("title")?.trim()
          || ids.some(id => document.getElementById(id)?.textContent?.trim())
          || (labels && [...labels].some(label => label.textContent?.trim()))
          || (el instanceof HTMLInputElement && ["button", "submit", "reset"].includes(el.type))
          || el.querySelector("img[alt]:not([alt='']), svg title")
          || (!(el instanceof HTMLSelectElement) && el.textContent?.trim());
      };
      const result: Probe = {
        unnamed: controls.filter(el => !named(el)).length,
        unreachable: controls.filter(el => el.matches('[role="button"]:not(:disabled):not([aria-disabled="true"])') && el instanceof HTMLElement && el.tabIndex < 0 && !el.hasAttribute("tabindex")).length,
        errors,
        accents: hues.length ? Math.max(1, gaps) : 0,
        loops: document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations === Infinity).length,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        text: (() => {
          const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), parts: string[] = [];
          for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n.textContent?.trim() && n.parentElement && seen(n.parentElement)) parts.push(n.textContent.trim());
          return parts.join("\n").toLowerCase().slice(0, 6000);
        })(),
        found: ask.selectors.map((s) =>
          visible(s).some((el) => {
            const { width, height } = el.getBoundingClientRect();
            return !el.matches("svg, canvas") || (width >= 160 && height >= 80);
          }),
        ),
      };
      const write = () => ((window as Window & { tbProbe?: string }).tbProbe = JSON.stringify(result));
      if (!ask.click) return write();
      const pattern = new RegExp(ask.click, "i");
      const control = [...document.querySelectorAll<HTMLElement>('button, [role="button"], a')]
        .find(el => seen(el) && pattern.test(`${el.innerText} ${el.getAttribute("aria-label") ?? ""}`));
      if (!control) {
        result.click = "missing";
        return write();
      }
      const before = [dialogs(), visible("body *").length] as const;
      control.click();
      setTimeout(() => {
        result.click = dialogs() > before[0] || visible("body *").length > before[1] + 4 ? "opens" : "dead";
        write();
      }, 1200);
    }, 1500),
  );
}

const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2" };
const SETTLED = "document.getAnimations().some((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity) ? undefined : window.tbProbe";
const NOTHING: Probe = { errors: ["page did not finish loading"], accents: 0, loops: 0, overflow: 0, text: "", found: [] };

export async function inspect(dist: string, out: string, ask: Ask): Promise<{ desktop: Probe; mobile: Probe; reduced: Probe }> {
  const server = createServer((req, res) => {
    const { pathname, searchParams: q } = new URL(req.url ?? "/", "http://x");
    const path = join(dist, normalize(pathname));
    const file = existsSync(path) && extname(path) ? path : join(dist, "index.html");
    const html = extname(file) === ".html";
    const asked: Ask = q.has("click") ? ask : { selectors: ask.selectors };
    res.setHeader("content-type", TYPES[extname(file)] ?? "application/octet-stream");
    if (!html) return res.end(readFileSync(file));
    const source = readFileSync(file, "utf8");
    const script = `<script>(${probe})(${JSON.stringify(asked).replaceAll("<", "\\u003c")})</script>`;
    const head = /<head\b[^>]*>/i;
    res.end(head.test(source) ? source.replace(head, tag => tag + script) : source.replace(/^(?:\s*<!doctype[^>]*>)?/i, start => start + script));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    return await browse(chromium, async (shoot) => {
      const at = async (name: string, width: number, height: number, reduced: boolean): Promise<Probe> => {
        const found = await shoot(`${origin}/${name === "reduced" ? "?click" : ""}`, { width, height, reduced, png: join(out, `${name}.png`) }, SETTLED);
        return found ? JSON.parse(found) : NOTHING;
      };
      return { desktop: await at("desktop", 1440, 900, false), mobile: await at("mobile", 390, 844, false), reduced: await at("reduced", 1440, 900, true) };
    });
  } finally {
    server.close();
  }
}
