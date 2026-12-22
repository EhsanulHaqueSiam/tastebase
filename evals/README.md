# Evals

Run an agent evaluation when a wording change could affect which tool an agent calls or how it uses the answer.
Test ranking changes in [engine tests](../src/engine.test.ts).

| Question | Where to check |
| --- | --- |
| Does the agent find the right library and use it? | `mcp-tool-use`, `skill`, and [journeys](journeys/) |
| Does the finished page work and fit the look? | [Paired design review](#review-designs) |
| Can visitors compare the options? | [Site checks](../.cursor/skills/verify-tastebase/SKILL.md) |

## Refresh changed cases

Use `pnpm eval --check` to verify records offline. To refresh them, install the `t3` CLI
and use the local T3 account. New samples spend that account's quota.

T3 runs with normal permissions. Asking the agent to work offline does not isolate it.
Use only synthetic fixtures. T3 retains conversations and the local cache stores traces.

1. Create an empty, dedicated T3 Scratch conversation with the Codex model in
   [shared/t3.ts](shared/t3.ts). With `t3_thread_launch`, set `scratch: true` and a title,
   and omit the message. Never use a personal chat.
2. Run `pnpm eval:setup <thread-id> [more-thread-ids...]` once per checkout.
   For one run, use `--threads id1,id2` instead.
3. Run `pnpm eval`. To isolate a case, use `pnpm eval skill --case pnpm-lockfile`.
4. Run `pnpm check` and include changed records with the code.

Settle scratch threads after their final run. After a timeout, check whether the thread is still working before touching its temporary
project. Resume unfinished cases with an idle thread.

Keep `~/.cache/tastebase-evals/` between runs. Missing traces or a changed verdict can
require new samples even for a grading change. Visual judging can cost money on cached pages.

For a direct Claude Code run, sign in to `claude` and run
`pnpm eval mcp-tool-use skill --claude`. Compare results within the same host and model.

## Investigate a regression

Read the reported trace or design build before editing anything. Check whether the Claude
runner hit its turn cap. Fix the description, skill, or registry entry that led to the error.
Relax a check only if it measured the wrong behavior. Use `--accept` only for a deliberate loss.

## What the checks miss

- T3 exercises the local adapter. Verify host discovery and actual installation separately.
- Agent cases omit live trending stats.
- `usage` checks package imports. Verify props and call signatures separately.
  Run `pnpm eval usage --force` to catch upstream package changes.

## Add a case

Choose [tool use](mcp-tool-use/cases.ts), [skill](skill/cases.ts), or a
[design brief](design/briefs.ts). Use a synthetic `acme` project. Import the text under
test from source.

Record the real mistake or behavior to protect in `source`. Isolate one failure per prompt.
For a regression, show that the case fails before the fix and passes after it. Include
controls where the agent should leave tastebase out.

## Test a page from a fresh agent session

Give independent base and candidate worktrees the same brief, T3 model, and settings.
Keep the expected result out of both prompts. Have each builder open its checkout's skill
and use `node src/cli.ts` over MCP with an empty `XDG_CONFIG_HOME`, `TASTEBASE_KEY` unset,
and `TASTEBASE_OFFLINE=1`. Save tool inputs and responses with the synthetic fixture.

With Chrome installed, check each build against the relevant requirements.

```sh
pnpm eval:page ./dist --require 'button' --require 'input[type="radio"]'
pnpm eval:page ./dist --case minimal --out ./bench-results/review
```

Hide the branch names before comparing screenshots. Keep the brief, revisions, and results together. Check keyboard
use and error recovery by hand. Page checks alone cannot verify which tools the agent used.

## Review designs

Run `pnpm eval design` before a release and after changing `src/registry/aesthetics.ts`.
Sign in to `claude` first. This suite builds agent-written code on your machine without
a sandbox. Use trusted inputs and synthetic fixtures.

1. Run `pnpm eval design --review`. In the generated `review.md`, mark each `pick:` with
   `A`, `B`, or `tie`. Run the command again to compare your blind picks with the judge.
   Review rebuilt pairs again.
2. If agreement is low, revisit the questions in [design/grade.ts](design/grade.ts) before
   interpreting the totals. Track craft scores across runs with the same builder toward the
   9.9 goal. Read `gap` to see which changes would improve the score.
3. Run `pnpm eval design --compare origin/main` and embed the desktop and phone sheets under
   **Before and after** in the PR. Check for missing briefs. Both builds need a cached `dist`.

Screenshots cover the first screen. Let entrances finish before capturing a page manually.
Check full interactions and inspect gradients, images, and canvas loops yourself.
