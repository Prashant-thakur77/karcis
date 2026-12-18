#!/usr/bin/env bash
# Runs the remaining measurement campaigns in order, probing the payer lockout between them.
# Usage: measure/run-rest.sh   (logs to .data/run-rest.log)
set -u
cd "$(dirname "$0")/.."
probe() { npx tsx measure/m5-lockout.ts 2>&1 | tail -1; }
regen() { KARCIS_GOSSIP_MS=$1 npx tsx scripts/node-config.ts >/dev/null; bash scripts/nodes.sh restart; sleep 45; }
step() { echo "== $(date -u +%H:%M:%S) $*"; }

step probe; probe
step "M4 at 20 s gossip"; regen 20000
KARCIS_GOSSIP_MS=20000 KARCIS_PAYERS=motorist-2 npx tsx measure/m45.ts gossip20s 9 2>&1 | tail -12
regen 1000
step "restore rates"; npx tsx scripts/dev/restore-rates.ts; sleep 5
step probe; probe
export KARCIS_PAYERS=${KARCIS_PAYERS:-motorist-2}
for m in m6 m7 m10 m9; do step "$m"; npx tsx measure/m6789.ts $m 2>&1 | tail -4; done
step probe; probe
step "M1 repeat"; npx tsx measure/m1.ts repeat 300 2>&1 | tail -3
step probe; probe
step "M8 soak"; npx tsx measure/m6789.ts m8 soak30 30 2>&1 | tail -3
step probe; probe
step "report"; npx tsx measure/report.ts 2>&1 | tail -5
step done
