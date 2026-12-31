import { navigate } from "astro:transitions/client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { haptic } from "../lib/haptics.ts";
import { askSignIn, refreshAccount, signOut, useAccount } from "../lib/saved.ts";
import { Avatar } from "./Avatar.tsx";
import Stack from "./account/Stack.tsx";
import type { LibNames } from "./account/ui.tsx";
import { PANELS, panelOf, tabs, type Panel } from "./account/panels.ts";

type Tab = keyof typeof tabs;
type View = Awaited<ReturnType<(typeof tabs)[Tab]>>["default"];

function useView(panel: Panel) {
  const [loaded, setLoaded] = useState<{ panel: Tab; View: View }>();
  useEffect(() => {
    if (panel === "stack") return;
    let current = true;
    void tabs[panel]().then(module => {
      if (current) setLoaded({ panel, View: module.default });
    });
    return () => { current = false; };
  }, [panel]);
  return panel === "stack" ? Stack : loaded?.panel === panel ? loaded.View : undefined;
}

/** The hash that picked the open tab (#requests opens Settings at its requests). Astro's router owns history: it
 *  handles every same-page hash link itself (pushState, no hashchange) and walks back through them without a reload, as
 *  long as its own navigate() made the entries. So the dashboard only listens: a click on a link to one of its tabs
 *  (the sidebar, the rail's Folders, a tab's own link), back and forward, and a hash set from outside. */
function usePanel() {
  const [hash, setHash] = useState(() => (panelOf(location.hash) ? location.hash : "#stack"));
  useEffect(() => {
    if (!panelOf(location.hash)) void navigate("#stack", { history: "replace" });
    const show = (h: string) => panelOf(h) && (setHash(h), scrollTo({ top: 0 }));
    const fromUrl = () => show(location.hash);
    const onClick = (e: globalThis.MouseEvent) => {
      const a = e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey ? null : (e.target as Element).closest?.("a[href]");
      const to = a instanceof HTMLAnchorElement && !a.target ? new URL(a.href) : undefined;
      if (to?.origin === location.origin && to.pathname === location.pathname && panelOf(to.hash)) haptic("selection"), show(to.hash);
    };
    addEventListener("hashchange", fromUrl);
    addEventListener("popstate", fromUrl);
    document.addEventListener("click", onClick);
    return () => (removeEventListener("hashchange", fromUrl), removeEventListener("popstate", fromUrl), document.removeEventListener("click", onClick));
  }, []);
  return [panelOf(hash) ?? "stack", hash.slice(1)] as const;
}

export default function Account({ looks: lookNames, libs }: { looks: [string, string][]; libs: LibNames }) {
  const a = useAccount();
  const [panel, hash] = usePanel();
  const View = useView(panel);
  const tab = useRef<HTMLAnchorElement>(null);
  const looks = useMemo(() => new Map(lookNames), [lookNames]);
  const alreadySignedIn = useRef(!!a.user);
  useEffect(() => {
    if (alreadySignedIn.current) void refreshAccount();
  }, []);
  useEffect(() => void tab.current?.scrollIntoView({ block: "nearest", inline: "nearest" }), [panel, a.user]);

  if (!a.user && !a.loading)
    return (
      <Shell>
        <div className="mt-16 grid justify-items-center text-center">
          <p className="max-w-[380px] text-fg2">Sign in to choose what your agent uses and never uses, and to see what it asks.</p>
          <button type="button" onClick={askSignIn} className="press mt-5 h-11 rounded-xl bg-fg px-5 text-[14px] font-semibold text-bg">Sign in</button>
        </div>
      </Shell>
    );

  const counts: Partial<Record<Panel, number | string>> = { reviews: a.reviews.length || undefined, look: (a.look && looks.get(a.look)) || undefined, folders: a.folders.length || undefined };
  return (
    <Shell>
      <div className="mt-5 grid gap-x-10 lg:grid-cols-[180px_minmax(0,1fr)]">
        <nav aria-label="Account" className="-mx-4 mb-5 flex gap-1 overflow-x-auto px-4 [scrollbar-width:none] lg:sticky lg:top-[76px] lg:mx-0 lg:mb-0 lg:grid lg:content-start lg:gap-0.5 lg:self-start lg:px-0">
          <div className="hidden h-12 items-center gap-2.5 px-2.5 pb-3 lg:flex">
            {a.user && (
              <>
                <Avatar user={a.user} size={30} />
                <div className="min-w-0">
                  <p className="truncate text-[13.5px] leading-tight font-semibold">{a.user.name}</p>
                  <button type="button" onClick={() => signOut()} className="text-[12.5px] text-fg3 hover:text-fg">Sign out</button>
                </div>
              </>
            )}
          </div>
          {PANELS.map(([id, label]) => (
            <a
              key={id}
              ref={id === panel ? tab : undefined}
              href={`#${id}`}
              aria-current={id === panel ? "page" : undefined}
              onPointerEnter={() => id !== "stack" && void tabs[id]()}
              className={`flex shrink-0 items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-[13px] max-lg:min-h-11 max-lg:px-3 ${id === panel ? "bg-s2 text-fg shadow-[inset_0_0_0_1px_var(--color-line)]" : "text-fg2 hover:bg-s2 hover:text-fg"}`}
            >
              {label}
              {counts[id] !== undefined && <span className="max-w-[90px] truncate font-mono text-[11px] text-fg3 tabular-nums max-lg:hidden">{counts[id]}</span>}
            </a>
          ))}
        </nav>
        <div className="min-w-0 max-w-[880px]">
          {/* oxlint-disable-next-line react/static-components -- View is the loaded tab's module, not made during render */}
          {a.user && View && <View libs={libs} looks={looks} at={hash === "requests" || hash === "data" ? hash : "agents"} />}
        </div>
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <section aria-labelledby="account-title" className="mx-auto min-h-svh max-w-[1120px] px-4 pt-[76px] pb-24 lg:px-6">
      <h1 id="account-title" className="text-[18px] font-semibold tracking-[-0.02em]">Account</h1>
      {children}
    </section>
  );
}
