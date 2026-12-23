import type { TransitionBeforePreparationEvent } from "astro:transitions/client";

const FRESH = 5 * 60_000;
type Entry = { at: number; html: Promise<string | undefined>; doc?: Document; parse: boolean };
const pages = new Map<string, Entry>();
const idle = (fn: () => void) => ("requestIdleCallback" in window ? requestIdleCallback(fn) : setTimeout(fn, 200));
const parse = (html: string) => {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("noscript").forEach((n) => n.remove());
  return doc;
};
const preparse = (e: Entry) => void e.html.then((h) => h && idle(() => (e.doc ??= parse(h))));

// A valid 1x1 GIF: swapping to it cancels a download without an error (an invalid one fired `error`, which shows a
// card its "no preview" fallback).
const BLANK = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const keyOf = (u: URL) => u.pathname + u.search;
const buildOf = (d: Document) => d.querySelector<HTMLMetaElement>('meta[name="tb-build"]')?.content;
const slow = () => {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return !!c && (!!c.saveData || /2g/.test(c.effectiveType ?? ""));
};

export function warm(href: string, parse = false) {
  const u = new URL(href, location.href);
  const key = keyOf(u);
  const had = pages.get(key);
  if (u.origin !== location.origin || key === keyOf(new URL(location.href)) || (had && Date.now() - had.at < FRESH) || slow()) return;
  const html = fetch(u)
    .then((r) => (r.ok && !r.redirected && r.headers.get("content-type")?.startsWith("text/html") ? r.text() : undefined))
    .catch(() => undefined);
  const entry: Entry = { at: Date.now(), html, parse };
  pages.set(key, entry);
  if (parse) preparse(entry);
}

const linkOf = (t: EventTarget | null) => {
  const a = (t as Element | null)?.closest?.<HTMLAnchorElement>("a[href]");
  return a && !a.target && !a.hasAttribute("download") && !a.hasAttribute("data-astro-reload") ? a : undefined;
};

export function startPrefetch() {
  let timer = 0;
  document.addEventListener("pointerover", (e) => {
    clearTimeout(timer);
    const a = e.pointerType === "mouse" ? linkOf(e.target) : undefined;
    if (a) timer = window.setTimeout(() => warm(a.href), 80);
  }, { passive: true });
  document.addEventListener("focusin", (e) => { const a = linkOf(e.target); if (a?.matches(":focus-visible")) warm(a.href); }, { passive: true });
  document.addEventListener("astro:before-preparation", (ev) => {
    const e = ev as TransitionBeforePreparationEvent;
    clearTimeout(timer);
    const stopped = [...document.querySelectorAll<HTMLImageElement>("main img")].filter((i) => !i.complete).map((i) => [i, i.getAttribute("src")!] as const);
    for (const [i] of stopped) i.src = BLANK;
    e.signal.addEventListener("abort", () => stopped.forEach(([i, src]) => i.isConnected && i.setAttribute("src", src)), { once: true });
    const hit = !e.formData && pages.get(keyOf(e.to));
    const fallback = e.loader;
    if (hit && Date.now() - hit.at < FRESH)
      e.loader = async () => {
        const html = await hit.html;
        if (e.signal.aborted) return;
        const doc = hit.doc ?? (html && parse(html));
        hit.doc = undefined;
        if (hit.parse) preparse(hit);
        if (!doc || !doc.querySelector('[name="astro-view-transitions-enabled"]')) return fallback();
        e.newDocument = doc;
      };
    const load = e.loader;
    e.loader = async () => {
      await load();
      if (e.signal.aborted || buildOf(e.newDocument) === buildOf(document)) return;
      // Back and Forward have already moved the address to the page, where the router's fallback (assigning the same
      // URL) would only scroll to its #hash: reload it, and never let this navigation swap.
      if (e.navigationType === "traverse") return location.reload(), new Promise<void>(() => {});
      e.preventDefault();
    };
  });
}
