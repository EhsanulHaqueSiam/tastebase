import { useEffect, useState } from "react";
import { haptic } from "../lib/haptics.ts";
import { refreshAccount, useAccount } from "../lib/saved.ts";
import { CopyButton } from "./CopyButton.tsx";

const EVERY_MS = 4000, GIVE_UP_MS = 10 * 60_000; // as long as the agent's own sign-in waits

/** The step after signing in: one line to paste into an agent, and word that it worked. */
export default function ConnectAgent({ onClose }: { onClose: () => void }) {
  const { user, keys } = useAccount();
  const [had] = useState(() => new Set(keys.map((k) => k.id)));
  const [waiting, setWaiting] = useState(true);
  const fresh = keys.find((k) => !had.has(k.id));
  const ask = `Set up tastebase and sign me in: ${location.origin}/llms.txt`;

  useEffect(() => {
    if (fresh) return haptic("success");
    if (!waiting) return;
    const started = Date.now();
    const t = setInterval(() => {
      if (Date.now() - started > GIVE_UP_MS) return setWaiting(false);
      if (document.visibilityState === "visible") void refreshAccount();
    }, EVERY_MS);
    return () => clearInterval(t);
  }, [fresh, waiting]);

  if (fresh)
    return (
      <>
        <h2 id="signin-title" className="mt-2 pr-8 text-[19px] font-semibold tracking-[-0.02em]">{fresh.name} is connected</h2>
        <p className="mt-1 text-[13.5px] text-fg2">Restart your agent once. It then follows your look and your choices in every project.</p>
        <a href="/account#look" onClick={onClose} className="press mt-5 flex h-11 items-center justify-center rounded-xl bg-fg text-[15px] font-semibold text-bg">Choose my look</a>
        <button type="button" onClick={onClose} className="press mt-2 h-11 w-full rounded-xl text-[14px] font-semibold text-fg2 hover:text-fg">Done</button>
      </>
    );
  return (
    <>
      <h2 id="signin-title" className="mt-2 pr-8 text-[19px] font-semibold tracking-[-0.02em]">Connect your agent</h2>
      <p className="mt-1 text-[13.5px] text-fg2">You're signed in as {user?.name}. Paste this into Claude Code, Codex or Cursor, then approve the page it opens.</p>
      <p className="mt-4 rounded-xl bg-bg p-3.5 font-mono text-[12.5px] leading-relaxed break-words shadow-[inset_0_0_0_1px_var(--color-line2)]">{ask}</p>
      <CopyButton value={ask} label="Copy" quiet solid className="mt-2 h-11 w-full justify-center rounded-xl text-[15px]" />
      <p role="status" className="mt-3 flex items-center justify-center gap-2 text-[13px] text-fg2">
        <i className={`size-2 rounded-full ${waiting ? "bg-amber" : "bg-fg3"}`} />
        {waiting ? "Waiting for your agent" : "Stopped waiting."}
        {!waiting && <button type="button" onClick={() => setWaiting(true)} className="font-semibold text-fg underline underline-offset-4">Keep waiting</button>}
      </p>
      <button type="button" onClick={onClose} className="press mt-1 h-10 w-full text-[13.5px] font-medium text-fg2 hover:text-fg">Do this later</button>
    </>
  );
}
