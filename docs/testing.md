# Testing

Five layers, from pure maths to real testnet nodes. Unit, contract and agent tests run anywhere, and CI runs them on every push with the type check, the web build and the number check (`.github/workflows/ci.yml`). The live and browser layers need the eight fnn nodes from the runbook.

## Unit tests

```bash
pnpm test
```

`packages/fee-math` holds the split maths that every payment depends on. The tests check the rounding Fiber uses for hop fees, the rows of the plan's split table, and an exhaustive sweep: every whole-percent split against every tariff from Rp1.000 to Rp10.000 is either exact to the rupiah or reported as inexact (the city editor refuses inexact splits). They also reproduce the Rp6.250 overcharge a stale graph would cause in a city-first route order and show that the KARCIS order plus `max_fee_amount` blocks it.

`packages/fiber-rpc` tests the JSON-RPC client against a fake server: hex encoding of integers, typed RPC errors, HTTP and network failures, and timeouts.

## API contract tests

`apps/api/src/server.test.ts` starts the real Fastify app on an in-memory database with no Fiber node running. The city's ledger and daily totals must carry their header lines, take a WIB date range and refuse a malformed date; a dispute on an unknown payment is a 404 and an unknown reason a 400. A second service on its own database is seeded with two paid payments, one of them refunded: the refunded one must leave the income statement, its digest and the daily totals, an attendant may answer a report once, and only a report about their own payment; and two refunds of the same report at once send one set of legs, while a refund whose legs fail stays partial, still counts as income and can only be retried. Every write route must refuse bad input with a 400 and a readable message before any node is called: a malformed payment hash, an unknown wallet, attendant or parking point, a cash-out of zero, a negative or fractional amount, a split that does not add up to 100%, a fleet ride with no stops or too big a budget. Unknown API paths return a JSON 404 instead of the web page, and the per-route limits answer 429 in JSON, with refused requests counted.

## Agent tests

`apps/api/src/agents.test.ts` checks the fleet agent's quote check (shares must add up to the tariff, the fee cap must be the tariff minus the attendant's share, the attendant's share must match the published split) and the keeper's fair split: shares in proportion to holdings, never more than an attendant holds, never more than the room, and nothing under the dust floor.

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

## Each role, day one

```bash
CHROME_PATH=... node e2e/roles.mjs https://karcis.prashantthakur.dev [--dispute]
```

Ten checks at phone size against the live testnet: the motorist and the attendant see the same match code for one real payment, and the attendant's screen flashes PAID with it; the attendant opens his own QR full screen; the vest page never falls back to someone else's QR; an unknown attendant says not found; the city editor starts from the split in force and asks before changing it; the city exports the ledger and daily totals for a date range; a motorist tops up through the simulated QRIS sheet and the request shows on the operator page; the supervisor table shows motorbikes, cars and the last payment; a camera feed of a vest QR opens a ticket for that point (a fake camera, decoded by the JavaScript decoder that iPhone browsers use); and with the connection cut, the attendant screen stays readable and says when its figures were read. `--dispute` adds an eleventh: a report filed from the receipt and refunded from the city console, three real Fiber payments back to the hub. Last run on 19 Dec 2026 (WIB): 10 of 10 passed; the refund run passed separately on 18 Dec.

## Every route, phone and desktop

```bash
CHROME_PATH=... node e2e/routes.mjs http://127.0.0.1:8787
CHROME_PATH=... node e2e/routes.mjs http://127.0.0.1:8787 --lang id
```

Opens all 20 routes at 360 px and 1440 px and checks each one: status 200, exactly one h1, no console errors, no page-wide sideways scroll, a visible focus ring on the first Tab, and no serious or critical axe-core violations. Last run on 18 Dec 2026: 40 of 40 passed. The first run failed 9: scrolling tables that a keyboard could not reach, a status link whose spoken name did not match its text, and dimmed share labels on the home page at 1.2:1 contrast. All three are fixed. The same 40 checks also run with the site switched to Indonesian (`--lang id`); on 19 Dec 2026 that run found one page, /impact, 42 px too wide on a 360 px phone because the longer Indonesian figures did not wrap. That is fixed, and both languages pass 40 of 40.

## Measurements

The numbers on the site, in the README and in the quest answers come from `measure/results.json`, written by the scripts in `measure/` from raw runs in `measure/raw/`. `docs/results.md` is generated from it, and `tools/check-numbers.ts` fails if any marked number in the docs disagrees with it.
