#!/usr/bin/env bash
# Start, stop or show the KARCIS fnn nodes (one process per role).
# Usage: scripts/nodes.sh start|stop|status|restart [role...]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DATA="${KARCIS_DATA:-$ROOT/.secrets}"
FNN="${FNN_BIN:-$HOME/.local/fnn-0.10.1/fnn}"
ROLES_ALL=(hub supervisor city attendant-a attendant-b attendant-c motorist-1 motorist-2)
cmd="${1:-status}"; shift || true
ROLES=("${@:-${ROLES_ALL[@]}}")
[ -f "$DATA/fnn-password" ] || (umask 077; head -c 24 /dev/urandom | base64 > "$DATA/fnn-password")
export FIBER_SECRET_KEY_PASSWORD="$(cat "$DATA/fnn-password")"
export RUST_LOG="${RUST_LOG:-info}"

pid_of() { cat "$DATA/nodes/$1/fnn.pid" 2>/dev/null || true; }
alive() { local p; p="$(pid_of "$1")"; [ -n "$p" ] && kill -0 "$p" 2>/dev/null; }

start() {
  local r=$1 d="$DATA/nodes/$1"
  if alive "$r"; then echo "$r already running ($(pid_of "$r"))"; return; fi
  (cd "$d"; nohup "$FNN" -c config.yml -d . >> fnn.log 2>&1 & echo $! > fnn.pid)
  echo "$r started ($(pid_of "$r"))"
}
stop() {
  local r=$1
  if alive "$r"; then kill "$(pid_of "$r")"; echo "$r stopped"; else echo "$r not running"; fi
  rm -f "$DATA/nodes/$r/fnn.pid"
}
for r in "${ROLES[@]}"; do
  case "$cmd" in
    start) start "$r" ;;
    stop) stop "$r" ;;
    restart) stop "$r"; sleep 1; start "$r" ;;
    status) if alive "$r"; then echo "$r up ($(pid_of "$r"))"; else echo "$r down"; fi ;;
    *) echo "unknown command $cmd"; exit 1 ;;
  esac
done
