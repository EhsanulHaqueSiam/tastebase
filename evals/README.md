# Evals

The agent cases run real prompts against this checkout and grade the resulting tool calls and files. Use one where a unit test
cannot help: what an agent does with a tool description, a skill rule or a `plan` answer changes with every word.

Each layer catches a different way a person asks for one thing and gets another.

What each of tastebase's purposes (see `AGENTS.md`) is measured by:

| Purpose | Measured by |
| --- | --- |
| The agent knows what goes here, and what goes with it | `engine.test.ts`: briefs, needs, and per look, product briefs that must read as the look and get its own picks. `registry.test.ts`: every library is offered for the jobs it claims. `budget.test.ts`: every `get` answer stays within budget. `mcp-tool-use`: an agent asks the right tool and builds with the answer. |
| No screen looks bad | `skill`: the agent opens the skill and follows the flow. `design`: the page works, is what was asked, uses what was offered, reads as its look, and the judge's craft score out of 10. `usage`: the snippets it copies compile. |
| People can taste before they choose | `registry.test.ts`: every library has a screenshot and an icon. `atlas.test.ts`: every library lands in a look group. The site itself is checked by hand with `.agents/skills/test-tastebase`. |

| Layer | Asks | Costs |
| --- | --- | --- |
| `src/engine.test.ts`, `src/registry/registry.test.ts` | Does this brief, typed the way people type, get the right look and libraries? Is every library still offered for the jobs it claims? | nothing, runs in `pnpm test` |
| `journeys` | How many calls and tokens does a task cost an agent, and is the answer it stops at right? | nothing, runs in `pnpm test`; `pnpm agent` times the same journeys |
| `usage` | Does every entry's `usage` snippet compile against the package it names? | no model; about a minute for the whole registry |
| `mcp-tool-use` | Does an agent with only the MCP server call the right tool, with the right arguments, and build with what it is offered? | T3 account usage for changed cases |
| `skill` | Does an agent that also has `skills/tastebase/SKILL.md` open it and follow its rules? | T3 account usage for changed cases |
| `design` | Is the page better with tastebase than without, is it what was asked for, and does it use the libraries tastebase offered? | see the first run in the PR |

## Test a page from a fresh agent session

Give two independent worktrees the same brief, one on the base and one on the candidate. Use the
same T3 model and settings in both. Have each builder open its checkout’s skill and call its local
`node src/cli.ts` over MCP. Use an empty `XDG_CONFIG_HOME`, unset `TASTEBASE_KEY` and set
`TASTEBASE_OFFLINE=1`. Save the tool inputs and responses alongside each local test fixture.
Use synthetic data. Keep the expected result out of the builder’s prompt.

Run the browser checks on each built directory. Chrome must be installed. No model login is needed.

```sh
pnpm eval:page ./dist --require 'button' --require 'input[type="radio"]'
pnpm eval:page ./dist --case minimal --out ./bench-results/review
```

The command writes desktop, phone and reduced-motion screenshots to a fresh directory. It exits
nonzero for a broken page or missing requirements. The control checks flag likely missing names
and button roles without focus support. Test actual keyboard and error recovery paths separately.
Compare the screenshots blind and keep the brief, revisions and results together. A local page
check leaves the model-specific baselines untouched. It cannot certify a model’s tool use.

## Run the required checks

```sh
pnpm eval --check              # Verify the recorded answers, grades and coverage offline
pnpm check                     # Full CI check, including the same required suites
```

A clean checkout needs neither T3 nor a model login to verify the records. The required suites are
`mcp-tool-use`, `skill` and `usage`. The paired visual builds have their own command, `pnpm eval design`.
Their stale records still produce a warning in CI. For an existing build use `pnpm eval:page` above.

### Refresh changed agent cases through T3

Use dedicated scratch threads on the local T3 server with the Codex provider and the model pinned in
`shared/t3.ts`. The account already connected to T3 supplies the model. There is no API key to copy.
Each case consumes that account's normal usage. The `t3` command must be on PATH.

