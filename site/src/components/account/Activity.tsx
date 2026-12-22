// The dashboard's Activity tab: what the user's agents asked and were offered, kept only while the user wants it. An answer
// opens on its picks, each with the verdict control, so a bad pick is fixed where it was seen.
import { ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { haptic } from "../../lib/haptics.ts";
import { loadActivity, setLog, useAccount, type Activity as Answer } from "../../lib/saved.ts";
import { LibMark } from "../LibMark.tsx";
import { btn, Choice, danger, date, Empty, Panel, quiet, type LibNames, type LookNames } from "./ui.tsx";

const DAY = 86_400_000;
const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);
const when = (t: number) => {
  const days = Math.round((midnight(Date.now()) - midnight(t)) / DAY);
  if (!days) return new Date(t).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  return days === 1 ? "Yesterday" : days < 7 ? new Date(t).toLocaleDateString(undefined, { weekday: "short" }) : date(t);
};

export default function Activity({ libs, looks }: { libs: LibNames; looks: LookNames }) {
  const { log, keys } = useAccount();
  const [items, setItems] = useState<Answer[]>();
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false); // turning it off deletes what was kept
  useEffect(() => void (log && loadActivity().then(setItems, () => toast.error("Couldn't load your activity. Check your connection."))), [log]);
  const turn = async (on: boolean) => {
    setBusy(true);
    if (await setLog(on)) setSure(false), setItems(on ? [] : undefined), haptic("success");
    setBusy(false);
  };
  if (!log)
    return (
      <Panel title="Activity" lead="See what your agents ask and what they are offered, and fix a bad pick on the spot.">
        <div className="rounded-xl bg-s1 px-4 py-4 shadow-[inset_0_0_0_1px_var(--color-line2)]">
          <p className="max-w-[58ch] text-[13.5px]">This is off, so we keep nothing your agents ask. Turned on, each question and its picks are kept for 30 days. Only you can see them, and turning it off deletes them.</p>
          <button type="button" disabled={busy} onClick={() => turn(true)} className={`${btn} mt-3 bg-fg text-bg shadow-none`}>{busy ? "Turning on…" : "Keep my activity"}</button>
        </div>
      </Panel>
    );
  return (
    <Panel
      title="Activity"
      aside={
        sure ? (
          <span className="flex gap-1.5">
            <button type="button" onClick={() => setSure(false)} className={quiet}>Keep it</button>
            <button type="button" disabled={busy} onClick={() => turn(false)} className={`${btn} ${danger}`}>Turn off and delete</button>
          </span>
        ) : (
          <button type="button" onClick={() => setSure(true)} className={`${quiet} -mr-2`}>Turn off</button>
        )
      }
    >
      {!items ? <div aria-busy="true" className="h-[62px]" /> : items.length ? <Week items={items} /> : <Empty>{keys.length ? "Nothing yet. Ask your agent to build something, then come back." : <>No agent is signed in yet. <a href="#agents" className="font-semibold text-fg underline underline-offset-4">Connect one</a> to see what it asks.</>}</Empty>}
      {!!items?.length && <ul className="border-t border-line">{items.map((x) => <Entry key={x.id} x={x} libs={libs} looks={looks} />)}</ul>}
    </Panel>
  );
}

function Week({ items }: { items: Answer[] }) {
  const { reviews } = useAccount();
  const today = midnight(Date.now());
  const days = Array.from({ length: 7 }, (_, i) => items.filter((x) => midnight(x.createdAt) === midnight(today - (6 - i) * DAY)).length);
  const week = items.filter((x) => midnight(x.createdAt) >= midnight(today - 6 * DAY));
  const most = Math.max(...days, 1);
  const stats = [
    [week.length, week.length === 1 ? "answer this week" : "answers this week"],
    [week.reduce((n, x) => n + x.picks.length, 0), "picks offered"],
    [reviews.filter((r) => r.verdict === "never" && r.createdAt >= today - 6 * DAY).length, "you ruled out"],
  ] as const;
  return (
    <div className="flex flex-wrap items-end gap-x-7 gap-y-3 pb-4">
      {stats.map(([n, label]) => (
        <p key={label} className="text-[13px] text-fg2"><span className="block text-[22px] leading-tight font-semibold text-fg tabular-nums">{n}</span>{label}</p>
      ))}
      <svg viewBox="0 0 138 36" className="h-9 w-[138px] sm:ml-auto" role="img" aria-label={`Answers a day, oldest first: ${days.join(", ")}`}>
        {days.map((n, i) => {
          const h = Math.max(1.5, (n / most) * 34);
          return <rect key={i} x={i * 20 + 2} y={35 - h} width="13" height={h} rx="2" fill={i === 6 ? "var(--color-blue)" : "var(--color-line2)"} />;
        })}
      </svg>
    </div>
  );
}

function Entry({ x, libs, looks }: { x: Answer; libs: LibNames; looks: LookNames }) {
  const [open, setOpen] = useState(false);
  const { reviews } = useAccount();
  const out = x.picks.filter((id) => reviews.some((r) => r.id === id && r.verdict === "never" && (!r.look || r.look === x.look))).length;
  return (
    <li className={`border-b border-line ${open ? "-mx-4 bg-s1 px-4 sm:-mx-3 sm:rounded-xl sm:px-3" : ""}`}>
      <button type="button" aria-expanded={open} onClick={() => (haptic("selection"), setOpen(!open))} className="grid w-full grid-cols-[minmax(0,1fr)_16px] items-center gap-x-3 gap-y-1.5 py-2.5 text-left sm:grid-cols-[76px_minmax(0,1fr)_auto_84px_16px]">
        <time dateTime={new Date(x.createdAt).toISOString()} className="text-[12.5px] text-fg3 tabular-nums max-sm:col-start-1">{when(x.createdAt)}</time>
        <span className="min-w-0 max-sm:col-start-1">
          <span className={`block text-[13.5px] font-medium break-words ${open ? "" : "line-clamp-2"}`}>{x.ask}</span>
          <span className="block truncate text-[12.5px] text-fg3">{[x.agent, x.look && looks.get(x.look)].filter(Boolean).join(", ")}</span>
        </span>
        <span className="flex gap-1 max-sm:col-start-1">
          {x.picks.slice(0, 6).map((id) => libs[id] && <LibMark key={id} lib={{ id, ...libs[id] }} size={22} />)}
          {x.picks.length > 6 && <span className="self-center text-[12px] text-fg3 tabular-nums">+{x.picks.length - 6}</span>}
        </span>
        <span className={`text-right text-[12.5px] max-sm:hidden ${out ? danger : "text-fg3"}`}>{out ? `${out} ruled out` : x.picks.length ? "" : "No pick"}</span>
        <ChevronDown size={15} aria-hidden className={`text-fg3 transition-transform duration-200 ease-[var(--ease-out)] max-sm:col-start-2 max-sm:row-start-1 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <ul className="pb-3 max-sm:divide-y max-sm:divide-line sm:pl-[88px]">
          {x.picks.map((id) => <Choice key={id} id={id} libs={libs} looks={looks} />)}
          {!x.picks.length && <li className="text-[13px] text-fg2">Nothing we list fits this, and your agent was told so.</li>}
        </ul>
      )}
    </li>
  );
}
