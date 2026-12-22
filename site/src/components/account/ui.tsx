// The dashboard's shared pieces: headings, list rows, a library's name, and the verdict control with its reason.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { haptic } from "../../lib/haptics.ts";
import { kindMeta, shot, thumb } from "../../lib/kinds.ts";
import { reviewOf, setReview, useAccount, type Item, type Review, type Verdict } from "../../lib/saved.ts";
import { LibMark } from "../LibMark.tsx";
import type { Kind } from "../../../../src/registry/schema.ts";

/** A library by id: its name and kind. */
export type LibNames = Record<string, { name: string; kind: Kind }>;
export const itemOf = (libs: LibNames, id: string): Item => ({ id, name: libs[id]?.name ?? id, href: `/browse/${id}` });
/** The one everyone else on the page sees: what the user's look is called. */
export type LookNames = ReadonlyMap<string, string>;

export const btn = "press inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-s3 px-3 text-[13px] font-semibold shadow-[inset_0_0_0_1px_var(--color-line2)] disabled:opacity-50 max-sm:h-11";
export const quiet = "press shrink-0 rounded-lg px-2 py-1 text-[13px] font-semibold text-fg2 hover:text-fg max-sm:min-h-11";
export const danger = "text-[#ff7b7b] [[data-theme=light]_&]:text-[#b42318]";
export const field = "flex h-9 items-center gap-2 rounded-[9px] bg-s2 px-2.5 shadow-[inset_0_0_0_1px_var(--color-line)] focus-within:shadow-[inset_0_0_0_1px_var(--color-blue)] max-sm:h-11";
export const input = "min-w-0 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-fg3 focus-visible:outline-none max-sm:text-[16px]";

