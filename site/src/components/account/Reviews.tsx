// The dashboard's Reviews tab: everything the user has decided about, in three columns. A card changes column by its
// verdict buttons, or by dragging it with a mouse. What holds under one look only sits with Depends.
import { Search } from "lucide-react";
import { useState } from "react";
import { haptic } from "../../lib/haptics.ts";
import { kindMeta } from "../../lib/kinds.ts";
import { setReview, useAccount, type Review, type Verdict } from "../../lib/saved.ts";
import { date, field, input, itemOf, Lib, Panel, quiet, Reason, saying, VerdictControl, VERDICTS, type LibNames, type LookNames } from "./ui.tsx";

const EMPTY: Record<Verdict, string> = { use: "Libraries your agent reaches for first.", depends: "Fine sometimes. Say when.", never: "Your agent never offers these." };
const DRAG = "application/x-tastebase-review";

export default function Reviews({ libs, looks }: { libs: LibNames; looks: LookNames }) {
  const { reviews } = useAccount();
  const [over, setOver] = useState<Verdict>();
  const columnOf = (r: Review): Verdict => (r.look ? "depends" : r.verdict);
  return (
    <Panel title="Reviews" lead="Your agent reads these, reasons included. You can also tell it “never use this” in chat.">
      <Find libs={libs} looks={looks} />
      <div className="mt-5 grid items-start gap-x-3 gap-y-6 md:grid-cols-3">
        {VERDICTS.map((v) => {
          const cards = reviews.filter((r) => columnOf(r) === v.id);
          return (
            <section
              key={v.id}
              aria-label={v.label}
              onDragOver={(e) => e.dataTransfer.types.includes(DRAG) && (e.preventDefault(), setOver(v.id))}
              onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(undefined)}
              onDrop={(e) => {
                setOver(undefined);
                const r = reviews.find((x) => `${x.id} ${x.look}` === e.dataTransfer.getData(DRAG));
                // Only a whole library can be used; a kit part or a resource can only be ruled out.
                if (r && columnOf(r) !== v.id && (v.id === "never" || libs[r.id])) haptic("success"), setReview(r, { verdict: v.id, reason: r.reason });
              }}
              className={`rounded-xl transition-colors duration-150 ${over === v.id ? "bg-s1" : ""}`}
            >
              <h3 className="flex items-center justify-between px-0.5 pb-2 text-[13px] font-semibold">
                {v.label}
                <span className="font-mono text-[11px] font-normal text-fg3 tabular-nums">{cards.length}</span>
              </h3>
              <div aria-hidden className={`mb-2 h-0.5 rounded-full ${v.line}`} />
              {cards.length ? <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">{cards.map((r) => <Card key={`${r.id} ${r.look}`} r={r} libs={libs} looks={looks} />)}</ul> : <p className="px-0.5 py-1 text-[13px] text-fg3">{EMPTY[v.id]}</p>}
            </section>
          );
        })}
      </div>
    </Panel>
  );
}

function Card({ r, libs, looks }: { r: Review; libs: LibNames; looks: LookNames }) {
  const [edit, setEdit] = useState(false);
  const lib = libs[r.id];
  const said = saying(r, looks);
  return (
    <li draggable={!edit} onDragStart={(e) => (e.dataTransfer.setData(DRAG, `${r.id} ${r.look}`), (e.dataTransfer.effectAllowed = "move"))} className={`rounded-xl bg-s1 px-3 py-2.5 shadow-[inset_0_0_0_1px_var(--color-line)] ${edit ? "" : "md:cursor-grab md:active:cursor-grabbing"}`}>
      <div className="flex items-center justify-between gap-2">
        <a href={r.href} draggable={false} className="flex min-w-0 hover:underline">{lib ? <Lib id={r.id} libs={libs} /> : <span className="block truncate text-[13.5px] font-semibold">{r.name}</span>}</a>
        <button type="button" aria-expanded={edit} aria-label={`${edit ? "Close" : "Edit"} the review of ${r.name}`} onClick={() => setEdit(!edit)} className={`${quiet} -mr-2`}>{edit ? "Done" : "Edit"}</button>
      </div>
      {edit ? (
        <div className="mt-2 grid gap-2">
          <span><VerdictControl item={r} onlyNever={!lib} /></span>
          <Reason item={r} review={r} looks={looks} />
        </div>
      ) : (
        said && <p className="mt-1.5 text-[13px] break-words text-fg2">{said}</p>
      )}
      <p className="mt-1.5 flex justify-between gap-2 text-[12px] text-fg3">
        <span className="truncate">{lib ? kindMeta[lib.kind].label : "Part or resource"}</span>
        <span className="shrink-0">{r.by || "You"}, {date(r.createdAt)}</span>
      </p>
    </li>
  );
}

/** A search over every library, to review one the user has not met in their stack. */
function Find({ libs, looks }: { libs: LibNames; looks: LookNames }) {
  const { reviews } = useAccount();
  const [q, setQ] = useState("");
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const found = terms.length ? Object.entries(libs).filter(([id, l]) => terms.every((t) => `${l.name} ${id}`.toLowerCase().includes(t))).slice(0, 6) : [];
  return (
    <div>
      <label className={`${field} max-w-[420px]`}>
        <Search size={14} className="shrink-0 text-fg3" aria-hidden />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Review a library" aria-label="Find a library to review" autoComplete="off" className={input} />
      </label>
      {terms.length > 0 && (
        <ul className="mt-2 divide-y divide-line rounded-xl px-3 shadow-[inset_0_0_0_1px_var(--color-line2)]">
          {found.map(([id]) => {
            const review = reviews.find((r) => r.id === id && !r.look);
            return (
              <li key={id} className="py-2">
                <div className="flex flex-wrap items-center justify-between gap-2"><Lib id={id} libs={libs} /><VerdictControl item={itemOf(libs, id)} /></div>
                {review && <div className="mt-2"><Reason item={review} review={review} looks={looks} /></div>}
              </li>
            );
          })}
          {!found.length && <li className="py-3 text-[13px] text-fg2">No library matches “{q}”.</li>}
        </ul>
      )}
    </div>
  );
}
