#!/bin/sh
umask 077
mkdir -p "$HOME/.t3/evidence/tastebase-verification"
PROOF=$(mktemp -d "$HOME/.t3/evidence/tastebase-verification/run-XXXXXX") || return 1
export PROOF
export VERIFY=.cursor/skills/verify-tastebase/verify.mjs
printf '%s\n' "$PROOF"
tastebase_record() (
  label=$1
  shift
  case "$label" in ''|*[!a-zA-Z0-9_-]*) echo "Use letters, digits, - and _ for the evidence label." >&2; exit 2 ;; esac
  if [ -e "$PROOF/$label.argv" ]; then echo "Choose a fresh evidence label." >&2; exit 2; fi
  printf '%s\n' "$@" > "$PROOF/$label.argv"
  rc=0
  timeout -k 10 "${RECORD_TIMEOUT:-240}" "$@" > "$PROOF/$label.out" 2> "$PROOF/$label.err" || rc=$?
  printf '%s\n' "$rc" > "$PROOF/$label.exit"
  printf '%s exit %s\n' "$label" "$rc"
  exit "$rc"
)