1. Create an empty Scratch conversation in T3. In T3 Code an agent can use `t3_thread_launch`
   with `scratch: true`, a title and no message. Use the returned thread id. One thread is enough.
   Up to four separate threads can run cases concurrently by default.
2. Run `pnpm eval:setup <thread-id> [more-thread-ids...]` once in this checkout. It verifies each
   id and stores only the ids in the ignored `.t3/tastebase-threads` file. Never use a personal chat.
   For one run, pass `--threads id1,id2` or set `TASTEBASE_T3_THREADS` instead.
3. Run `pnpm eval`. It refreshes changed cases and writes the records. Run `pnpm check` and include
   the new `t3.json` files with the change. Use `pnpm eval skill --case pnpm-lockfile` for a single case.

The runner checks that the thread is idle, then uses `t3 thread send --fresh --wait`. A new provider
session gets the original user request, the local server's instructions and schemas, and a separate
temporary project. A local Node command calls the actual in-memory MCP server. It records tool inputs,
results and whether the project changed before a call. Only the skill suite offers the shipped skill
through the same command. The grader reads the changed files and the final answer as well as the log.
The agent is asked to leave dependency downloads to the build machine. It can import packages and
give install commands. This measures the advice an agent follows through the local adapter. It does
not measure automatic tool discovery in another host or prove that package installation succeeds.

Scratch sessions have normal T3 permissions. They get an offline project and a keyless server, not a
system sandbox. Use synthetic fixtures. Completed runs remove the temporary project. A timeout leaves it in place because the agent can still
be working. The runner retires that thread for the rest of the invocation. T3 retains its
conversation, and the local cache keeps the trace. A busy thread, interrupted run or malformed reply
produces an error. The next run can finish the remaining cases. Use `--jobs 1` for serial runs.

The previous Claude Code suite remains available with `pnpm eval mcp-tool-use skill --claude`.
It and the paired visual judge require a signed-in `claude` CLI. Their records are separate.
`--model` and `--judge` run comparisons. `--force` requests new samples. A recorded regression still
requires a fix or an explicit `--accept` after inspecting the trace.

## What triggers another run

Every eval has two steps. A **sample** is an agent run, kept in `~/.cache/tastebase-evals/<eval>/<model>/` under
its own stamp: a trace for `mcp-tool-use` and `skill`, a built page with its `dist` for `design`. **Grading** reads
kept samples: the checks, and for design the page probe and the judge. The checks and the probe are free; a judge
call on kept screenshots costs about a cent.

T3 records live in `evals/mcp-tool-use/t3.json` and `evals/skill/t3.json`. Other suites use
`baseline.json` in their own directory. Each case has two fingerprints.

- **What the agent read:** its prompt and project, the harness, the skill, the tool schemas and instructions, and
  tastebase's answers to every call any of its samples made. Replaying those calls against your checkout is free.
- **What grading read:** the checks, the registry fields they use to tell libraries apart, and for design the probe,
  the judge and its questions.

When neither moved, the recorded result stands. When only grading moved, the samples the record rests on are graded
again and nothing is drawn. Only when what the agent read moved are new samples drawn, and only that costs agent
runs. So a change to one library re-runs only the cases whose answers mention it; a change to a tool description
re-runs every case; a change to a check costs nothing. If the kept samples are gone (another machine, a cleared
cache), new ones are drawn instead.

A page without tastebase never reads tastebase's text, so it is built once per machine and kept as a fixed
opponent; only a change to the prompt, the starter or the builder model makes new ones.

`pnpm check` runs `pnpm eval mcp-tool-use skill usage --check`, so CI fails while a result is stale or an
unaccepted regression is recorded. CI never calls a model and has no kept samples, so bring results up to date
locally, where a grader change is free. The design eval only warns in `pnpm check`: run it before a release and
after changes to `src/registry/aesthetics.ts`.

