# Tastebase

- A merge to `main` deploys production. Deploy or touch a live stage only when asked.
- `.env` may be a symlink shared by every worktree: an edit changes them all. Keep its values out of output and commits.
- Signal only processes you started.
- `pnpm check` is the CI gate. `pnpm verify` drives the built site in Chrome with a throwaway account.
- Take registry facts from the publisher's docs, npm and the repo today, never from memory.
- Read the failing trace before raising a budget or passing `--accept`, and give the reason in the PR.
