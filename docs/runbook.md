# Runbook

Everything below runs from the repository root. Secrets and node data live in `.secrets/` (git-ignored); set `KARCIS_DATA` to move them.

## Requirements

- Linux x86_64 (or macOS), Node 22+, pnpm 9+
- fnn v0.10.1: `gh release download v0.10.1 -R nervosnetwork/fiber -p 'fnn_v0.10.1-x86_64-linux-portable.tar.gz'` and unpack to `~/.local/fnn-0.10.1/` (or set `FNN_BIN`)
- Testnet CKB (about 8,000 CKB; see `scripts/fund.ts` for the arithmetic) from https://faucet.nervos.org

## Bring up from nothing

```bash
pnpm install
pnpm keys                                  # one key per role; prints testnet addresses
# send ~10,000 testnet CKB to the "funder" address
npx tsx scripts/node-config.ts             # one config.yml per node
scripts/nodes.sh start                     # 8 fnn nodes, RPC on 127.0.0.1:8300-8307
npx tsx scripts/fund.ts                    # spread CKB to every role
npx tsx scripts/issue-token.ts             # issue tIDR and hand it to the channel funders
npx tsx scripts/open-channels.ts           # open the route, one channel at a time (5-10 min)
npx tsx scripts/phase2.ts                  # prove one Rp2,000 payment splits 800/1,000/200
```

`scripts/bootstrap.sh` runs the funding, token and channel steps in order.

## Run the app

```bash
pnpm --filter @karcis/web build
npx tsx apps/api/src/server.ts             # http://127.0.0.1:8787 (API + web app)
```

## Day to day

| Task | Command |
| --- | --- |
| Node and balance status | `npx tsx scripts/status.ts` |
| Start / stop / restart nodes | `scripts/nodes.sh start\|stop\|restart [role]` |
| Refill the forward channels (cash-out + redeem at fee 0) | `npx tsx scripts/rebalance.ts` |
| Top up demo motorists (mints tIDR, opens a new prepaid channel) | `npx tsx scripts/topup-motorists.ts` |
| Set a split | City console, or `POST /api/city/split {"city":40,"attendant":50,"supervisor":10,"effectiveInSec":0}` |
| Reset the demo split | `POST /api/city/split {"city":50,"attendant":40,"supervisor":10}` |

## Measurements

```bash
npx tsx measure/m1.ts tuning 60            # tuning campaign (not published as the headline)
npx tsx measure/m1.ts heldout 300          # after the code is frozen
npx tsx measure/m1.ts repeat 300           # repeat of the held-out campaign
npx tsx measure/m45.ts gossip1s 30         # fee change + stale-fee guard at 1 s gossip
KARCIS_GOSSIP_MS=20000 npx tsx scripts/node-config.ts && scripts/nodes.sh restart
npx tsx measure/m45.ts gossip20s 10        # same at the default 20 s
npx tsx measure/m6789.ts m6|m7|m8|m9|m10
npx tsx measure/report.ts                  # -> measure/results.json and measure/charts/
npx tsx tools/check-numbers.ts
```

## Backup and restore

fnn keeps its own backups under `<node>/fiber/backups/`. To back up a node, stop it and copy `.secrets/nodes/<role>/` and `.secrets/keys/`; the API database is `.data/karcis.sqlite`. To restore, copy the folders back and start the node; fnn also offers `fnn --restore <backup path>`.

## If a payment fails

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| "no path found" | a forward direction is empty | `scripts/rebalance.ts`; check `status.ts` |
| "max_fee_amount is too low" | stale fee in the payer's graph after a split change | wait a few seconds; the wallet retries |
| invoice stays Open | attendant node down | `scripts/nodes.sh restart attendant-x` |
| channel open "Insufficient cells" | a node is funding two channels at once | open one at a time (the script does) |
