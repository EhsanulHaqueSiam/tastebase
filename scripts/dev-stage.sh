#!/bin/sh
set -eu
command=$1
shift
for arg do
  case "$arg" in
    --stage|--stage=*) echo 'Use ALCHEMY_STAGE=dev_<name> to select a local stage.' >&2; exit 2 ;;
  esac
done
user=$(printf '%s' "${USER:-${USERNAME:-}}" | LC_ALL=C sed -E 's/[^a-zA-Z0-9_-]+/-/g; s/^-+|-+$//g')
stage=dev_${user:-unknown}
case "${ALCHEMY_STAGE:-}" in
  dev_?*) stage=$ALCHEMY_STAGE ;;
esac
case "$command" in
  dev) cd site; exec alchemy dev -c ../alchemy.run.ts --stage "$stage" "$@" ;;
  destroy) exec alchemy destroy --stage "$stage" "$@" ;;
  *) exit 2 ;;
esac
