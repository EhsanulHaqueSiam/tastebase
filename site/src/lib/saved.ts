import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import type { Provider, SignInWith } from "./auth.ts";
import { CALLBACK, finishSignIn, loadClerk, renew, startSignIn } from "./clerk.ts";
import type { StackRow } from "../../../src/stack.ts";
import type { AccountData, Activity, AgentKey, Folder, Prefs, Review as StoredReview, SiteRequest } from "./auth-data.ts";

export type { Activity, AgentKey, Folder, Prefs, Provider, SiteRequest, StackRow };
export type User = { name: string; image: string | null };
export type Item = { id: string; name: string; href: string };
export type OffLook = Item & { look: string };
export type Review = Item & Omit<StoredReview, "item">;
export type Verdict = Review["verdict"];
type State = { user: User | null; loading: boolean; saved: string[]; folders: Folder[]; reviews: Review[]; keys: AgentKey[]; log: boolean; admin: boolean } & Prefs;

const KEY = "tastebase:saved";
const SIGNED_IN = "tastebase:account";
const LOOK = "tastebase:look";
const EMPTY: State = { user: null, loading: false, saved: [], folders: [], reviews: [], keys: [], log: false, admin: false, look: null, framework: null };
const subs = new Set<() => void>();
let state: State | undefined;

const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string | null) => {
    try {
      v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v);
    } catch {}
  },
};

