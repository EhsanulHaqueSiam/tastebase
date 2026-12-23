#!/bin/sh
k="${TASTEBASE_KEY:-$(cat "${XDG_CONFIG_HOME:-$HOME/.config}/tastebase/key" 2>/dev/null)}"
if [ -n "$k" ]; then printf '{"Authorization":"Bearer %s"}\n' "$k"; else echo '{}'; fi
