---
name: verify-tastebase
description: Verify Tastebase recommendations, MCP over HTTP and CLI stdio, JSON endpoints and browser journeys against a freshly built local Worker. Use for changes to the engine, tools, registry, browse UI or signed-in reviews that need reproducible evidence.
---

# Verify Tastebase

Start with [the feature index](features/README.md). The primary surface is the answer an agent receives. The site and JSON endpoints expose the same choices. Select the relevant entry points and record which ones you actually drove.

## Launch

Run from the repo root in Bash or zsh with Node 24+, pnpm, OpenSSL, lsof and timeout. The browser flows need Chrome or `CHROMIUM`. Wait for a live `.t3/setup-running` PID to finish. If dependencies are missing, run `timeout 180 pnpm install --frozen-lockfile`. If setup failed, resolve it first. Check `git status --short` before starting.

In one terminal keep this command in the foreground. Use a non-interactive command session with a generous timeout or a terminal you can interrupt.

```sh
timeout 1200 .cursor/skills/verify-tastebase/verify.mjs launch 16460
```

This runs `pnpm build` and the same entry point as `pnpm serve`. It builds Astro, boots workerd, migrates disposable D1, and seeds KV and Local Tester with an agent key, folders, reviews and Activity enabled. No provider login, production token, cron request or deployment is needed. Share-card generation is skipped. Wait for `ready at http://127.0.0.1:16460` and a successful doctor. Stop with Ctrl+C in that terminal, including on failure.

Use one instance per checkout. The HTTP port and the next port for HTTPS must both be free. A second checkout may use `launch 16462`. Use its doctor URL in browser steps. Different ports alone cannot isolate `site/dist`, `dist/cli.mjs` or `bench-results/local.json` in one checkout. Do not reuse someone else's server, run a second build, or change source during a proof.

## Doctor

In another terminal at the same repo root, run this read-only check before driving or whenever a result looks wrong.

```sh
.cursor/skills/verify-tastebase/verify.mjs doctor
```

Require exit 0. It checks the checkout revision, source and CLI fingerprint, owner PID of both loopback listeners, seeded account with 20 folders and Activity, authenticated pick and nonempty stats. It prints only non-secret metadata. On a mismatch stop. Check the launch terminal and restart your own run. Never guess an owner from the process name or paste the connection file.

## Drive

Follow the selected [feature recipes](features/README.md). In the second terminal create a private evidence directory and define this recorder. Use a different label per command. Each invocation runs in a subshell and returns the original exit status.

```sh
umask 077
mkdir -p "$HOME/.t3/evidence/tastebase-verification"
export PROOF=$(mktemp -d "$HOME/.t3/evidence/tastebase-verification/run-XXXXXX")
export VERIFY=.cursor/skills/verify-tastebase/verify.mjs
printf '%s\n' "$PROOF"
tastebase_record() (
  label=$1
  shift
  printf '%s\n' "$@" > "$PROOF/$label.argv"
  rc=0
  timeout 240 "$@" > "$PROOF/$label.out" 2> "$PROOF/$label.err" || rc=$?
  printf '%s\n' "$rc" > "$PROOF/$label.exit"
  printf '%s exit %s\n' "$label" "$rc"
  exit "$rc"
)
tastebase_record doctor "$VERIFY" doctor
```

For an initial proof run `tastebase_record advice "$VERIFY" advice`. Read `$PROOF/advice.out` and check its final line. For broader smoke coverage use `tastebase_record probe pnpm probe local`. Run `tastebase_record journeys pnpm agent local` on a **separate fresh run** because it changes saved taste and rebuilds the CLI. Repeat doctor after that command. The dev-only sign-up path requires `pnpm dev` and a configured auth provider, as described in [test-tastebase](../../../.agents/skills/test-tastebase/SKILL.md).

## Evidence

- Keep command arguments, stdout, stderr, exit status, revision, action and observed result together. Require the expected outcome for every selected entry point. An exit code alone cannot establish that a named flow ran.
- For browser proof, capture the page URL, accessible names, screenshots before and after the action, and a recording for motion. Use fresh browser state. Check 390, 1440 and a wide width for UI changes. Put the artifacts under `$PROOF`. Inspect for secrets before sharing. Never retain cookies, keys, auth headers or the local descriptor in proof.
- Prove writes from an independent read, reload or new request. Drive public UI and client commands. The seed is setup only. Never drive through internal setters or `/__seed`. Mock only an external dependency at its existing boundary. Synthetic popularity data proves presentation and filtering, not live momentum.
- Verify offline claims by inspecting the actual network destinations or running with network access blocked. Compare files or git refs before and after any dry run. Do not infer what was skipped from a command name. Record a missing precondition or a skipped assertion as unverified.

## Cleanup

Close only your test tabs. Interrupt the foreground launcher with Ctrl+C and wait for it to exit. Its signal handler tears down workerd and removes the connection file. The helper removes its ownership file on exit. After a failed start, check ownership before acting on any leftover file. Never kill by pattern or remove a different run's state.

```sh
test ! -e bench-results/local.json && test ! -e bench-results/verify-tastebase.json
! lsof -nP -iTCP:16460-16461 -sTCP:LISTEN
timeout 90 pnpm typecheck:site
git status --short
test -s "$PROOF/doctor.out" && ls -l "$PROOF"
```

Adjust the port range for a nondefault run. `typecheck:site` resyncs Astro's generated types after the local build. Compare with the initial status and preserve unrelated work. Keep evidence after teardown. Report what ran, what failed or was skipped, and the paths to the proof.

## Helpers

[verify.mjs](verify.mjs) provides `launch [port]`, `doctor`, `advice` and `catalog`. The last two rerun doctor, then use the built CLI via fresh stdio pipes and the Worker via HTTP. They isolate CLI configuration and close both clients. Browser flows use the repo's existing CDP driver. For a single standalone page use `pnpm eval:page` as described in [the evaluation guide](../../../evals/README.md).