`usage` depends on packages as they are published, which no fingerprint here can see. A weekly workflow
(`.github/workflows/usage.yml`) re-runs it with `--force`; it calls no model.

## What counts as a regression

A case fails checks by name. It got worse when it fails a check the recorded result did not, whether the record
was a pass or a known failure. It got better when it stops failing one.

One odd run must not flip a record in either direction. A sample that matches the record settles it at once, which
is the cheap and common case. One that differs is drawn again, and a third time if those two differ; then each
check counts as failing only when most samples failed it. Two different odd failures are not a regression, and
two different odd passes are not a fix.

A record keeps every sample it rests on and every tastebase call any of them made, so a change to an answer any of
them read makes it stale, and a regrade grades all of them. A regrade that moves the verdict is held to the same
rule as a new sample: one more sample is drawn (that one is paid), and the verdict only moves if most agree. A
grading error that is not a missing sample, such as a judge outage, stops the case without drawing anything.

A regression is recorded as one. Running again, even with `--force`, does not re-roll it: it stays `REGRESSED` for
free until the text changes, or until `--accept` records the loss on purpose. The changed record shows it in the PR. A failing first T3 result also blocks CI.
A case recorded as failing without `worse` is a known failure. Those are the to-do list.

## When a case fails

The line names each check that failed and the kept sample under `~/.cache/tastebase-evals/`: for a trace, every
tool call, its result, the final answer and the files written; for design, the build folder with its page,
screenshots and `build.json`. Read it before changing anything. Fix tastebase's text (a
description, the skill, a registry entry), not the case. Loosen a case only when it tested the wrong thing.

The direct Claude Code runner also records attempts to run install commands. The T3 runner checks
imports and the package manager named in the final reply.

## Add a case

Cases are data: `mcp-tool-use/cases.ts`, `skill/cases.ts`, `design/briefs.ts`. A case is a small project, one thing
a user would type, and checks from `shared/checks.ts`.

