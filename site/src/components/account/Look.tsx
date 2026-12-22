// The dashboard's Look tab: the look and framework an agent uses when a brief names none, and the plan it then gets.
import { ArrowUpRight, Check, Search } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { frameworks, type Swatch } from "../../../../src/registry/schema.ts";
import { haptic } from "../../lib/haptics.ts";
import { setPrefs, tasteSaved, useAccount } from "../../lib/saved.ts";
import { declarations, FONTS } from "../../lib/swatch.ts";
import { FW } from "../../lib/kinds.ts";
import { Seg } from "../Seg.tsx";
import { btn, field, input, Panel } from "./ui.tsx";

/** One look as the picker draws it; `family` is its family's name, or its own for a family. */
export type LookOption = { id: string; name: string; family: string; swatch: Swatch };

// None names a look, so the saved one shows; a look the brief names would win over it.
const BRIEFS = ["pricing page with a signup form", "habit tracker with charts and a bottom sheet", "settings page with a data table"];
const chip = (on: boolean) => `press rounded-lg px-2.5 py-1 text-[13px] font-medium max-sm:min-h-11 max-sm:px-3.5 ${on ? "bg-fg text-bg" : "bg-s2 text-fg2 shadow-[inset_0_0_0_1px_var(--color-line)] hover:text-fg"}`;

export default function Look() {
  const { look, framework } = useAccount();
  const [looks, setLooks] = useState<LookOption[]>();
  // Their swatches are most of the page's weight and only this tab draws them.
  useEffect(() => void fetch("/looks.json").then((r) => r.json() as Promise<LookOption[]>).then(setLooks, () => toast.error("Couldn't load the looks. Reload to try again.")), []);
  return (
    <Panel title="Look" lead="When a brief names no look, your agent builds in this one. A look the brief names still wins.">
      {looks ? <LookPicker looks={looks} value={look} /> : <div className="h-16" aria-busy="true" />}
      <h3 className="mt-7 text-[13px] font-semibold">Framework</h3>
      <p className="mt-0.5 text-[13px] text-fg2">Used when the brief and the project name none.</p>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {[null, ...frameworks].map((f) => (
          <button key={f ?? "detect"} type="button" aria-pressed={framework === f} onClick={() => (haptic("selection"), setPrefs({ framework: f }))} className={chip(framework === f)}>
            {f ? FW[f] : "Detect"}
          </button>
        ))}
      </div>
      <h3 className="mt-8 text-[13px] font-semibold">Try your agent</h3>
      <p className="mt-0.5 mb-3 text-[13px] text-fg2">Type a brief and read the plan your agent gets, with your stack and look applied.</p>
      <TryBrief />
    </Panel>
  );
}

