# Read a library and find trending charts

An agent can check a library's real API and ask which libraries in a category are gaining stars.

## Sub-features

- `catalog-get` retrieves the Vaul entry and its integration notes.
- `catalog-trends` filters weekly gains to charts.

## How to get to it (user POV)

- Use `get` and `trending` in either an HTTP MCP client or the signed-out CLI.
- Read the public counts at `/api/stats`.

## Driving it with verify.mjs

Preconditions:

- Doctor passes and the synthetic stats fixture is present.

- **Read Vaul.** Run `tastebase_record catalog "$VERIFY" catalog`. Inspect the two `get` results for `Vaul (vaul)`, the package command, usage and a reason to avoid it.
- **Filter charts.** In the same file check both `trending` responses for chart ids only, positive gains and observation dates. Require `PASS catalog` and exit 0.
- **Cross-check counts.** Run `tastebase_record stats curl --fail --silent --show-error http://127.0.0.1:16460/api/stats`. Find the leading chart id in `$PROOF/stats.out`. Its `starsWeek` and date must match the displayed result.

## Gotchas

The fixture has weekly estimates. It lacks two measured weeks, so it cannot prove rising, steady or fading classifications. Use the history tests in `pnpm test` for that math. An offline error or an empty chart list fails this journey. The catalog command deliberately sets the CLI feed to this loopback server.
