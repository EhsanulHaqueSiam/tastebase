---
name: verify-tastebase
description: Prove Tastebase CLI, MCP, JSON, or browser behavior on a disposable local Worker.
---

# Verify Tastebase

## Launch

Use the repo root with Node 24+, pnpm, OpenSSL, lsof and timeout. Browser flows need Chrome or `CHROMIUM`. Wait for worktree setup and check `git status --short`. Install missing dependencies with `timeout 180 pnpm install --frozen-lockfile`.

```sh
timeout 1200 .cursor/skills/verify-tastebase/verify.mjs launch 16460
```

Keep this terminal open. Wait for `ready at http://127.0.0.1:16460`. Use one instance per checkout because builds and the connection file are shared. In a second checkout choose a different free port pair, such as 16462 and 16463. No provider login is required.

## Doctor

In a second terminal at the repo root, use Bash or zsh. Run the read-only doctor again after unexpected results. Stop on a mismatch.

```sh
. .cursor/skills/verify-tastebase/record.sh
tastebase_record doctor "$VERIFY" doctor
```

## Drive

Use the [feature map](features/README.md). Start with `tastebase_record advice "$VERIFY" advice` and read `$PROOF/advice.out`. For smoke coverage run `tastebase_record probe pnpm probe local`. Run `tastebase_record journeys pnpm agent local` only on a separate fresh instance because it writes preferences and rebuilds the CLI. Repeat doctor afterward.

## Evidence

Keep evidence under `$PROOF`. Verify each requested entry point. Record skipped cases and their unmet preconditions. Check writes through an independent read. Never use internal setters or the seed endpoint to prove behavior. Use synthetic data only at external boundaries. Confirm a dry run's actual network and file effects.

Capture browser actions, URLs, accessible names and visible results before and after, including motion where relevant. Omit keys, cookies, auth headers and the local connection file.

## Cleanup

Close your tabs and interrupt only your foreground launcher with Ctrl+C, including on failure. Check both ports and retain the evidence. Adjust the range for a different launch port.

```sh
test ! -e bench-results/local.json && test ! -e bench-results/verify-tastebase.json
! lsof -nP -iTCP:16460-16461 -sTCP:LISTEN
timeout 90 pnpm typecheck:site
git status --short
test -s "$PROOF/doctor.out" && ls -l "$PROOF"
```

## Helpers

Source [record.sh](record.sh) once per run. Use a new label per command. [verify.mjs](verify.mjs) accepts `launch [port]`, `doctor`, `advice` or `catalog`. For sign-up use [development](../../../docs/operations/development.md).