/** The look picker: the chosen look large, then every look as a small specimen, searchable, grouped by family. */
function LookPicker({ looks, value }: { looks: LookOption[]; value: string | null }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(!value);
  const current = looks.find((l) => l.id === value);
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = looks.filter((l) => terms.every((t) => `${l.name} ${l.family} ${l.id}`.toLowerCase().includes(t)));
  const choose = (id: string | null) => (haptic("selection"), setPrefs({ look: id }), setOpen(false), setQ(""));
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        {current ? (
          <a href={`/looks/${current.id}`} className="group flex items-center gap-3 rounded-xl bg-s1 p-2 pr-3.5 shadow-[inset_0_0_0_1px_var(--color-line2)]">
            <Tile look={current} bare className="h-12 w-[72px] rounded-lg" />
            <span>
              <span className="block text-[14px] font-semibold">{current.name}</span>
              <span className="flex items-center gap-1 text-[12.5px] text-fg3 group-hover:text-fg2">See the full picture <ArrowUpRight size={12} aria-hidden /></span>
            </span>
          </a>
        ) : (
          <p className="text-[14px] text-fg2">No look set: your agent detects one from each brief, else Minimal.</p>
        )}
        <span className="flex gap-1.5">
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={btn}>{open ? "Close" : current ? "Change" : "Choose a look"}</button>
          {current && <button type="button" onClick={() => choose(null)} className={`${btn} bg-transparent shadow-none text-fg2`}>Clear</button>}
        </span>
      </div>
      {open && (
        <div className="mt-4">
          <label className={field}>
            <Search size={14} className="text-fg3" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${looks.length} looks`} aria-label="Search looks" className={input} />
          </label>
          <ul className="mt-3 grid max-h-[520px] grid-cols-2 gap-2 overflow-y-auto overscroll-contain p-0.5 sm:grid-cols-3 md:grid-cols-4">
            {shown.map((l) => (
              <li key={l.id}>
                <button type="button" aria-pressed={l.id === value} onClick={() => choose(l.id)} className={`press w-full overflow-hidden rounded-xl bg-s1 text-left ${l.id === value ? "shadow-[inset_0_0_0_1.5px_var(--color-fg)]" : "shadow-[inset_0_0_0_1px_var(--color-line2)] hover:shadow-[inset_0_0_0_1px_var(--color-fg3)]"}`}>
                  <Tile look={l} className="h-[72px] w-full" />
                  <span className="flex items-center gap-2 px-2.5 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium">{l.name}</span>
                      <span className="block truncate text-[11.5px] text-fg3">{l.family}</span>
                    </span>
                    {l.id === value && <Check size={14} className="shrink-0" aria-hidden />}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {!shown.length && <p className="mt-3 text-[13px] text-fg2">No look matches “{q}”.</p>}
        </div>
      )}
    </div>
  );
}

/** A look in miniature: its ground, a panel in its surface, radius and material, a line of its type, its accent. */
function Tile({ look: { name, swatch: s }, bare, className = "" }: { look: LookOption; bare?: boolean; className?: string }) {
  return (
    <span aria-hidden className={`grid place-items-center overflow-hidden p-2.5 ${className}`} style={{ background: s.bg, color: s.text }}>
      <span className="flex w-full max-w-[120px] items-center gap-1.5 px-2 py-1.5" style={{ background: s.surface, borderRadius: Math.min(s.radius, 14), ...declarations(s.card) }}>
        {bare ? <i className="h-1.5 flex-1 rounded-full opacity-40" style={{ background: s.text }} /> : <span className="min-w-0 flex-1 truncate text-[11px] leading-tight" style={FONTS[s.font]}>{name}</span>}
        <i className="size-2 shrink-0 rounded-full" style={{ background: s.accent }} />
      </span>
    </span>
  );
}

/** A brief in, the plan text the agent would read out: with the user's taste, or as everyone gets it. */
function TryBrief() {
  const [brief, setBrief] = useState(BRIEFS[0]!);
  const [mine, setMine] = useState(true);
  const [out, setOut] = useState<string>();
  const [busy, setBusy] = useState(false);
  const last = useRef(0); // the newest request wins, so the plan shown always matches the brief and toggle shown
  const run = async (e?: FormEvent, b = brief, m = mine) => {
    e?.preventDefault();
    const n = ++last.current; // even an empty brief cancels the answer still on its way
    if (!b.trim()) return setBusy(false), setOut(undefined);
    setBusy(true);
    if (m) await tasteSaved(); // a choice made just before must be in D1 when the server reads it
    const r = await fetch("/api/try", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ brief: b, mine: m }) }).catch(() => null);
    const j = ((await r?.json().catch(() => null)) ?? {}) as { text?: string; error?: string };
    if (n !== last.current) return;
    setBusy(false);
    if (!r?.ok || !j.text) return void toast.error(j.error ?? "Couldn't reach the server.");
    setOut(j.text);
  };
  return (
    <div>
      <form onSubmit={run} className="flex flex-wrap gap-2">
        <input value={brief} onChange={(e) => (setBrief(e.target.value), e.target.value.trim() || run(undefined, ""))} maxLength={300} aria-label="Brief" className="h-9 min-w-0 flex-[1_1_260px] rounded-[9px] bg-s1 px-3 text-[13.5px] shadow-[inset_0_0_0_1px_var(--color-line2)] outline-none focus-visible:shadow-[inset_0_0_0_1px_rgb(91_124_255/0.6)] focus-visible:outline-none" />
        <Seg label="Whose taste">
          <button type="button" aria-pressed={mine} onClick={() => (setMine(true), (out || busy) && run(undefined, brief, true))}>Mine</button>
          <button type="button" aria-pressed={!mine} onClick={() => (setMine(false), (out || busy) && run(undefined, brief, false))}>Everyone's</button>
        </Seg>
        <button type="submit" disabled={busy} className="press h-9 rounded-[9px] bg-fg px-3.5 text-[13px] font-semibold text-bg disabled:opacity-60">{busy ? "Planning…" : "Plan"}</button>
      </form>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {BRIEFS.map((b) => (
          <button key={b} type="button" onClick={() => (setBrief(b), run(undefined, b))} className="rounded-md px-1.5 py-0.5 text-[12px] text-fg3 hover:bg-s2 hover:text-fg">{b}</button>
        ))}
      </div>
      {out && (
        <pre tabIndex={0} aria-label="Your agent's plan" className="mt-3 max-h-[440px] overflow-auto rounded-xl bg-s1 p-3.5 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-fg2 shadow-[inset_0_0_0_1px_var(--color-line)]">
          {out.split("\n").map((line, i) => (
            // The lines a user's taste changes read brighter: the look and framework, and the notes about hidden items.
            <span key={i} className={/^(look|framework):|^the user /.test(line) ? "text-fg" : undefined}>{line}{"\n"}</span>
          ))}
        </pre>
      )}
    </div>
  );
}