- A case reproduces a real mistake (`bad`) or protects correct behaviour (`guard`). Name where it came from in `source`.
- Add the case before the fix. It must fail on the old text and pass on the new.
- One rule per case. If the agent can fail it for two reasons, split it or make the prompt remove one.
- Add controls: work tastebase must stay out of. They catch a fix that makes agents call it for everything.
- Import the text under test from source. Never copy a description, a rule or a look into a case.
- "Uses a library" means a source file imports it (comments, strings and READMEs are skipped), or the agent ran the
  command that copies it in, or, where installs are refused, it tried to install it. A feature of a bigger package
  (React's `ViewTransition`) counts by its own import. "Offered" means the pick or an alternative, for the job it
  was offered for. `checks.test.ts` checks every library is recognised from its own `install` and `usage`.
- No user data in cases. Use `acme`.

Engine rows go in `src/engine.test.ts`: a brief or a need and what it must get.

- A row the engine gets wrong today carries `miss: "<why>"`. The test asserts it still fails, so fixing it means
  deleting the `miss`.
- The tests run without stats, but the live server adds up to 1.5 points to a trending library. Each pinned need
  is also run with every rival trending. A pin that only holds on a quiet week carries `sways: "<why>"`.
- The snapshot beside the test records every pick. When a library or a scoring change moves one, the test fails;
  `pnpm test:update` rewrites it, and its diff is the list of picks that moved.

Nothing needs adding for a new library to be covered: `registry.test.ts` checks that every library is offered
(by `pick`, or by a plan as a pick or an alternative) for the jobs in its `useFor`, and `usage` typechecks its
snippet against the package.

## The design eval

Each brief in `design/briefs.ts` is built by the same model in the same Vite + React + Tailwind starter, three times
with tastebase and three times without, and each build with it is judged against its own build without. One page is
too noisy to decide a brief: a single bad build used to. The starter's build typechecks, so a prop or export a library
does not have fails the build, and `pnpm shot` saves desktop and phone screenshots for the agent to read, as an agent
with a browser would. Some briefs name their look, some only imply it through the product, and two name none and are
about reaching for the right library.

Pages are opened in real headless Chrome (`design/browser.ts`, over the DevTools protocol) and shot once their
entrances have played out, so charts, Motion and scroll-in content look as they do for a visitor. Chrome's one-shot
`--screenshot` mode never ran `requestAnimationFrame` or `IntersectionObserver`, and showed such pages empty.

The build with tastebase passes when all of this holds:

- **It asked.** The build with tastebase called it; one that never did is not a tastebase result.
- **It works.** It builds, renders, throws nothing and does not scroll sideways, at 1440px and at 390px. It uses one
  foundation kit; an effects kit or a shadcn add-on on top of it is fine.
- **It is what was asked for.** The content the brief names is on the page at both widths (`has`; an svg or canvas
  must be chart-sized, not an icon; hidden elements do not count), and pressing the control the brief names opens or
  reveals something visible (`click`).
- **It looks like what was asked for.** A judge sees only the screenshots and names the look, or says none.
- **It follows the look's countable rules** (`limits`), and stops looping for a visitor who asked for less motion.
- **It uses what it was offered.** For each kind of library the brief calls for (`needs`), the page uses one
  tastebase offered. A different library for one of those jobs is a fault too.
- **A craft score.** The look judge also scores the page out of 10, and says in a sentence what most keeps it from a
  10 (`gap` in each result's `infos`: the to-do list). It is reported, not gated, and is the number the single-prompt
  goal of 9.9 is read from.
- **The judge does not prefer the build without tastebase.** The pair is shown unlabelled, twice, in both orders;
  a verdict only counts when both orders agree.

A brief's checks are decided by most of its three builds, as in every eval. The totals printed after a run count
every pair, and are the numbers to watch over time. "Works and is as asked" counts the same checks
for both builds; using what tastebase offered and the judge's preference have rows of their own. "Uses the offered
kit" counts the builds that used the base kit tastebase named, of those it named one for.

The craft score is capped by the model that builds the page. The record uses Haiku at low effort to stay cheap, so
read the score as a trend, and use `--model` to see what a stronger builder makes of the same text.

**Show the pages, not only the numbers.** `pnpm eval design --compare <git ref>` puts the ref's recorded page with
tastebase next to this checkout's, desktop and phone, one sheet per brief in `<cache>/design/<model>/compare/`, with
each side's recorded score and verdict. Both are shot again with the current driver. Every PR that ran the design eval
embeds them (`--compare origin/main`); it calls no model.

**Check the judge before you trust it.** `pnpm eval design --review` writes `review.md` in the cache with every
pair, unlabelled. Write your pick after each `pick:`, run it again, and it reports how often the judge agreed with
you. The summary says "not yet checked against a person" until you have. A pick only counts while the judge's
verdict is on the same pair of builds you saw; after a rebuild it is reported as stale. If agreement is low, fix
the judge's questions in `design/grade.ts` before reading anything into its totals; that re-asks the judge about the
kept pages and builds nothing.

## What is not covered

- The paired visual suite drives Claude Code. The T3 runner covers tool use and skill cases. Other hosts may behave differently.
- The agent evals run the server without stats, so they never see trending numbers in an answer.
- Screenshots show the first screen. The probe does not see gradients, images or canvas loops, and it presses one
  control per brief; it does not walk a flow.
- `usage` checks that a snippet's imports compile against the package. It does not check props or call signatures.
- A Claude trace case that hits its turn cap is graded as finished; its note says so, since a check it failed may be the
  cap's doing.
- The design eval is not sandboxed. Its agent may only run `pnpm add`, `pnpm install`, `pnpm build`, `pnpm shot`
  and the shadcn CLI, and inherits no environment variables beyond the ones the CLI and pnpm need, but it writes code and
  that code is built on your machine. The T3 prompts ask for source changes only.
- Tool and skill records identify the pinned T3 model. The separate design records use Haiku at low effort.
  Results from different providers or hosts can differ.