/** A panel's heading, with what sits at its right end. It carries no id equal to its hash, so opening it never jumps the page. */
export function Panel({ title, lead, aside, children }: { title: string; lead?: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby="panel-title">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id="panel-title" className="text-[17px] font-semibold tracking-[-0.01em]">{title}</h2>
        {aside}
      </div>
      {lead && <p className="mt-0.5 max-w-[62ch] text-[13px] text-fg2">{lead}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export const date = (t: number) => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" });
export const Empty = ({ children }: { children: ReactNode }) => <p className="rounded-xl bg-s1 px-3.5 py-3 text-[13px] text-fg2 shadow-[inset_0_0_0_1px_var(--color-line)]">{children}</p>;

export function Rows({ empty, children }: { empty?: string; children: ReactNode[] | ReactNode }) {
  const none = Array.isArray(children) && children.length === 0;
  if (none) return <Empty>{empty}</Empty>;
  return <ul className="divide-y divide-line rounded-xl shadow-[inset_0_0_0_1px_var(--color-line2)]">{children}</ul>;
}

export function Row({ title, sub, href, thumb: id, children }: { title: string; sub?: string; href?: string; thumb?: string; children: ReactNode }) {
  return (
    <li className="flex min-h-12 items-center gap-3 px-3.5 py-2">
      {id && <img src={thumb(shot(id))} alt="" loading="lazy" className="h-[30px] w-11 shrink-0 rounded-md bg-s3 object-cover object-top" />}
      <div className="min-w-0 flex-1">
        {href ? <a href={href} className="block truncate text-[14px] font-medium hover:underline">{title}</a> : <p className="truncate text-[14px] font-medium">{title}</p>}
        {sub && <p className="truncate text-[12.5px] text-fg3">{sub}</p>}
      </div>
      {children}
    </li>
  );
}

export function Undo({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return <button type="button" onClick={() => (haptic("selection"), onClick())} className={quiet}>{children}</button>;
}

/** A library's mark and name, linked to its page. */
export function Lib({ id, libs, dim }: { id: string; libs: LibNames; dim?: boolean }) {
  const l = libs[id];
  return (
    <span className={`inline-flex min-w-0 items-center gap-2 ${dim ? "opacity-60" : ""}`}>
      {l && <LibMark lib={{ id, ...l }} size={22} />}
      <span className="truncate text-[13.5px] font-semibold">{l?.name ?? id}</span>
    </span>
  );
}

export const VERDICTS: { id: Verdict; label: string; on: string; line: string }[] = [
  { id: "use", label: "Use", on: "bg-green text-bg", line: "bg-green" },
  { id: "depends", label: "Depends", on: "bg-amber text-bg", line: "bg-amber" },
  { id: "never", label: "Never", on: "bg-[#ff7b7b] text-black", line: "bg-[#ff7b7b]" },
];

/** What holds for an item: the user's review everywhere, else its mark under their own look. */
export function useReview(id: string): Review | undefined {
  const { reviews, look } = useAccount();
  return reviewOf(reviews, id) ?? (look ? reviewOf(reviews, id, look) : undefined);
}

/** Use, Depends or Never for one item. Pressing the one that is on forgets it. A resource or a kit part can only be ruled out. */
export function VerdictControl({ item, onlyNever }: { item: Item; onlyNever?: boolean }) {
  const now = useReview(item.id);
  return (
    <div role="group" aria-label={`Verdict on ${item.name}`} className="inline-flex shrink-0 rounded-lg bg-s3 p-0.5">
      {VERDICTS.filter((v) => !onlyNever || v.id === "never").map((v) => {
        const on = now?.verdict === v.id;
        return (
          <button
            key={v.id}
            type="button"
            aria-pressed={on}
            onClick={() => (haptic("selection"), setReview(item, { verdict: on ? null : v.id, look: on ? now.look : "", reason: on ? "" : now?.reason }))}
            className={`press rounded-md px-2 py-1 text-[12px] font-medium max-sm:min-h-10 max-sm:px-3 ${on ? v.on : "text-fg2 hover:text-fg"}`}
          >
            {v.label}
          </button>
        );
      })}
    </div>
  );
}

const QUICK = ["Clashes with my look", "Too heavy", "Hard to theme", "Weak accessibility"];
const ASK: Record<Verdict, string> = { use: "Why you use it (optional)", depends: "Only when…", never: "Why not (optional)" };

/** What a review says, in one line: the look it holds under, then the reason. */
export const saying = (r: Review, looks: LookNames) => [r.look && `Not in ${looks.get(r.look) ?? r.look}`, r.reason].filter(Boolean).join(". ");

/** One library a user can decide about: its name, why it is here, and the verdict. A review reads as a line until they
 *  change it, then its reason is a field. `why`: what the engine says of it. */
export function Choice({ id, libs, looks, why, rising }: { id: string; libs: LibNames; looks: LookNames; why?: string; rising?: number }) {
  const item = itemOf(libs, id);
  const review = useReview(id);
  const [edit, setEdit] = useState(false);
  const said = review && saying(review, looks);
  return (
    <li className="py-1.5" onClickCapture={(e) => (e.target as Element).closest("[data-verdict] button") && setEdit(true)}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 sm:grid-cols-[150px_minmax(0,1fr)_auto_auto]">
        <a href={item.href} className="flex min-w-0 hover:underline"><Lib id={id} libs={libs} dim={review?.verdict === "never"} /></a>
        <span className="min-w-0 text-[13px] text-fg2 max-sm:order-3 max-sm:col-span-2">
          {said ? <span className="text-fg">{said}</span> : why && <span className="line-clamp-2">{why}</span>}
          {review && !edit && <button type="button" onClick={() => setEdit(true)} className={`font-medium text-fg3 hover:text-fg max-sm:min-h-10 ${said ? "ml-2" : why ? "block" : ""}`}>{review.reason ? "Edit" : "Add a reason"}</button>}
        </span>
        <span className="text-[12px] text-green">{rising ? <span title={`+${rising} GitHub stars this week`}>Rising</span> : null}</span>
        <span data-verdict className="max-sm:order-4 max-sm:col-span-2"><VerdictControl item={item} /></span>
      </div>
      {review && edit && <div className="mt-2 sm:pl-[162px]"><Reason item={item} review={review} looks={looks} focus={review.verdict === "depends"} /></div>}
    </li>
  );
}

/** The reason behind a verdict, in the user's words: their agent reads it. A "never" can also hold under their look alone. */
export function Reason({ item, review, looks, focus }: { item: Item; review: Review; looks: LookNames; focus?: boolean }) {
  const { look: mine } = useAccount();
  const [draft, setDraft] = useState(review.reason);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => setDraft(review.reason), [review.reason, review.verdict]);
  useEffect(() => void (focus && box.current?.focus({ preventScroll: true })), [focus, review.verdict]);
  const save = (reason = draft, look = review.look) => {
    if (reason.trim() !== review.reason || look !== review.look) setReview(item, { verdict: review.verdict, look, reason: reason.trim() });
  };
  const only = review.look || mine;
  return (
    <div className="grid gap-2">
      {review.verdict === "never" && !draft && (
        <div className="flex flex-wrap gap-1.5">
          {QUICK.map((q) => (
            <button key={q} type="button" onClick={() => (haptic("selection"), setDraft(q), save(q))} className="press rounded-md bg-s3 px-2 py-1 text-[12px] text-fg2 hover:text-fg max-sm:min-h-10 max-sm:px-3">{q}</button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <label className={`${field} min-w-[200px] flex-1 bg-bg`}>
          <input ref={box} value={draft} maxLength={140} onChange={(e) => setDraft(e.target.value)} onBlur={() => save()} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} placeholder={ASK[review.verdict]} aria-label={`Reason for ${item.name}`} autoComplete="off" className={input} />
        </label>
        {review.verdict === "never" && only && (
          <div className="seg" role="group" aria-label="Where this holds">
            <button type="button" aria-pressed={!review.look} onClick={() => save(draft, "")}>Everywhere</button>
            <button type="button" aria-pressed={!!review.look} onClick={() => save(draft, only)}>Only in {looks.get(only) ?? only}</button>
          </div>
        )}
      </div>
    </div>
  );
}