// Storage can throw (private mode, blocked site data) or hold junk; either way the list starts empty.
function readLocal(): string[] {
  try {
    const v: unknown = JSON.parse(store.get(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

const set = (next: Partial<State>) => ((state = { ...snapshot(), ...next }), subs.forEach((f) => f()));

function snapshot(): State {
  if (state) return state;
  state = { ...EMPTY, saved: readLocal(), look: store.get(LOOK), loading: !!store.get(SIGNED_IN) && location.pathname.replace(/\/$/, "") !== CALLBACK };
  if (state.loading) void loadAccount();
  return state;
}

let tasteWrites = Promise.resolve();
function saveTaste(url: string, body: () => unknown, done?: () => void) {
  tasteWrites = tasteWrites.then(() =>
    api("POST", url, body()).then(
      () => done?.(),
      (e) => (fail(e), void tasteWrites.then(() => loadAccount("recover-taste"))),
    ),
  );
}
let folderWrites: Promise<unknown> = Promise.resolve();
function folderWrite<T>(f: () => Promise<T>) {
  const p = folderWrites.then(f);
  folderWrites = p.catch(() => undefined);
  return p;
}

export const tasteSaved = () => tasteWrites;

let imported = false;

async function loadAccount(mode: "full" | "recover-taste" = "full") {
  const pendingTaste = tasteWrites;
  await Promise.all([pendingTaste, folderWrites]);
  type Me = { signIn?: SignInWith; user: User | null; reviews?: Review[]; admin?: boolean } & Partial<Omit<AccountData, "reviews">>;
  let me = await early<Me>("/api/me").catch(() => undefined);
  // The session cookie lives a minute; only Clerk's script can tell an expired one from a signed-out browser.
  if (me && !me.user && me.signIn && store.get(SIGNED_IN)) {
    const still = await renew(me.signIn.key).catch(() => undefined);
    if (still === undefined) return set({ loading: false });
    if (still) me = await api<Me>("GET", "/api/me").catch(() => undefined);
  }
  if (!me) return set({ loading: false });
  if (mode === "recover-taste" && !snapshot().user) return;
  if (!me.user) return store.set(SIGNED_IN, null), set({ ...EMPTY, saved: readLocal(), look: store.get(LOOK) });
  if (pendingTaste !== tasteWrites && mode === "recover-taste") return void tasteWrites.then(() => loadAccount("recover-taste"));
  const local = readLocal();
  const taste = pendingTaste === tasteWrites ? { saved: [...new Set([...(me.saved ?? []), ...local])], reviews: me.reviews ?? [], look: me.look ?? null, framework: me.framework ?? null } : {};
  if (mode === "recover-taste") return set(taste);
  set({ user: me.user, loading: false, folders: me.folders ?? [], keys: me.keys ?? [], log: !!me.log, admin: !!me.admin, ...taste });
  if (imported) return;
  imported = true;
  const localLook = store.get(LOOK);
  if (localLook && !me.look) set({ look: localLook }), saveTaste("/api/prefs", () => ({ look: snapshot().look, framework: snapshot().framework }), () => store.set(LOOK, null));
  else store.set(LOOK, null);
  if (local.length) saveTaste("/api/saved", () => ({ merge: local }), () => store.set(KEY, null));
}

export const refreshAccount = () => (snapshot().user ? loadAccount() : Promise.resolve());

function subscribe(cb: () => void) {
  const onStorage = (e: StorageEvent) => e.key === KEY && !snapshot().user && set({ saved: readLocal() });
  subs.add(cb);
  addEventListener("storage", onStorage);
  return () => (subs.delete(cb), removeEventListener("storage", onStorage));
}

/** A request to one of this account's routes. A 401 while signed in means the cookie ran out: renew it and ask once more. */
export async function send(method: string, url: string, body?: unknown): Promise<Response> {
  const go = () => fetch(url, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const r = await go();
  if (r.status !== 401 || !store.get(SIGNED_IN)) return r;
  const how = await signInWith();
  return how && (await renew(how.key).catch(() => false)) ? go() : r;
}
async function api<T = { ok: true }>(method: string, url: string, body?: unknown): Promise<T> {
  const r = await send(method, url, body);
  const out = (await r.json().catch(() => ({}))) as T & { error?: string; message?: string };
  if (!r.ok) throw new Error(out.error ?? out.message ?? (r.status === 404 ? "Sign-in is not set up here." : `Request failed (${r.status}).`));
  return out;
}
function early<T>(url: string) {
  const sent = (globalThis as { __early?: Record<string, Promise<Response> | undefined> }).__early;
  const first = sent?.[url];
  if (sent) delete sent[url];
  return first ? first.then((r) => (r.ok ? (r.json() as Promise<T>) : api<T>("GET", url)), () => api<T>("GET", url)) : api<T>("GET", url);
}
const fail = (e: unknown) => void toast.error((e as Error).message);

export const useAccount = () => useSyncExternalStore(subscribe, snapshot, () => EMPTY);
export const useSaved = () => useAccount().saved;

export function toggleSaved(id: string) {
  const { user, saved } = snapshot();
  const on = !saved.includes(id);
  set({ saved: on ? [...saved, id] : saved.filter((x) => x !== id) });
  if (!user) return store.set(KEY, JSON.stringify(snapshot().saved));
  if (!on && readLocal().includes(id)) store.set(KEY, JSON.stringify(readLocal().filter((x) => x !== id)));
  saveTaste("/api/saved", () => ({ lib: id, on: snapshot().saved.includes(id) }));
}

export function saveAll(ids: string[]) {
  const { user, saved } = snapshot();
  const add = ids.filter((id) => !saved.includes(id));
  if (!add.length) return;
  set({ saved: [...saved, ...add] });
  if (!user) return store.set(KEY, JSON.stringify(snapshot().saved));
  saveTaste("/api/saved", () => ({ merge: add }));
}

export const reviewOf = (reviews: Review[], id: string, look = "") => reviews.find((r) => r.id === id && r.look === look);
export const useHidden = (id: string) => reviewOf(useAccount().reviews, id)?.verdict === "never";

export function setReview(item: Item, { verdict, look = "", reason = "" }: { verdict: Verdict | null; look?: string; reason?: string }) {
  const { user, reviews } = snapshot();
  if (!user) return askSignIn();
  const rest = reviews.filter((r) => r.id !== item.id || (look && r.look !== look && (r.look || r.verdict !== "never")));
  set({ reviews: verdict ? [{ id: item.id, name: item.name, href: item.href, verdict, look, reason, by: "", createdAt: Date.now() }, ...rest] : rest });
  saveTaste("/api/review", () => {
    const now = reviewOf(snapshot().reviews, item.id, look);
    return { item: item.id, look, verdict: now?.verdict ?? null, reason: now?.reason ?? "" };
  });
}

export const toggleHidden = (item: Item) => setReview(item, { verdict: reviewOf(snapshot().reviews, item.id)?.verdict === "never" ? null : "never" });

export function setPrefs(p: Partial<Prefs>) {
  const { user, look, framework } = snapshot();
  const next = { look, framework, ...p };
  set(next);
  if (!user) return store.set(LOOK, next.look);
  saveTaste("/api/prefs", () => ({ look: snapshot().look, framework: snapshot().framework }), () => store.set(LOOK, null));
}

export const toggleOffLook = ({ look, ...item }: OffLook) => setReview(item, { look, verdict: reviewOf(snapshot().reviews, item.id, look) ? null : "never" });

export const loadStack = () => tasteWrites.then(() => early<StackRow[]>("/api/stack"));
export const loadActivity = () => api<Activity[]>("GET", "/api/activity");
export async function setLog(on: boolean) {
  const ok = !!(await api("POST", "/api/activity", { on }).catch(fail));
  if (ok) set({ log: on });
  return ok;
}

export async function revokeAgentKey(id: string) {
  const ok = !!(await api("DELETE", `/api/agent-key?id=${encodeURIComponent(id)}`).catch(fail));
  if (ok) set({ keys: snapshot().keys.filter((k) => k.id !== id) });
  return ok;
}

export async function deleteAccount(): Promise<"done" | "stale" | "failed"> {
  const res = await send("DELETE", "/api/me").catch(() => undefined);
  const r = res?.ok ? "done" : res?.status === 409 ? "stale" : "failed";
  if (r === "failed") fail(new Error("Couldn't delete your account. Try again."));
  if (r === "done") await signInWith().then((how) => how && loadClerk(how.key)).then((c) => c?.signOut()).catch(() => undefined);
  if (r === "done") store.set(SIGNED_IN, null), set({ ...EMPTY, saved: readLocal() });
  return r;
}

export async function makeAgentKey() {
  const r = await api<{ key: string; entry: AgentKey }>("POST", "/api/agent-key", {}).catch(fail);
  if (r) set({ keys: [...snapshot().keys, r.entry] });
  return r?.key;
}

export const approveLogin = (id: string, name: string) =>
  api<{ account: string }>("POST", "/api/connect", { id, name }).then(({ account }) => ({ account }), (e: Error) => ({ error: e.message }));

let how: Promise<SignInWith | undefined> | undefined;
const signInWith = () => (how ??= fetch("/api/me").then((r) => r.json() as Promise<{ signIn?: SignInWith }>).then((m) => m.signIn, () => ((how = undefined), undefined)));
/** The providers to offer. Asking also starts loading Clerk, so the first press goes straight to the provider. */
export const signInProviders = async (): Promise<Provider[]> => {
  const h = await signInWith();
  if (h) void loadClerk(h.key).catch(() => undefined);
  return h?.providers ?? [];
};

const NEW_HERE = "tastebase:signing-in";
/** Whether this tab came back from a sign-in and has not finished the step after it. A reload keeps the step open. */
export function newHere() {
  try {
    return !!sessionStorage.getItem(NEW_HERE);
  } catch {
    return false;
  }
}
export function settledIn() {
  try {
    sessionStorage.removeItem(NEW_HERE);
  } catch {}
}

/** Marks the page a cancelled or failed sign-in comes back to, next to `error=<code>`. */
export const SIGN_IN_FAILED = "signin=failed";
/** Why the sign-in this page came back from did not finish, once: it also takes the marks out of the URL. */
export function signInProblem(): string | undefined {
  const url = new URL(location.href);
  if (url.searchParams.get("signin") !== "failed") return undefined;
  const cancelled = url.searchParams.get("error") === "access_denied";
  for (const k of ["signin", "error", "error_description"]) url.searchParams.delete(k);
  history.replaceState(history.state, "", url);
  return cancelled ? "You cancelled sign-in. Pick a provider to try again." : "That sign-in didn't finish. Try again.";
}

export async function signIn(provider: Provider) {
  store.set(SIGNED_IN, "1");
  try {
    sessionStorage.setItem(NEW_HERE, "1");
  } catch {}
  try {
    const h = await signInWith();
    if (!h) throw new Error("Sign-in is not set up here.");
    await startSignIn(h, provider, location.pathname + location.search + location.hash);
  } catch (e) {
    store.set(SIGNED_IN, null);
    fail(e);
  }
}
/** Ends a sign-in on the page the provider returns to. Resolves to where to go next. */
export async function completeSignIn() {
  const h = await signInWith();
  const to = h ? await finishSignIn(h.key, SIGN_IN_FAILED) : `/account?${SIGN_IN_FAILED}`;
  // Set again on success: nothing else on this page can know yet whether the sign-in worked.
  store.set(SIGNED_IN, new URL(to, location.origin).searchParams.has("signin") ? null : "1");
  return to;
}

export async function signOut() {
  const h = await signInWith();
  const out = h && (await loadClerk(h.key).then((c) => c.signOut()).then(() => true, (e) => (fail(e), false)));
  if (!out) return;
  store.set(SIGNED_IN, null);
  set({ ...EMPTY, saved: readLocal() });
}

const putFolder = (id: string, f: (x: Folder) => Folder | null) => set({ folders: snapshot().folders.flatMap((x) => (x.id === id ? (f(x) ?? []) : [x])) });

export async function createFolder(name: string, lib?: string) {
  const f = await api<Folder>("POST", "/api/folders", { name, lib }).catch(fail);
  if (f) set({ folders: [...snapshot().folders, f] });
  return f?.id;
}

export function updateFolder(id: string, p: { name?: string; public?: boolean; add?: string; remove?: string }) {
  putFolder(id, (f) => ({
    ...f,
    name: p.name ?? f.name,
    public: p.public ?? f.public,
    libs: p.add ? [...new Set([...f.libs, p.add])] : p.remove ? f.libs.filter((l) => l !== p.remove) : f.libs,
  }));
  return folderWrite(() => api("PATCH", `/api/folders/${id}`, p)).then(
    () => true,
    (e) => (fail(e), void folderWrites.then(() => loadAccount()), false),
  );
}

export function deleteFolder(id: string) {
  putFolder(id, () => null);
  return folderWrite(() => api("DELETE", `/api/folders/${id}`)).then(
    () => true,
    (e) => (fail(e), void folderWrites.then(() => loadAccount()), false),
  );
}

export type ListedRequest = SiteRequest & { href?: string };
export const loadRequests = () => api<{ mine: ListedRequest[]; open?: ListedRequest[]; ids?: string[] }>("GET", "/api/requests");

export async function sendRequest(url: string, note: string): Promise<{ request: SiteRequest } | { error: string; field?: string; request?: SiteRequest }> {
  const r = await send("POST", "/api/requests", { url, note }).catch(() => undefined);
  const out = ((await r?.json().catch(() => ({}))) ?? {}) as { request?: SiteRequest; error?: string; field?: string };
  return r?.ok && out.request ? { request: out.request } : { error: out.error ?? "Couldn't send that. Check your connection.", field: out.field, request: out.request };
}

export const settleRequest = (url: string, s: { status: "added"; libId: string } | { status: "declined"; reason: string }) =>
  api<{ settled: number }>("PATCH", "/api/requests", { url, ...s }).then((r) => r.settled, (e) => (fail(e), undefined));

/** Opens the dialog that connects an agent to the signed-in account. */
export const askConnect = () => dispatchEvent(new Event("tb:connect"));
export const askSignIn = () => dispatchEvent(new Event("tb:signin"));
