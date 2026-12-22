# Architecture

```
src/registry (data) ──> src/engine.ts (pick, plan) ──> src/format.ts (compact text)
        │                       │                              │
        │                       └──> site/src/lib/server.ts ──> /api/plan, /api/pick, prerendered pages
        │                                                      └──> /mcp (hosted)   src/cli.ts (stdio)
        └── src/trending.ts <── cron (hourly) ──> KV `stats:v1` ──> merged in at request time

browser ──> /api/auth/* (better-auth: GitHub, Google, X) ──┐
        ──> /api/me, /api/saved, /api/folders,  ──┴──> D1 (migrations/): user, session, saved, folder,
            /api/review, /api/stack, /api/activity,       review, activity, pref, agent_key
            /api/prefs, /api/agent-key, /api/try,         site_request
            /api/connect, /api/requests
        ──> /f/<id> (SSR, a shared folder)
CLI (`tastebase login`) ──> /api/login ──> D1: device_login, agent_key
```

One Cloudflare Worker (declared in `alchemy.run.ts`) does everything:

- **Pages** (`site/src/pages/*.astro`) are prerendered at build time and served as static assets: no Worker
  CPU per visit. Islands receive small props; live numbers (Hot badges, stars) load from `/api/stats`.
- **`/mcp`** is the same `createServer` as the npx CLI, behind the SDK's web-standard Streamable HTTP
  transport. Stateless: a fresh server per request, JSON responses, nothing to store.
- **`/api/*`** returns JSON for islands (hero search, plan box, ⌘K palette). Same engine as MCP.
- **Accounts** (`site/src/lib/auth.ts`, `auth-data.ts`): better-auth on D1, sign-in with GitHub, Google or X, a session cookie.
  The browser store (`site/src/lib/saved.ts`) holds hearts and folders for every island.
- **`scheduled()`** (`site/src/worker.ts`) refreshes the 24 stalest libraries' stats each hour, and the site's
  30-day page views (`/api/views`).
- **Share cards and Markdown copies** (`site/build.ts`) are written after prerendering: `/og/<path>.jpg` for every
  page's `og:image`, `/<path>.md` for AI crawlers. Each page links its copy as `rel=alternate`.

## Decisions and their reasons

- **Engine is deterministic keyword scoring, no embeddings.** It runs anywhere (Worker, CLI, tests), costs
  nothing, and its reasons are explainable. The calling agent makes the final judgment from the `why` and
  `careful` lines. See [picking.md](picking.md).
- **Stats live in KV, not in git.** They change hourly; committing them would churn the repo and trigger
  deploys. Pages and MCP merge them in at request time; missing stats are fine.
- **Agent uses go to Analytics Engine, not KV.** The hosted MCP server writes one data point per library it hands
  an agent (`get`, and each pick a `plan` or `pick` offers): the id only, never the caller or the query. Writes are
  free and are not subrequests; KV's 1,000 writes a day would not survive one busy hour. The cron reads the 7-day
  totals back with one SQL API call (an Account Analytics Read token minted in `stacks/github.ts`) into the stats blob.
- **Batch of 24 per cron run.** Free-plan Workers allow 50 subrequests per invocation. A batch costs up to
  24 GitHub calls, the batch's scoped npm packages, and one bulk npm call for the unscoped ones.
- **`partOf` entries get no stats.** React's `<ViewTransition>` or GSAP's SplitText point at their parent's
  repo; counting the parent's stars would put them at the top of trending forever.
- **Prerendered pages, live stats from `/api/stats`.** The free plan allows 10ms of CPU per request; an SSR
  render of the home page took ~126ms on a cache miss. Static pages cost nothing, and one cached KV read
  per visitor fills in the live numbers.
- **Signed-out visits never reach the Worker for account data.** Pages stay static; the browser asks `/api/me`
  only when it started a sign-in itself (a localStorage flag), so the free plan's 100k requests a day are spent on
  people who have accounts. Signed out, hearts stay in localStorage; the first sign-in on a device moves them into
  the account and clears them locally.
- **Hearts and folders hold registry ids only.** The API drops any id the registry does not know, which also bounds
  what one account can store; folders are capped at 100 per user. Every write is scoped `where userId = ?`, and a
  folder that is not yours answers 404, never 403, so private ids do not leak.
- **An agent key carries a user's taste into `/mcp`, `/api/plan` and `/api/pick`, nothing else.** A request with a key
  (`tb_sk_…`, one per agent or machine, each signed out on its own; Bearer header only, since a URL lands in logs and
  history; D1 keeps its SHA-256, name and last 4) costs one D1 read. No key, no read: answers stay the same for everyone.
  A wrong key gets a 401, not a quiet fallback.
