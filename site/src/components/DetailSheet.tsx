import { X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

const DESKTOP = "(min-width: 1024px)";
type State = { sheet?: string } | null;

export default function DetailSheet({ scope }: { scope: RefObject<HTMLElement | null> }) {
  const [path, setPath] = useState<string | null>(null);
  const [left, setLeft] = useState(0);
  const origin = useRef<{ url: string; state: unknown }>({ url: "", state: null });
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const opener = useRef<HTMLAnchorElement>(null);

  const close = () => ((history.state as State)?.sheet ? history.back() : setPath(null));
  const closeNow = () => ((keep.current = false), history.replaceState(origin.current.state, "", origin.current.url), setPath(null));
  const keep = useRef(true);

  useEffect(() => {
    const el = scope.current;
    if (!el) return;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !matchMedia(DESKTOP).matches) return;
      const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="/browse/"]');
      if (!a || a.target) return;
      e.preventDefault();
      origin.current = { url: location.href, state: history.state };
      opener.current = a;
      history.pushState({ ...(history.state as object), sheet: a.pathname }, "", a.pathname);
      setLeft(el.getBoundingClientRect().left);
      setPath(a.pathname);
    };
    el.addEventListener("click", onClick);
    return () => el.removeEventListener("click", onClick);
  }, [scope]);

  useEffect(() => {
    const onStep = (e: Event) => {
      const sheet = (e as CustomEvent<string | null>).detail;
      if (sheet && scope.current) setLeft(scope.current.getBoundingClientRect().left);
      if (sheet && opener.current?.pathname !== sheet) opener.current = null;
      setPath(sheet && matchMedia(DESKTOP).matches ? sheet : null);
    };
    addEventListener("tb:sheet", onStep);
    return () => removeEventListener("tb:sheet", onStep);
  }, [scope]);

  useLayoutEffect(() => {
    if (!path) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    const onDown = (e: Event) => !box.current?.contains(e.target as Node) && !(e.target as Element).closest("[data-sheet-backdrop]") && closeNow();
    const onKeyClick = (e: MouseEvent) => e.detail === 0 && onDown(e);
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("click", onKeyClick, true);
    const root = document.documentElement;
    const covered = [scope.current, document.querySelector("[data-footer]")];
    covered.forEach((e) => e?.setAttribute("inert", ""));
    const y = scrollY;
    keep.current = true;
    root.style.overflow = "hidden";
    root.setAttribute("data-sheet", "");
    scrollTo({ top: y, behavior: "instant" });
    if (scope.current) setLeft(scope.current.getBoundingClientRect().left);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("click", onKeyClick, true);
      root.style.overflow = "";
      root.removeAttribute("data-sheet");
      covered.forEach((e) => e?.removeAttribute("inert"));
      if (keep.current) scrollTo({ top: y, behavior: "instant" }), opener.current?.focus({ preventScroll: true });
    };
  }, [path, scope]);

  // Each page the frame loads: Esc closes from inside it too, and the URL follows it. Its own links replace the framed
  // page rather than navigate it, since a frame's navigations join the tab's history and × would then step back
  // through them. A link off the detail pages (a look, an article) takes the whole tab there.
  const onLoad = () => {
    const win = frame.current?.contentWindow;
    if (!win) return;
    const p = win.location.pathname;
    if (!win.document.querySelector("[data-detail]")) return closeNow(), location.assign(win.location.href);
    if (p !== location.pathname) history.replaceState({ ...(history.state as object), sheet: p }, "", p);
    win.addEventListener("keydown", (e) => e.key === "Escape" && close());
    win.document.addEventListener(
      "click",
      (e) => {
        const a = (e.target as Element).closest?.<HTMLAnchorElement>("a[href]");
        if (!a || a.target || a.origin !== location.origin || a.pathname === p || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        win.location.replace(a.href);
      },
      true,
    );
    frame.current?.focus();
  };

  if (!path) return null;
  return (
    <>
      <div data-sheet-backdrop onClick={close} aria-hidden className="fixed top-14 right-0 bottom-0 z-40 bg-black/60 [animation:fade-in_200ms_var(--ease-out)]" style={{ left }} />
      <div ref={box} role="dialog" aria-label="Library" className="fixed top-16 right-16 bottom-3 z-50 [animation:sheet-in_240ms_var(--ease-out)]" style={{ left: left + 16 }}>
        {/* oxlint-disable-next-line react/iframe-missing-sandbox -- our own page: onLoad reads and scripts its document */}
        <iframe ref={frame} key={path} src={path} title="Library details" onLoad={onLoad} className="size-full rounded-2xl bg-bg shadow-[0_0_0_1px_var(--color-line2),0_30px_80px_-20px_rgb(0_0_0/0.9)]" />
        <button type="button" onClick={close} aria-label="Close" title="Close (Esc)" className="press absolute top-0 -right-12 grid size-9 place-items-center rounded-[10px] bg-s2 text-fg2 shadow-[inset_0_0_0_1px_var(--color-line2)] hover:text-fg">
          <X size={18} />
        </button>
      </div>
    </>
  );
}
