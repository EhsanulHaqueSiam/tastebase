#!/bin/sh
# T3 installs a new worktree's dependencies in the background (scripts/setup-worktree.ts). Waits for that, then runs the command.
root=$(cd "$(dirname "$0")/.." && pwd)
marks=$root/.t3
i=0
while [ -f "$marks/setup-running" ] && kill -0 "$(cat "$marks/setup-running")" 2>/dev/null; do
  [ "$i" -gt 0 ] || echo 'Waiting for worktree setup...' >&2
  i=$((i+1))
  [ "$i" -le "${READY_TRIES:-300}" ] || { echo 'Worktree setup is still running after 5 minutes.' >&2; exit 1; }
  sleep 1
done
if [ -f "$marks/setup-failed" ]; then cat "$marks/setup-failed" >&2; echo 'Run pnpm setup:worktree again.' >&2; exit 1; fi
exec "$@"
