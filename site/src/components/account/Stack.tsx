// The dashboard's home: one row per job, with what the user's agent installs, why, and what it must not touch. A row opens
// on everything else that fits, to use, use on a condition, or rule out. The rows come from the engine the agent asks
// (GET /api/stack), read again after each choice.
import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { haptic } from "../../lib/haptics.ts";
import { loadStack, useAccount, type StackRow } from "../../lib/saved.ts";
import { FW } from "../../lib/kinds.ts";
import { btn, Choice, Lib, Panel, quiet, VERDICTS, type LibNames, type LookNames } from "./ui.tsx";

const ROWS = 12;
const grid = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 sm:grid-cols-[104px_minmax(0,190px)_minmax(0,1fr)_64px_16px]";

export default function Stack({ libs, looks }: { libs: LibNames; looks: LookNames }) {
  const a = useAccount();
  const [rows, setRows] = useState<StackRow[]>();
  const [open, setOpen] = useState<string>();
  const asked = useRef(0); // only the newest answer lands
  // Everything that can move a pick. A reason alone does not, but its row shows it.
  const taste = JSON.stringify([a.reviews.map((r) => [r.id, r.look, r.verdict, r.reason]), a.saved, a.look, a.framework]);
  useEffect(() => {
    const n = ++asked.current;
    const t = setTimeout(() => loadStack().then((r) => n === asked.current && setRows(r), () => n === asked.current && toast.error("Couldn't load your stack. Check your connection.")), rows ? 250 : 0);
    return () => clearTimeout(t);
  }, [taste]);
  return (
    <Panel
      title="Your stack"
      aside={<a href="#look" className={`${quiet} -mr-2 inline-flex items-center`}>{(a.look && looks.get(a.look)) ?? "Any look"}, {a.framework ? FW[a.framework] : "any framework"}</a>}
    >
      {!a.keys.length && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-s1 px-3.5 py-3 shadow-[inset_0_0_0_1px_var(--color-line2)]">
          <p className="text-[13.5px]">No agent is signed in yet, so nothing follows this stack.</p>
          <a href="#agents" className={`${btn} bg-fg text-bg shadow-none`}>Connect an agent</a>
        </div>
      )}
      <div aria-hidden className={`${grid} hidden pb-2 text-[12px] text-fg3 sm:grid`}>
        <span>Job</span><span>Agent uses</span><span>Because</span><span className="text-right">Never</span><span />
      </div>
      <ul className="border-t border-line">
        {rows
          ? rows.map((r) => <Job key={r.label} row={r} libs={libs} looks={looks} open={open === r.label} onToggle={() => (haptic("selection"), setOpen(open === r.label ? undefined : r.label))} />)
          : Array.from({ length: ROWS }, (_, i) => (
              <li key={i} aria-busy="true" className="flex h-[70px] items-center border-b border-line sm:h-[49px]"><span className="h-3 w-40 rounded bg-s2" /></li>
            ))}
      </ul>
    </Panel>
  );
}

function Job({ row, libs, looks, open, onToggle }: { row: StackRow; libs: LibNames; looks: LookNames; open: boolean; onToggle: () => void }) {
  const { reviews, look } = useAccount();
  // A base kit may be styled or bare; either way it is this job.
  const same = (id: string) => { const k = libs[id]?.kind; return k === row.kind || (row.label === "Base kit" && (k === "component-kit" || k === "primitives")); };
  const said = reviews.filter((r) => same(r.id) && (!r.look || r.look === look));
  const never = said.filter((r) => r.verdict === "never");
  const mine = said.some((r) => r.id === row.pick?.id && r.verdict === "use");
  const options = [...(row.pick ? [row.pick] : []), ...row.others];
  const listed = new Set(options.map((o) => o.id));
  const all = [...options, ...VERDICTS.flatMap((v) => said.filter((r) => r.verdict === v.id && !listed.has(r.id))).map((r) => ({ id: r.id, why: "", rising: undefined }))];
  const panel = `job-${row.label.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <li className={`border-b border-line ${open ? "-mx-4 bg-s1 px-4 sm:-mx-3 sm:rounded-xl sm:px-3" : ""}`}>
      <button type="button" aria-expanded={open} aria-controls={panel} onClick={onToggle} className={`${grid} min-h-[70px] w-full py-2 text-left sm:min-h-12`}>
        <span className="text-[13px] text-fg2">{row.label}</span>
        <span className="flex min-w-0 items-center gap-2 max-sm:col-start-1">
          {row.pick ? <Lib id={row.pick.id} libs={libs} /> : <span className="text-[13.5px] text-fg3">Nothing curated</span>}
          {mine && <span className="shrink-0 text-[12px] font-medium text-blue">yours</span>}
        </span>
        <span className="line-clamp-2 text-[13px] text-fg2 max-sm:hidden">{row.pick?.why ?? (row.kits.length ? `${row.kits.map((k) => libs[k]?.name ?? k).join(" and ")} ship one` : "Your agent builds it or asks you")}</span>
        <span className="flex items-center justify-end gap-1.5 max-sm:col-start-2 max-sm:row-start-1">
          {never.length > 2 && <span className="text-[12px] text-fg3 tabular-nums" title={never.slice(2).map((r) => r.name).join(", ")}>+{never.length - 2}</span>}
          {never.slice(0, 2).map((r) => (
            <img key={r.id} src={`/marks/${r.id}.png`} alt={`Never ${r.name}`} title={`Never ${r.name}`} width={16} height={16} className="size-4 rounded opacity-50 grayscale" />
          ))}
        </span>
        <ChevronDown size={15} aria-hidden className={`text-fg3 transition-transform duration-200 ease-[var(--ease-out)] max-sm:col-start-2 max-sm:row-start-2 max-sm:justify-self-end ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <ul id={panel} className="pb-2 max-sm:divide-y max-sm:divide-line">
          {all.map((o) => <Choice key={o.id} id={o.id} why={o.why} rising={o.rising} libs={libs} looks={looks} />)}
          {!all.length && <li className="pb-2 text-[13px] text-fg2">Nothing we list runs on your framework for this job yet.</li>}
        </ul>
      )}
    </li>
  );
}
