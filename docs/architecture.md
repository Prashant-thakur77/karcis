# Architecture

Five kinds of node sit on one route, and each party's share is the routing fee its own node charges on the hop it forwards. One payment either pays all three or pays nobody.

```
            one-way prepaid          public, fee 0         public, fee 111,111 ppm      public, fee 1,250,000 ppm
 Motorist ───────────────────▶ Hub ─────────────────▶ Supervisor ─────────────────────▶ City ─────────────────────────▶ Attendant
 pays Rp2,000                  keeps 0                keeps Rp200                        keeps Rp1,000                    receives Rp800
    ▲                                                                                                                      │
    └──────── refill loop: attendant cash-out and city/supervisor redemption flow back to the hub at fee 0 ───────────────┘
```

## Nodes

| Node | Runs as | Channels | Fee it sets |
| --- | --- | --- | --- |
| Motorist | fnn node per demo wallet (hosted in this build) | One-way prepaid tIDR channel to the hub, funded by the motorist | none (payer) |
| Hub (operator / city's bank) | fnn | Public channel to the supervisor; receives motorists' one-way channels | 0 |
| Supervisor | fnn, own key | Public channel to the city | supervisor% / (attendant% + city%) × 1e6 |
| City | fnn, own key | One public channel to each attendant, pre-funded with that attendant's expected takings | city% / attendant% × 1e6, set by the split editor |
| Attendant | fnn per attendant, own key | One inbound channel from the city; auto-accept off | final recipient |
| API | Node 22+ (Fastify, SQLite) on the same machine | Talks to every fnn over localhost | invoices, receipts, split editor, quota mode, liquidity |

All fnn nodes are v0.10.1 on CKB testnet, each with its own CKB key (`scripts/keys.ts`) and its own Fiber identity key. RPC listens on 127.0.0.1 only.

## One payment

1. The motorist scans the vest QR (`/pay?point=SBY-TJN-01`) and picks motorbike or car.
2. `POST /api/scan`: the API reads the live rates on hub → supervisor → city → attendant from its own nodes (`list_channels`), finds the attendant amount that makes the total exactly the tariff (`attendantAmountFor`), and has the attendant's node issue an invoice (`new_invoice`, currency `Fibt`, tIDR type script, 10-minute expiry).
3. The wallet shows the three shares. Before paying it checks that its own graph (`graph_channels`) shows the city's live fee; if not, it shows "split updating" and waits.
4. `POST /api/pay`: the payer's node calls `send_payment` with `max_fee_amount` = tariff − attendant share and `max_fee_rate` = twice the minimum. Never `send_payment_with_router`.
5. Done only when `get_payment` says `Success` and the attendant's `get_invoice` says `Paid`. The API reads `list_channels` on every node before and after and stores the per-hop deltas as the receipt.

## Fee changes

`gossip_store_maintenance_interval_ms` is 1,000 on all KARCIS nodes (default 20,000). A regulation change has an effective time; at that time the API calls `update_channel` on the city's channels (and the supervisor's if its percent changed). Fiber relays a burst of 10 updates per channel direction and then one a minute, so the city console refuses more than 10 updates per channel in 10 minutes.

If a wallet pays with a stale graph anyway:
- fee went **up**: the city hop answers `FeeInsufficient` with its current update and the payer retries at the new fee, inside the same `max_fee_amount`;
- fee went **down**: the stale route's fees exceed `max_fee_amount`, Fiber refuses the route and nothing is charged.

## Liquidity

Money flows one way during the day, so each forward direction must hold a day's flow: hub → supervisor, supervisor → city, city → each attendant. The loop back:
- attendant cash-out: attendant → city → supervisor → hub at fee 0 (bank transfer after it is mocked);
- city and supervisor redemption: city → supervisor → hub and supervisor → hub at fee 0.

Cash-outs go first: they are forwarded by the city and the supervisor, so those hops must still hold the balance (see `measure/common.ts`, `rebalance`). Every token channel locks CKB as cell capacity; M10 reports the total.

## Code map

| Path | What |
| --- | --- |
| `packages/fee-math` | rates, rounding, fee budgets, stale-graph and quota functions; exhaustively tested |
| `packages/fiber-rpc` | typed JSON-RPC client for fnn (hex conversion, timeouts, typed errors, polling) |
| `scripts/` | keys, node configs, node manager, funding, token issuance, channel opening, payment flow, Phase 2 proof |
| `apps/api` | HTTP API and service layer |
| `apps/web` | web app: judge page, stage, motorist wallet, attendant, supervisor, city, operator, receipts |
| `measure/` | measurement harness and report → `measure/results.json` |
| `tools/check-numbers.ts` | fails when README, site or submission text disagree with `results.json` |
