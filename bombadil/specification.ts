import { always, eventually, now } from "@antithesishq/bombadil";
import { extract } from "@antithesishq/bombadil/browser";
export * from "@antithesishq/bombadil/browser/defaults";

const escapes = (e: Element) => {
  for (let p = e.parentElement; p && p !== e.ownerDocument.body; p = p.parentElement) {
    const c = p.ownerDocument.defaultView!.getComputedStyle(p);
    if (c.overflowX !== "visible" || c.position === "fixed") return true;
  }
  return false;
};

const page = extract((s) => {
  const d = s.document;
  const ours = (/tastebase|localhost/.test(s.window.location.host) || s.window.location.hostname === "127.0.0.1") && d.contentType === "text/html";
  const named = (e: Element) => !!(e.textContent?.trim() || e.getAttribute("aria-label") || e.getAttribute("aria-labelledby") || e.getAttribute("title"));
  return {
    ours,
    // Not mid page swap: Chrome sizes a view transition's snapshot over the scrollbar gutter, so scrollWidth reads a
    // classic scrollbar's width too wide until it ends, though nothing on the page moved.
    overflow: ours && !d.documentElement.hasAttribute("data-astro-transition") && d.documentElement.scrollWidth > d.documentElement.clientWidth + 1,
    wide: ours && !d.documentElement.hasAttribute("data-astro-transition") && d.documentElement.scrollWidth > d.documentElement.clientWidth + 1
      ? [...d.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > d.documentElement.clientWidth + 1 && !escapes(e)).slice(0, 4).map((e) => `${e.tagName.toLowerCase()}.${String(e.getAttribute("class")).slice(0, 80)}`)
      : [],
    path: s.window.location.pathname + s.window.location.search,
    title: d.title,
    h1s: d.querySelectorAll("h1").length,
    brokenImages: [...d.images].filter((i) => i.complete && i.naturalWidth === 0 && i.src && !("fallback" in i.dataset)).map((i) => i.src).slice(0, 3),
    unnamedButtons: [...d.querySelectorAll("button, [role=button], a[href]")].filter((e) => !named(e) && !e.querySelector("img[alt]:not([alt=''])")).length,
    jobsOffset: (() => {
      const aside = d.querySelector("aside[aria-label=Jobs]"), main = d.querySelector("main");
      if (!aside || !main || s.window.innerWidth < 1024) return 0;
      return aside.getBoundingClientRect().left - main.getBoundingClientRect().left - parseFloat(s.window.getComputedStyle(main).paddingLeft);
    })(),
    sheetOut: (() => {
      const r = d.querySelector("[role=dialog][aria-label=Library]")?.getBoundingClientRect();
      return !!r && (r.left < 0 || r.right > s.window.innerWidth);
    })(),
    previewLoading: !!d.querySelector('iframe[title$="website"]') && !d.querySelector('iframe[title$="website"] ~ [aria-hidden="true"]'),
  };
});

export const noHorizontalScroll = always(() => !page.current.overflow);
export const titledWithOneHeading = always(() => !page.current.ours || (page.current.title.length > 0 && page.current.h1s <= 1));
export const noBrokenImages = always(() => !page.current.ours || page.current.brokenImages.length === 0);
export const controlsHaveNames = always(() => !page.current.ours || page.current.unnamedButtons === 0);
export const jobsAgainstRail = always(() => Math.abs(page.current.jobsOffset) < 2);
export const sheetInsideWindow = always(() => !page.current.sheetOut);
export const previewFinishesLoading = always(now(() => page.current.previewLoading).implies(eventually(() => !page.current.previewLoading).within(13, "seconds")));
