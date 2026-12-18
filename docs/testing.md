# Testing

Four layers, from pure maths to real testnet nodes. The first two run anywhere; the last two need the eight fnn nodes from the runbook.

## Unit tests

```bash
pnpm test
```

`packages/fee-math` holds the split maths that every payment depends on. The tests check the rounding Fiber uses for hop fees, the rows of the plan's split table, and an exhaustive sweep: every whole-percent split against every tariff from Rp1.000 to Rp10.000 is either exact to the rupiah or reported as inexact (the city editor refuses inexact splits). They also reproduce the Rp6.250 overcharge a stale graph would cause in a city-first route order and show that the KARCIS order plus `max_fee_amount` blocks it.

`packages/fiber-rpc` tests the JSON-RPC client against a fake server: hex encoding of integers, typed RPC errors, HTTP and network failures, and timeouts.

## Live failure tests

```bash
KARCIS_LIVE=1 pnpm vitest run apps/api/src/live.test.ts
```

These run the API in-process against the real testnet nodes with a fresh in-memory database. They pay from demo wallet 2, so the hosted demo keeps wallet 1. Every case checks the payer's channel balance before and after: on failure nothing is charged, on success exactly the tariff.

| case | expected |
|---|---|
| happy path, car Rp5.000 | paid, receipt exact, payer down by exactly Rp5.000 |
| the same ticket paid twice | second attempt refused with 409, charged once |
| expired ticket | refused with 410, nothing charged |
| unknown ticket | 404 |
| a hop disabled with `update_channel` | fails with a "needs refilling" message, nothing charged |
| the attendant's node stopped | fails cleanly, nothing charged; a new scan gets 503 |
| more than 10 fee updates on one channel in the window | refused with 429 (gossip budget) |
| a split that cannot be paid exactly | refused with 400 |
| a payment left Pending (tab closed) | reconciled to Success from `get_payment` |

Last run on 18 Dec 2026: 9 of 9 passed in about 19 s. The first run of the day found two bugs that are now fixed: a stopped attendant node made the pay call fail with a server error instead of a clean refusal, and a split whose shares did not add up to 100% returned 500 instead of 400.

## Browser end-to-end

```bash
CHROME_PATH=... node e2e/flow.mjs http://127.0.0.1:8787
```

Opens `/stage`, gets a ticket, pays it from the demo wallet, waits for "Paid", opens the public receipt and saves screenshots to `docs/screens/`. It prints the time from the click to the paid screen and any console errors. `e2e/shots.mjs` takes the page screenshots used in the README.

## Measurements

The numbers on the site, in the README and in the quest answers come from `measure/results.json`, written by the scripts in `measure/` from raw runs in `measure/raw/`. `docs/results.md` is generated from it, and `tools/check-numbers.ts` fails if any marked number in the docs disagrees with it.
