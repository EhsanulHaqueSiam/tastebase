# Tastebase

- Keep secrets private. Worktrees can share `.env`. Stop only PIDs you started.
- Merging to main and `pnpm run deploy` affect production. Never destroy prod. Check [stage and credential requirements](docs/operations/deploy.md) before infrastructure work.
- Wait for worktree setup. Read [development](docs/operations/development.md) before starting services. Keep `.repos/` read-only. Set `DISABLE_TELEMETRY=1` for modern-web-guidance.
- Preserve the [Worker and privacy boundaries](docs/internals/overview.md). Verify registry facts with the [publisher checks](CONTRIBUTING.md).
- Run `pnpm check` before pushing. Use `pnpm verify` for end-to-end checks with disposable accounts. Follow the [evaluation guide](evals/README.md) for stale cases. Inspect failures before accepting any regression. Explain changed picks and budget increases in the PR.
- Use the [verification skill](.cursor/skills/verify-tastebase/SKILL.md) for user paths. Attach before/after screenshots for UI changes, a recording for motion and comparison sheets for paired visual runs. Keep scratch files out of commits.
