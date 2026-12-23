---
name: verify-tastebase
description: Prove Tastebase CLI, MCP, JSON, or browser behavior on a disposable local Worker.
---

# Verify Tastebase

## Run the suite

Run `pnpm verify` at the repo root. Use Node 24+, Bash, pnpm, OpenSSL, lsof, GNU timeout and Chrome or `CHROMIUM`. The command starts its own local Workers. Leave them running and keep the checkout unchanged until it exits.

| Command | Coverage |
| --- | --- |
| `pnpm verify --quick` | Run `pnpm check`, verify the local build, compare CLI, HTTP MCP and JSON results, and replay the agent journeys. |
| `pnpm verify` | Also run browser flows on a fresh account. Check the dashboard at 390px and 1440px, the wide layout at 2560px and the signed-in library actions. |
| `pnpm verify --full` | Also measure CPU, benchmark every page and profile, run the load test and exercise the site with Bombadil. Allow time for three benchmark runs per profile. |

Use `--port 16462` to change the first port. The second port is always the next one. The runner refuses URLs and existing local runs. Browser tests can load third-party library demos. It ignores personal Tastebase keys and needs no model API key.

Read the evidence directory printed at startup. Each step has its command, output, errors and exit status. Check `run.exit` for the overall result. A skipped browser flow fails verification. Stale design comparisons appear as warnings. For fresh agent samples and blind visual comparisons follow the [evaluation guide](../../../evals/README.md).

## Launch a single Worker manually

Use the repo root with Node 24+, pnpm, OpenSSL, lsof and timeout. Browser flows need Chrome or `CHROMIUM`. Wait for worktree setup and check `git status --short`. Install missing dependencies with `timeout 180 pnpm install --frozen-lockfile`.

```sh
timeout 1200 .cursor/skills/verify-tastebase/verify.mjs launch 16460
```

Keep this terminal open. Wait for `ready at http://127.0.0.1:16460`. Use one instance per checkout because builds and the connection file are shared. In a second checkout choose a different free port pair, such as 16462 and 16463. No provider login is required.

## Doctor

In a second terminal at the repo root, use Bash or zsh. Run the read-only doctor again after unexpected results. After the signed-in browser flow, use `doctor --after-flows` to verify the new folder, review and agent key. Stop on a mismatch.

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

Source [record.sh](record.sh) once per run. Use a new label per command. [verify.mjs](verify.mjs) accepts `launch [port]`, `doctor`, `advice`, `catalog` or `published`. For account sign-in use [development](../../../docs/operations/development.md).
