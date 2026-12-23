# Local development

## First checkout

T3 worktrees can share the main checkout's `.env` through a symlink. Check before editing it.
For a fresh checkout, run `pnpm install`. If `.env` is missing, copy `.env.example` to `.env`
and set `STATS_GITHUB_TOKEN` to a fine-grained token with read-only access to public repositories.

For a separate Cloudflare account, set `ALCHEMY_PROFILE` in `.env`. Connect the profile once
with `sh scripts/with-env.sh pnpm alchemy profile edit --add Cloudflare`.

## Verify a checkout

Run [`pnpm verify`](../../.cursor/skills/verify-tastebase/SKILL.md) for a disposable production build with a synthetic account. It runs the CI checks, tests the CLI and local Worker, starts a fresh Worker for browser flows and closes both. It needs no provider login. Use `pnpm verify --quick` without Chrome or `pnpm verify --full` to include [performance tests](performance.md).

## Check the local stack

Start `pnpm dev` and use the port it prints in place of 1337. To use a named development stage, set `ALCHEMY_STAGE=dev_<name>` for both launch and cleanup.

```sh
pnpm probe http://localhost:1337
pnpm flows http://localhost:1337
```

Check hero search, switching briefs, the command palette, a library demo and reduced motion after UI changes. See [verification](../../.cursor/skills/verify-tastebase/SKILL.md) for the seeded build. On the development server, the account flow needs the
[development instance's Clerk keys](deploy.md#sign-in). It creates throwaway Clerk users and deletes old ones.

To fill local stats, run `curl "localhost:1337/api/dev/cron?batch=80"`.
The local cron job uses your token to fetch GitHub stats. It also requests npm download counts.

To connect Claude to this checkout, run
`claude mcp add --transport http tastebase-dev http://localhost:1337/mcp`.

Stop the server with Ctrl+C or signal only the PID you started. Confirm the dev stage
before removing its state with `pnpm destroy:dev`.

See [performance and load](performance.md) for browser
and load tests.

## Reference sources

Before changing `alchemy.run.ts`, run `pnpm sync:repos` and read `.repos/alchemy/AGENTS.md`
and the relevant skills in `.repos/alchemy/.agents/skills`. Keep `.repos/` read-only.
Sync can replace the checkout when its pinned version changes.
