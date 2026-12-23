#!/bin/bash
set -euo pipefail

usage() {
  echo 'Usage: pnpm verify [--quick | --full] [--port 16460]'
}

mode=standard
port=16460
while (( $# )); do
  case "$1" in
    --help) usage; exit 0 ;;
    --quick|--full) [[ $mode = standard ]] || { usage >&2; exit 2; }; mode=${1#--} ;;
    --port) (( $# > 1 )) || { usage >&2; exit 2; }; shift; port=$1 ;;
    *) usage >&2; exit 2 ;;
  esac
  shift
done
if [[ ! $port =~ ^[1-9][0-9]{3,4}$ ]] || (( port <= 1023 || port >= 65535 )); then
  usage >&2
  exit 2
fi
for tool in node pnpm lsof openssl timeout; do
  command -v "$tool" >/dev/null || { echo "Missing $tool" >&2; exit 1; }
done
unset TASTEBASE_KEY TASTEBASE_URL TASTEBASE_OFFLINE RECORD_TIMEOUT
state=bench-results
if [[ -e $state/local.json || -e $state/verify-tastebase.json ]]; then
  echo "This checkout already has a local run. Stop that run first." >&2
  exit 1
fi
if lsof -nP -iTCP:"$port-$((port+1))" -sTCP:LISTEN >/dev/null; then
  echo "Ports $port and $((port+1)) must both be free. Use --port to choose a different pair." >&2
  exit 1
fi

. .cursor/skills/verify-tastebase/record.sh
mkdir -p "$state"
mkdir "$state/verify-running" || { echo "Another verification owns this checkout." >&2; exit 1; }
worker=
built=
stop_worker() {
  [[ -n $worker ]] || return 0
  kill -TERM "$worker" 2>/dev/null || true
  local deadline=$((SECONDS+15))
  while kill -0 "$worker" 2>/dev/null; do
    if (( SECONDS >= deadline )); then
      echo "Worker $worker did not stop. Check its log." >&2
      return 1
    fi
    sleep 0.1
  done
  wait "$worker" || true
  worker=
  [[ ! -e $state/local.json && ! -e $state/verify-tastebase.json ]] || return 1
  ! lsof -nP -iTCP:"$port-$((port+1))" -sTCP:LISTEN >/dev/null
}
finish() {
  local rc=$?
  trap - EXIT
  stop_worker || { echo 'Check the local Worker and its ports.' >&2; rc=1; }
  if [[ -n $built ]]; then
    tastebase_record site-sync pnpm typecheck:site || rc=1
  fi
  rmdir "$state/verify-running" || rc=1
  printf '%s\n' "$rc" > "$PROOF/run.exit"
  if (( rc )); then echo "FAILED. See $PROOF" >&2; else echo "Passed ($mode). Evidence in $PROOF"; fi
  exit "$rc"
}
trap finish EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

start_worker() {
  local label=$1 deadline=$((SECONDS+240))
  echo "Starting $label checks on loopback port $port"
  built=yes
  "$VERIFY" launch "$port" > "$PROOF/$label.log" 2>&1 &
  worker=$!
  until grep -q "ready at http://127.0.0.1:$port" "$PROOF/$label.log" 2>/dev/null; do
    if ! kill -0 "$worker" 2>/dev/null || (( SECONDS >= deadline )); then
      echo "Worker failed to start. See $label.log" >&2
      return 1
    fi
    sleep 0.25
  done
  tastebase_record "$label-ready" "$VERIFY" doctor
}

tastebase_record check pnpm check
stale=$(grep -c '^stale ' "$PROOF/check.out" || true)
if (( stale )); then echo "Warning: $stale stale design comparisons in check.out"; fi
start_worker agent
tastebase_record probe pnpm probe local
tastebase_record advice "$VERIFY" advice
tastebase_record catalog "$VERIFY" catalog
tastebase_record published "$VERIFY" published
tastebase_record journeys node scripts/agent.ts local
tail -4 "$PROOF/journeys.out"
tastebase_record agent-end "$VERIFY" doctor
stop_worker
if [[ $mode != quick ]]; then
  start_worker browser
  tastebase_record flows pnpm flows local
  for flow in "dashboard @390" "dashboard @1440" "signed-in @1440" "sheet-layout @2560"; do
    grep -Fq "ok    $flow " "$PROOF/flows.out" || { echo "Missing $flow" >&2; exit 1; }
  done
  if grep -q '^SKIP ' "$PROOF/flows.out"; then echo 'Incomplete browser coverage.' >&2; exit 1; fi
  tastebase_record browser-end "$VERIFY" doctor --after-flows
  stop_worker
fi
if [[ $mode = full ]]; then
  failures=0
  tastebase_record cpu pnpm cpu --json "$PROOF/cpu.json" || failures=1
  start_worker performance
  RECORD_TIMEOUT=10800 tastebase_record bench pnpm bench local || failures=1
  tastebase_record load pnpm load local || failures=1
  RECORD_TIMEOUT=900 tastebase_record bombadil pnpm bombadil local || failures=1
  exit "$failures"
fi