- **A review is one row: an item, a verdict and a reason** (`review` in D1). "Never" leaves every answer; under one look it
  leaves that look's answers only, which is not a dislike, and its counts across users (`/api/off-look`) are how
  tune-picks learns which look tags are wrong. "Use" leads its own kind of job wherever it fits. "Depends" is offered as
  usual with the user's condition as a `careful` line. Order of say: the brief, then the user's reviews, then the look's
  picks, then the score; so a kit or look the brief names still beats "use". A heart is only a bookmark that wins a close
  call (×1.1), and the saved look and framework stand in only where the call and brief name none. The `taste` tool writes
  through the same key. Use and Depends apply to whole libraries. A review can include a reason of up to 140
  characters. Hide and off-look also work for one kit part (`library/part`, stripped from the kit's parts so plans never
  install it). Free text can still name a ruled-out library (a note's "use sonner"), so such an answer ends by saying so.
- **What agents ask is kept only for users who turn it on** (`pref.log`, off by default), after the answer is sent, at most
  200 a day each, for 30 days (the cron deletes, and reads never return older rows). Turning it off deletes what was
  kept. The counts everyone contributes to (Analytics Engine) still hold library ids alone.
- **`tastebase login` signs a machine in without a key in any config file.** It makes a random secret and opens
  `/connect?id=<its SHA-256>`; the signed-in user checks the short code shown there against the terminal and approves,
  and the CLI's poll (`POST /api/login` with the secret, every 2s for 10 minutes) claims one new key named after the
  machine. Only the secret claims, so the link and code are safe to show; the approval stays marked claimed until it
  expires, so neither a second poll nor a second approval makes another key. Logging in again signs out the key it
  replaces. `--token` saves a key made on `/account` instead. The key goes to `~/.config/tastebase/key`: the Claude Code
  plugin's `headersHelper` (`.claude-plugin/key.sh`) sends it, and `npx tastebase` relays stdio to the hosted `/mcp` with it
  when signed in. Signed out, only `trending` fetches the public `/api/stats` snapshot. The query and project
  stay local. The CLI caches the response for ten minutes. Set `TASTEBASE_OFFLINE=1` to skip that request.
- **`capture` runs only in `npx tastebase`, in the user's own Chrome.** It reads a live page's tokens (colours by
  painted area, fonts by visible text, radius, shadows, spacing, a button, `:root` variables) with one in-page script
  (`src/capture.ts`) and screenshots it. Signed in, the relay answers `capture` locally and adds it to the hosted tool
  list. It is not on the hosted server: Cloudflare's free Browser Rendering allows a few quick actions a minute for
  every caller, its `scrape` came back empty in testing, and bot walls and strict CSPs refuse its browser on many of
  the sites people name as references.
- **Requests to list a site live in D1, and load only when asked.** Signed in, a request (an https link and a note) goes
  to `site_request` with its status, capped in the insert itself (10 waiting, 5 a day; KV's 1,000 writes a day would not
  survive abuse). `/api/requests` answers when Settings opens, never on every page like `/api/me`. An admin
  settles every request for a link at once, as a registry id or with a reason, and sees requesters' names, never their
  emails. Signed out, `/submit` still emails the admin and stores nothing.
- **One OAuth app per provider for every stage.** GitHub's app calls back to `tastebase.design` only (one callback
  host per app), so previews and laptops sign in with Google or X, or a GitHub app of their own.
  Google and X match URIs exactly, so a preview signs in with them only once its URI is registered
  ([deploy.md](../operations/deploy.md#sign-in-providers)). better-auth builds the callback from the request host,
  limited to those hosts (`baseURL.allowedHosts`). Each provider is optional on its own keys and the sign-in sheet
  asks `/api/me` which ones to show; without any (CI's `pnpm check`) `/api/auth/*` answers 404 and the site runs signed out.
- **`/account` is a static shell whose home is the user's stack, computed by the engine their agent asks.** `/api/stack` is
  one real plan for an app that needs every job (`src/stack.ts`), so the page cannot drift from the agent; its base kit is
  settled first, because weighing three kits against eleven jobs cost 10ms of CPU. Tabs are picked by the URL hash: Stack,
  Activity, Reviews, Look, Folders, Settings; all but the first load when opened. Old hashes stay as aliases (the CLI
  prints `/account#key`), and `/folders` is a static page that sends old links to `#folders`. An inline script asks for
  the account and the stack before any bundle loads. Sign-in is a native `<dialog>`, not a sheet. "Try your agent" posts a
  brief to `/api/try`, which runs `planAnswer` with the user's taste: the exact text the `plan` tool returns.
- **Each look has a prerendered page (`/looks/<id>`).** Its specimen, a small screen built from its swatch tokens to
  click and type in, every pick per job with its `useFor`, `avoidWhen` and pairings, and the installs `planJson` gives a
  page in that look, all at build time. Specimens are HTML strings from `site/src/lib/specimens.ts` with their CSS in
  `site/src/specimens.css`, shared with `/looks`.
- **`/f/<id>` renders per request, its cards in the browser** (`client:only`). The server does one D1 read for a
  public folder (for a private one, a session read and a second folder read) and no React render, inside the 10ms CPU budget.
- **Pages stay static assets; the Markdown copies are static too.** Each page links its `.md` copy as
  `rel=alternate`. Content negotiation on `Accept` or the user agent would need every page view to run the Worker
  first (`runWorkerFirst`), which costs a Worker request per view and the static-asset response time, so we do not.
- **Page views go to Analytics Engine from a beacon, not from the Worker.** Client navigations and prefetches never
  reach the Worker as a document request, so the page posts `/api/hit` on each `astro:page-load`. No cookie: the
  browser flags itself as a visitor once per 30 days in localStorage, so "visitors" counts browsers.
- **Share cards are drawn at build time** with satori and sharp in Node (Inter, the screenshot beside the title). Doing
  it per request would blow the 10ms CPU budget, and Workers cannot run sharp.
- **Prefetch is ours (`site/src/lib/prefetch.ts`), not Astro's.** Pages are served `max-age=0` with no validator, so
  the router's fetch on click could not reuse Astro's `<link rel="prefetch">` copy: every prefetched page was
  downloaded twice, and on a phone a tap's mouseenter started the second download alongside the navigation's. Ours
  keeps the HTML in memory and hands it to the router's loader. Mouse hover and focus warm a link; phones warm the
  tab bar's pages after load.
- **Cards use 720px screenshots** (`/shots/720/`, written by `site/build.ts`, made on request by the dev server):
  under half the bytes of the 1200px originals, which stay where a screenshot is shown large.
- **`build.format: "file"`.** Directory output (`motion/index.html`) makes Cloudflare's asset layer redirect
  `/browse/motion` to `/browse/motion/`, an extra hop on every library link.

- **Everything a request needs is loaded and warmed at startup** (`site/src/worker.ts`, `src/warm.ts`). Astro imports each
  route on its first request, so module-level work in a route runs inside that request's 10ms of CPU, not at startup. The
  Worker entry imports the MCP route itself, which brings the registry and better-auth, and then answers one call of each
  kind in memory. Startup has its own limit (1 second of CPU). On a local production copy the first MCP call after a start
  went from 110-516ms to 11-15ms.
- **Engine caches are keyed by the registry's arrays and strings, not by library objects.** Merging stats makes new library
  objects every minute, so a cache keyed by them starts empty again.

## Traps

- Code that runs at Worker startup may not do I/O, set timers or draw random numbers. The MCP SDK's HTTP transport draws a
  random id per request, so `src/warm.ts` talks to the server directly.

- `alchemy dev` resolves relative `rootDir`/`main` against the wrong base, and Astro discovers its config from
  the working directory. Hence the absolute paths in `alchemy.run.ts` and `cd site` in `pnpm dev`.
- `pnpm dev` never builds, so `/og/*.jpg` and `/*.md` exist only in deploys (`/shots/720/` is made on request).
- In dev, Astro's dev server does not load the custom Worker entry, so `scheduled()` never runs locally. The
  dev-only `/api/dev/cron` route calls the same `runStatsRefresh`.
- `Astro.locals.runtime.env` is gone in Astro 6+. Read bindings with `import { env } from "cloudflare:workers"`.
- `pnpm dev` on a port other than 1337: sign in at `http://127.0.0.1:<port>`, not `localhost:<port>`; GitHub only
  accepts other ports on the loopback IP.
- D1 migrations in `migrations/` are applied by Alchemy on deploy (and to the local D1 on `pnpm dev`); add a new
  numbered file, never edit an applied one. `0001_accounts.sql` holds better-auth's tables as its `getMigrations`
  compiles them; regenerate that part when upgrading better-auth adds columns.
- TextMorph renders a hidden copy of its text for screen readers, so `textContent` of a morphing heading
  shows the word twice. Query the visible spans, not `textContent`.
