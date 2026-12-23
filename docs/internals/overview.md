# Runtime and privacy boundaries

## Worker limits

A request gets 10 ms of CPU on the free plan. Astro imports a route on its first request,
so module initialization can consume that budget. Worker startup gets its own one-second
CPU budget but forbids I/O, timers, and randomness. The MCP HTTP transport draws a random
request ID, so warm up the server in memory.

Each stats update replaces the library objects. A cache keyed by object identity would
lose the parsed registry text every hour. Keep hourly stats out of Git to avoid hourly
deploys. Recording individual picks in KV would exhaust its daily write quota.

Comparing several base kits across every job on the account page consumed the request
budget. Choose the base before planning the full stack. Shared folders leave card rendering
to the browser for the same reason.

## Looks and palettes nobody named

A look settles in this order: the `look` argument, the brief's own style words, the saved
look, the agent's `feel`, then the subject and feeling words in
[mood.ts](../../src/mood.ts). Keep `feel` below the user's own choices because the agent
inferred it. If nothing matches, the plan uses Minimal and says so.

A mood also sets the hue of a generated palette. A look someone chose keeps its designed
colours unless the brief names a colour. Never invent a palette from words that match
nothing. The plan tells the agent how to make one instead. Leave words out of `mood.ts` if
they are also UI terms, such as "library", "memory" or "record".

## Static pages

Link directly to static Markdown files. Choosing the format by `Accept` header or user
agent would send every page view through the Worker. Generate share cards at build time
because Workers cannot run native `sharp`.

Cloudflare redirects directory output to URLs with trailing slashes. That adds a hop to
library links. Pages served with `max-age=0` and no validator can also download twice
if the router cannot reuse prefetched HTML.

Count page loads in the browser. Server logs miss client-side navigation and can count
prefetches as visits. A person who uses two browsers can count as two visitors.
Avoid requesting account data on every anonymous visit to conserve the Worker quota.

Atlas positions are fixed before the browser measures labels. Wrapping can overlap the next
row. Keep inactive panels in templates because hidden panels can still download thumbnails.
The site follows the minimal and technical looks. Use black, white and one accent. Keep feedback under 300 ms. Pause shaders offscreen and under reduced motion. Avoid other continuous repaints.

## Privacy

[Agent usage analytics](../../site/src/pages/terms.astro) may contain only library IDs.
Even when a user enables Activity, keep their questions out of aggregate analytics.

Site request admins may see requester names but never their email addresses. Give private
and missing folders the same response so strangers cannot confirm that a folder exists.

URLs enter browser history and logs. Send agent keys only in the Authorization header.
During CLI login, compare the browser and terminal codes before approval. Keep the
secret that claims the key out of the approval link.

Signed-out CLI queries and project details stay local. Keep `capture` in local Chrome even
when signed in. A hosted browser would share one small quota across callers, and sites
can block automated browsers.

## Development traps

Alchemy resolves relative Worker paths against the wrong directory in dev. Astro looks
for its config in the working directory. The Astro dev server skips the custom Worker
entry, so use the [local cron route](../operations/development.md) to refresh stats.
Share cards and Markdown require a build.

For a [local GitHub OAuth app](../operations/deploy.md#sign-in-providers) on a variable
port, use the loopback IP `127.0.0.1` for the callback and sign in on that host. GitHub
allows port changes for a loopback IP.

When upgrading better-auth, compare its SQLite `getMigrations` output with the current
D1 schema. Add any missing columns in a new migration.

For a morphing heading, check the visible spans. Torph's `TextMorph` keeps a separate
screen reader copy, so `textContent` can report the same word twice.
