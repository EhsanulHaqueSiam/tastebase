# Pick a component or plan a page

Check that the agent can choose one component and plan a page without installing new packages.

## What to check

- `advice-pick` finds a bottom sheet for React.
- `advice-plan` preserves the Swiss layout, the local accent and seat selection without adding dependencies.

## User steps

- Ask a connected agent through the hosted MCP endpoint or the signed-out `tastebase` stdio command.
- Request the same jobs through `/api/pick` and `/api/plan`.

## Driving it with verify.mjs

Check that `doctor` passes. Use the default anonymous clients. No personal key or account preferences should affect the result.

- **Pick.** Run `tastebase_record advice "$VERIFY" advice`. Read the CLI and hosted answers alongside the JSON first choice in `$PROOF/advice.out`.
- **Plan.** In the same transcript find the full brief starting "A Swiss grid". Check that the playful treatment stays on the detail. Confirm the advice would let a keyboard user choose an accessible seat.

## What can go wrong

The CLI is a stdio MCP server. `tastebase pick` is not a shell subcommand. Compare the decisions and first pick, since the local Worker has synthetic stats and the offline CLI has none. If the seed, registry or bundle is stale, relaunch before interpreting a mismatch.
