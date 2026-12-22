// The dashboard's Settings tab: the agents signed in with a key, asking for a library to be listed, and the user's data.
import { Download, Link2 } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { haptic } from "../../lib/haptics.ts";
import { askSignIn, deleteAccount, loadActivity, loadRequests, makeAgentKey, revokeAgentKey, sendRequest, settleRequest, signOut, useAccount, type AgentKey, type ListedRequest, type SiteRequest } from "../../lib/saved.ts";
import { CopyButton } from "../fx.tsx";
import { Seg } from "../Seg.tsx";
import { btn, danger, date, field, input, Panel, Row, Rows, Undo } from "./ui.tsx";

/** One part of Settings; `id` is the hash that opens the tab at it. */
function Section({ id, title, lead, children }: { id: string; title: string; lead?: string; children: ReactNode }) {
  return (
    <section data-section={id} aria-label={title} className="scroll-mt-20 border-t border-line py-6 first:border-0 first:pt-0">
      <h3 className="text-[14px] font-semibold">{title}</h3>
      {lead && <p className="mt-0.5 max-w-[62ch] text-[13px] text-fg2">{lead}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

export default function Settings({ at }: { at: string }) {
  const a = useAccount();
  // #requests and #data open the tab at that part; the first part needs no scroll.
  useEffect(() => void (at !== "agents" && document.querySelector(`[data-section="${at}"]`)?.scrollIntoView({ block: "start" })), [at]);
  return (
    <Panel title="Settings">
      <Section id="agents" title="Your agents" lead="Signed in, an agent follows your stack and look in every project.">
        <KeyPanel keys={a.keys} />
      </Section>
      <Requests admin={a.admin} />
      <Section id="data" title="Your data">
        <Rows>
          <Row title="Download everything" sub="Stack, reviews, activity, look, folders and requests, as JSON">
            <button type="button" onClick={() => void download(a)} className={btn}><Download size={14} aria-hidden /> Download</button>
          </Row>
          <Row title="Retake the taste cards" sub="Six looks, then libraries that fit the ones you like">
            <button type="button" onClick={() => dispatchEvent(new Event("tb:survey"))} className={btn}>Start</button>
          </Row>
          <Row title="Sign out" sub="On this device. Your agents stay signed in.">
            <button type="button" onClick={() => signOut()} className={btn}>Sign out</button>
          </Row>
          <Row title="Delete account" sub="Your agents, reviews, activity, folders and requests go. Shared folder links stop working.">
            <DeleteAccount />
          </Row>
        </Rows>
      </Section>
    </Panel>
  );
}

const CLIENTS = ["Terminal", "Claude Code", "Cursor", "Codex", "VS Code"] as const;
type Client = (typeof CLIENTS)[number];

/** Setup for one client with the key in it. Shown only right after making a key, the one time the browser has it. */
function setup(client: Client, key: string) {
  const url = `${location.origin}/mcp`;
  const header = `Bearer ${key}`;
  const json = (v: unknown) => JSON.stringify(v, null, 2);
  switch (client) {
    case "Terminal":
      return `npx -y tastebase@latest login --token ${key}`;
    case "Claude Code":
      return `claude mcp add --transport http tastebase ${url} --header "Authorization: ${header}"`;
    case "Cursor":
      return `// .cursor/mcp.json\n${json({ mcpServers: { tastebase: { url, headers: { Authorization: header } } } })}`;
    case "Codex":
      return `# ~/.codex/config.toml\n[mcp_servers.tastebase]\nurl = "${url}"\nhttp_headers = { "Authorization" = "${header}" }`;
    case "VS Code":
      return `// .vscode/mcp.json\n${json({ servers: { tastebase: { type: "http", url, headers: { Authorization: header } } } })}`;
  }
}

// The key just made, and one on its way, kept while this tab keeps the site's code (soft navigations included), so
// leaving the tab before or after it arrives never loses it.
let made: string | undefined;
let making: Promise<string | undefined> | undefined;

function KeyPanel({ keys }: { keys: AgentKey[] }) {
  const [fresh, setFresh] = useState(made);
  const [busy, setBusy] = useState(!!making);
  useEffect(() => void making?.then((k) => (setFresh(k), setBusy(false))), []);
  const [client, setClient] = useState<Client>("Terminal");
  const [sure, setSure] = useState<string>(); // signing an agent out asks once: it has no undo
  const make = async () => {
    setBusy(true);
    making ??= makeAgentKey().then((k) => ((made = k ?? made), (making = undefined), made));
    setFresh(await making), setBusy(false);
  };
  const ask = `set up tastebase and sign me in: ${location.origin}/llms.txt`;
  // Shown only while it is one of this account's keys: the tab-wide copy never shows another account's key (signed in
  // elsewhere meanwhile), nor one signed out since.
  const shown = fresh && keys.some((k) => fresh.endsWith(k.last4)) ? fresh : undefined;
  return (
    <div>
      <div className="rounded-xl bg-s1 p-3 shadow-[inset_0_0_0_1px_var(--color-line2)]">
        <p className="text-[13px] font-semibold">In your agent's chat, send</p>
        <div className="mt-2 flex items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded-lg bg-s3 px-2.5 py-2 font-mono text-[12px]">{ask}</code>
          <CopyButton value={ask} quiet />
        </div>
        <p className="mt-2 text-[12.5px] text-fg3">
          Your agent opens a page here for you to approve. Or in a terminal: <code className="font-mono text-[12px] text-fg2">npx -y tastebase@latest login</code>
        </p>
      </div>
      {keys.length > 0 && (
        <ul className="mt-3 divide-y divide-line rounded-xl shadow-[inset_0_0_0_1px_var(--color-line2)]">
          {keys.map((k) => (
            <Row key={k.id} title={k.name} sub={`tb_sk_…${k.last4} · ${date(k.createdAt)}`}>
              {sure === k.id ? (
                <button type="button" onClick={() => void revokeAgentKey(k.id).then((ok) => ok && made?.endsWith(k.last4) && ((made = undefined), setFresh(undefined)))} className={`${btn} ${danger}`}>Sign out for good</button>
              ) : (
                <Undo onClick={() => setSure(k.id)}>Sign out</Undo>
              )}
            </Row>
          ))}
        </ul>
      )}
      <div className="mt-3 flex items-center justify-between gap-3">
        <p className="text-[12.5px] text-fg3">Each agent signs in with its own key. Signing one out stops only that one.</p>
        <button type="button" disabled={busy} onClick={make} className={btn}>{busy ? "Making…" : "Make a key"}</button>
      </div>
      {shown && (
        <div className="mt-3 rounded-xl bg-s1 p-3 shadow-[inset_0_0_0_1px_var(--color-line2)]">
          <p className="text-[13px] font-semibold">Copy it now. We keep only a hash, so it can't be shown again.</p>
          <div className="mt-2.5 flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-lg bg-s3 px-2.5 py-2 font-mono text-[12px]">{shown}</code>
            <CopyButton value={shown} quiet />
          </div>
          <div className="mt-3 flex items-center gap-1 overflow-x-auto [scrollbar-width:none]">
            <Seg label="Client">
              {CLIENTS.map((c) => <button key={c} type="button" aria-pressed={client === c} onClick={() => setClient(c)}>{c}</button>)}
            </Seg>
            <span className="ml-auto"><CopyButton value={setup(client, shown)} quiet /></span>
          </div>
          <pre tabIndex={0} className="mt-2 overflow-x-auto rounded-lg bg-s3 p-2.5 font-mono text-[11.5px] leading-relaxed text-fg2">{setup(client, shown)}</pre>
        </div>
      )}
    </div>
  );
}

function DeleteAccount() {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const go = async () => {
    setBusy(true);
    const r = await deleteAccount();
    if (r === "done") return toast("Account deleted"), location.assign("/");
    setBusy(false);
    setStale(r === "stale");
  };
  // better-auth deletes only from a session made in the last day; signing in again lands back here.
  if (stale)
    return (
      <span className="flex items-center gap-2">
        <span className="text-[12.5px] text-fg2">Sign in again first</span>
        <button type="button" onClick={() => signOut().then(askSignIn)} className={btn}>Sign in again</button>
      </span>
    );
  return sure ? (
    <span className="flex gap-1.5">
      <button type="button" onClick={() => setSure(false)} className={`${btn} bg-transparent text-fg2 shadow-none`}>Keep it</button>
      <button type="button" disabled={busy} onClick={go} className={`${btn} ${danger}`}>{busy ? "Deleting…" : "Delete for good"}</button>
    </span>
  ) : (
    <button type="button" onClick={() => setSure(true)} className={`${btn} ${danger}`}>Delete</button>
  );
}

async function download(a: ReturnType<typeof useAccount>) {
  const [requests, activity] = await Promise.all([loadRequests().then((r) => r.mine, () => undefined), loadActivity().catch(() => undefined)]);
  if (!requests || !activity) toast.error("Part of your data didn't load, so this copy is missing it. Try again for a full one.");
  const data = { name: a.user?.name, look: a.look, framework: a.framework, hearts: a.saved, folders: a.folders, reviews: a.reviews.map(({ id, look, verdict, reason, by, createdAt }) => ({ item: id, look: look || undefined, verdict, reason, by: by || "you", createdAt })), activity, requests };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  Object.assign(document.createElement("a"), { href: url, download: "tastebase-account.json" }).click();
  setTimeout(() => URL.revokeObjectURL(url)); // Safari cancels a download whose URL is revoked in the same task
}

const STATUS: Record<SiteRequest["status"], [string, string]> = {
  open: ["Waiting", "bg-s3 text-fg2"],
  added: ["Added", "bg-green/10 text-green"],
  declined: ["Declined", "bg-[#ff7b7b]/10 text-[#ff7b7b]"],
};

/** Requests to list a site: a link and a note in, your requests with their status, and for an admin the queue. */
function Requests({ admin }: { admin: boolean }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof loadRequests>>>();
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; field?: string }>();
  // Only the newest read may land: an older one (the first load, a settle) answering late must not undo a newer list.
  const asked = useRef(0);
  const reload = () => {
    const n = ++asked.current;
    return loadRequests().then((d) => n === asked.current && setData(d), (e: Error) => toast.error(e.message));
  };
  useEffect(() => void reload(), []);
  const send = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true), setError(undefined);
    const r = await sendRequest(url, note);
    setBusy(false);
    if ("error" in r) return setError({ text: r.request ? `${r.error} It is ${STATUS[r.request.status][0].toLowerCase()}.` : r.error, field: r.field });
    haptic("success"), setUrl(""), setNote("");
    void reload(); // the user's list and, for an admin, the queue: read after the write, so it can't come back stale
  };
  return (
    <Section id="requests" title="Ask for a library" lead="Know a library or design site we should list? Send the link. We try each one by hand.">
      <form onSubmit={send} className="rounded-xl bg-s1 p-3 shadow-[inset_0_0_0_1px_var(--color-line2)]">
        <label className={field}>
          <Link2 size={14} className="shrink-0 text-fg3" aria-hidden />
          <input value={url} onChange={(e) => setUrl(e.target.value)} type="url" required placeholder="https://" aria-label="Link" aria-invalid={error?.field === "url"} aria-describedby={error ? "request-error" : undefined} autoComplete="url" className={input} />
        </label>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={2} placeholder="What is it good for? (optional)" aria-label="Note" className="mt-2 w-full resize-y rounded-[9px] bg-s2 px-2.5 py-2 text-[13.5px] shadow-[inset_0_0_0_1px_var(--color-line)] outline-none placeholder:text-fg3 focus-visible:shadow-[inset_0_0_0_1px_rgb(91_124_255/0.6)] focus-visible:outline-none" />
        <div className="mt-2 flex items-center gap-3">
          {error && <p id="request-error" role="alert" className="min-w-0 flex-1 text-[12.5px] text-[#ff7b7b]">{error.text}</p>}
          <button type="submit" disabled={busy || !url.trim()} className="press ml-auto h-8 max-sm:h-11 rounded-lg bg-fg px-3 text-[13px] font-semibold text-bg disabled:opacity-50">{busy ? "Sending…" : "Send request"}</button>
        </div>
      </form>

      <div className="mt-4">
        {data ? (
          <Rows empty="No requests yet.">
            {data.mine.map((r) => (
              <RequestRow key={r.id} r={r}>
                <span className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[11px] ${STATUS[r.status][1]}`}>{STATUS[r.status][0]}</span>
              </RequestRow>
            ))}
          </Rows>
        ) : (
          <div className="h-12 rounded-xl bg-s1" aria-busy="true" />
        )}
      </div>

      {admin && data?.open && (
        <>
          <h3 className="mt-8 text-[13px] font-semibold">Everyone's waiting requests <span className="font-mono text-[11px] font-normal text-fg3">admin</span></h3>
          <p className="mt-0.5 mb-3 text-[13px] text-fg2">Settling a link settles every request for it. Requesters see the outcome in their list.</p>
          <Rows empty="Nothing waiting.">
            {data.open.map((r) => (
              <RequestRow key={r.id} r={r}>
                <Settle r={r} ids={data.ids ?? []} done={reload} />
              </RequestRow>
            ))}
          </Rows>
        </>
      )}
    </Section>
  );
}

function RequestRow({ r, children }: { r: ListedRequest; children: ReactNode }) {
  const sub = [r.by && `from ${r.by}`, date(r.createdAt), r.note && `“${r.note}”`, r.status === "declined" && r.reason].filter(Boolean).join(" · ");
  return (
    <li className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1.5 px-3.5 py-2">
      <div className="min-w-0 flex-1">
        <a href={r.url} target="_blank" rel="nofollow noopener noreferrer" className="block truncate text-[14px] font-medium hover:underline">{r.host}</a>
        <p title={sub} className="line-clamp-3 text-[12.5px] break-words text-fg3">{sub}</p>
      </div>
      {r.href && <a href={r.href} className="text-[12.5px] font-medium text-fg2 hover:text-fg">See it</a>}
      {children}
    </li>
  );
}

/** An admin's Mark added (with the registry id it became) or Decline (with a reason), for every request for a link. */
function Settle({ r, ids, done }: { r: SiteRequest; ids: string[]; done: () => void }) {
  const [mode, setMode] = useState<"added" | "declined">();
  const list = useId();
  const [value, setValue] = useState("");
  const go = async (e: FormEvent) => {
    e.preventDefault();
    const n = await settleRequest(r.url, mode === "added" ? { status: "added", libId: value.trim() } : { status: "declined", reason: value.trim() });
    if (n !== undefined) toast.success(`Settled ${n} ${n === 1 ? "request" : "requests"}`), done();
  };
  if (!mode)
    return (
      <span className="flex gap-1.5">
        <button type="button" onClick={() => setMode("declined")} className={`${btn} bg-transparent text-fg2 shadow-none`}>Decline</button>
        <button type="button" onClick={() => setMode("added")} className={btn}>Mark added</button>
      </span>
    );
  return (
    <form onSubmit={go} className="flex basis-full gap-1.5 sm:basis-auto">
      <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} list={mode === "added" ? list : undefined} required={mode === "added"} maxLength={200} placeholder={mode === "added" ? "Registry id" : "Reason (optional)"} aria-label={mode === "added" ? "Registry id it was added as" : "Why it was declined"} className="h-8 min-w-0 flex-1 rounded-lg bg-s2 px-2.5 text-[13px] shadow-[inset_0_0_0_1px_var(--color-line)] outline-none focus-visible:shadow-[inset_0_0_0_1px_rgb(91_124_255/0.6)] focus-visible:outline-none sm:w-44" />
      {mode === "added" && <datalist id={list}>{ids.map((id) => <option key={id} value={id} />)}</datalist>}
      <button type="button" onClick={() => (setMode(undefined), setValue(""))} className={`${btn} bg-transparent text-fg2 shadow-none`}>Cancel</button>
      <button type="submit" className={btn}>{mode === "added" ? "Added" : "Decline"}</button>
    </form>
  );
}
