#!/usr/bin/env bash
# Fund every role, issue tIDR, open the channels. Safe to re-run.
set -euo pipefail
cd "$(dirname "$0")/.."
until npx tsx scripts/status.ts 2>/dev/null | grep -E '^funder' | grep -vq ' 0.00 CKB'; do echo "waiting for funder CKB..."; sleep 10; done
npx tsx scripts/fund.ts
npx tsx scripts/issue-token.ts
npx tsx scripts/open-channels.ts
npx tsx scripts/status.ts
