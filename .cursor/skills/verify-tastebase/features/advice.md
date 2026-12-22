# Pick a component or plan a page

An agent asks for a single part or a complete brief. It should see suitable choices and usable guidance when installs are forbidden.

## Sub-features

- `advice-pick` finds a bottom sheet for React.
- `advice-plan` preserves the Swiss layout, the local accent and seat selection without adding dependencies.

## How to get to it (user POV)

- Ask a connected agent through the hosted MCP endpoint or the signed-out `tastebase` stdio command.
- Request the same jobs through `/api/pick` and `/api/plan`.

## Driving it with verify.mjs

Preconditions:

- Doctor passes. Use the default anonymous clients. No personal key or account preferences should affect the result.

- **Pick.** Run `tastebase_record advice "$VERIFY" advice`. Find the `pick` arguments in `$PROOF/advice.out`. Both HTTP and stdio should start their replies with `vaul:` and give its install. The JSON result must identify `vaul` first.
- **Plan.** In the same transcript find the full brief starting “A Swiss grid”. Both replies should lead with Swiss, mention the seat map and keyboard access, and limit the playful treatment to a detail. Check for no install commands. JSON must have zero package items and seat guidance. Require `PASS advice` and exit 0.

## Gotchas

The CLI is a stdio MCP server. `tastebase pick` is not a shell subcommand. Compare the decisions and first pick, since the local Worker has synthetic stats and the offline CLI has none. If the seed, registry or bundle is stale, relaunch before interpreting a mismatch.
