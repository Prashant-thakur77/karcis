## Architecture

Five kinds of node sit on one route, and each party’s share is the routing fee its own node charges on the hop it forwards; one payment either pays all three or pays nobody.

*Diagram: One payment pays all three: each share is a routing fee (payment route · 5 nodes, 2 fee hops, 1 refill loop)*

The motorist’s single payment of Rp2,000 leaves 200 with the supervisor, 1,000 with the city and 800 with the attendant; the dashed loop is how the channels refill.

| Node | Runs as | Channels | Fee it sets |
| --- | --- | --- | --- |
| Motorist | Browser node (fiber-js); key wrapped by a passkey | One-way prepaid tIDR channel to the hub, funded by the motorist | None (payer) |
| Hub (operator / city’s bank) | fnn on the VM; WSS for browser nodes | Public channel to the supervisor; receives one-way channels from motorists | 0 on this route |
| Supervisor | fnn, own key | Public channel to the city | supervisor% / (attendant% + city%), 111,111 for 10% |
| City | fnn, own key | One public two-way channel to each attendant, pre-funded with that attendant’s expected takings | city% / attendant%, set by the split editor |
| Attendant | fnn per attendant, own key, hosted in this build | Single inbound channel from the city; auto-accept off | Final recipient |
| API | Node on the VM; holds RPC tokens | Talks to every fnn over localhost | Creates invoices, records receipts, runs the split editor, quota mode and liquidity monitor |

**One payment, step by step**

1. The motorist scans the vest QR (point ID and vehicle class).
2. The API asks the attendant’s node for an invoice for the attendant’s share and returns it with the split, the fee cap and the fee version.
3. The wallet checks the city channel’s fee in its own graph, previews the route with `dry_run`, and shows the three amounts.
4. The wallet pays with `send_payment`, `max_fee_amount` set to tariff minus attendant share.
5. The wallet polls `get_payment` to Success; the API polls the attendant’s invoice to Paid and stores each node’s `list_channels` change as the receipt.

**Timing and liquidity**

- Fee changes: `gossip_store_maintenance_interval_ms` is 1,000 on all our nodes (default 20,000); every regulation change has an effective time, and wallets pause payments to that attendant until their graph shows the new fee.
- Liquidity follows the money: the hub side, the supervisor side and the city side of each hop must hold a day’s flow. The attendant’s cash-out (attendant -> city -> supervisor -> hub at fee 0) and the city’s and supervisor’s redemptions move it back, so the same channels serve the next day.
- Reserves: every token channel locks 185 CKB per side (about $0.24 each at the 17 Dec price); M10 reports the total.

## Repo layout and stack

One TypeScript monorepo holds the apps, the node setup, the measurement scripts and the docs, so one checkout reproduces every number.

```text
karcis/
  PLAN.md                  this plan's build sections
  apps/
    wallet/                motorist web app: Vite + React + fiber-js browser node, passkey sign-in, served with COOP/COEP
    console/               attendant, supervisor, city and operator views (Vite + React)
    api/                   Fastify + SQLite: invoices, receipts, split editor, quota mode, liquidity, judge personas
    site/                  product site on its own origin (no isolation headers, so video embeds work)
  packages/
    fee-math/              rates, rounding, fee budgets; pure functions, fully unit-tested
    fiber-rpc/             typed JSON-RPC client for fnn (Biscuit tokens, timeouts, retries)
    ui/                    shared parts: split bar, ticking balance, receipt card, state banners
  infra/
    docker-compose.yml     six fnn v0.10.1 nodes + api + Caddy
    nodes/<role>/config.yml   hub, supervisor, city, attendant-a, attendant-b, attendant-c
    caddy/Caddyfile        TLS, WSS endpoint for the hub, COOP/COEP for the wallet
  scripts/                 keys, fund, issue-token, open-channels, set-split, rebalance, seed-judge-wallets, reset-demo
  measure/                 payments, fee-change, stale-guard, soak, report -> results.json + charts
  e2e/                     Playwright: every persona flow and every failure state
  docs/                    evidence, architecture, fee maths, runbook, threat model, regulation, testing
  tools/check-numbers.ts   fails if site, README, quest drafts or video script disagree with results.json
```

| Layer | Choice | Why |
| --- | --- | --- |
| Fiber nodes | `fnn` v0.10.1, Docker image `nervos/fiber`, one container per role, each with its own key | Stable release; separate keys show separate parties |
| Chain | CKB testnet (Pudge) through a public RPC endpoint; the node config is checked against fnn’s minimum CKB version | The quests ask for testnet |
| Token | Self-issued xUDT named tIDR, 0 decimals so 1 base unit = Rp1, whitelisted on every node | Exact rupiah fee arithmetic; RUSD’s faucet was reported down |
| Browser node | `@nervosnetwork/fiber-js` 0.10.1 | Motorist keeps custody in the tab |
| Chain SDK | `@ckb-ccc/core` for keys, faucet transfers, token issuance; `@ckb-ccc/fiber` or `packages/fiber-rpc` for node calls | Official packages |
| Sign-in | WebAuthn passkey (PRF extension where available) wraps the browser node’s key in IndexedDB; password fallback | No seed phrase; matches the EV demo’s “no wallet app” bar |
| API | Node 22, Fastify, SQLite (better-sqlite3), zod | Small, testable, one file to back up |
| Front end | React, Tailwind, Bahasa Indonesia default with an English toggle | The attendant reads Indonesian |
| Tests | Vitest (unit), Playwright (end to end, on testnet) | Failure states tested, not only the happy path |
| Hosting | One Linux VM (4 vCPU, 8 GB) on your AWS account; Caddy for TLS | Six nodes and the API fit on one VM |
| Domains | `karcis.prashantthakur.dev` (site), `app.karcis.prashantthakur.dev` (wallet and console), `hub.karcis.prashantthakur.dev` (WSS to the hub) | Your domain; the wallet needs its own isolated origin |

**No base repo.** The rules accept new projects only, so nothing is forked. Claude Code may read the official docs and interactive tutorials for usage patterns.

## Build phases

The build proves the split on real testnet from the command line first, then wraps it in the API and the apps, then attacks it. Twelve phases; each prompt goes to Claude Code as written, and each phase is done only when its checks pass.

### Phase 0: Prepare

```text
Phase 0. Set up the monorepo described in PLAN.md (pnpm workspaces, TypeScript strict, Vitest, Playwright, ESLint, Prettier). Write scripts/keys.ts to generate one CKB testnet key and one Fiber node key per role: hub, supervisor, city, attendant-a, attendant-b, attendant-c, token-issuer, and 10 demo motorist wallets. Store them in .secrets/ (gitignored) and print only the CKB testnet addresses. Check the latest Fiber release: if a newer stable than v0.10.1 exists, tell me what changed and wait. Then tell me exactly how much testnet CKB to send to which address, with your arithmetic (channel reserves 185 CKB per side for token channels, token cells, on-chain fees, 20% margin).
```

- [ ] Repo builds and an empty test suite runs
- [ ] Keys generated; addresses printed; `.secrets/` ignored by git
- [ ] Funding list with arithmetic shown; you have claimed testnet CKB from the [faucet](https://faucet.nervos.org) (see “Only you can do these”)

### Phase 1: Fee maths and RPC client

```text
Phase 1. Build packages/fee-math and packages/fiber-rpc.
fee-math: given tariff, split (city/attendant/supervisor percents) and hop order hub -> supervisor -> city -> attendant, return: attendant amount; city rate = floor(city%/attendant% x 1e6); supervisor rate = floor(supervisor%/(attendant%+city%) x 1e6); each fee computed exactly as Fiber does (rate x amount / 1e6, rounded up), stacked from the recipient backwards; total paid; max_fee_amount = tariff - attendant amount; minimum max_fee_rate per thousand. Also a function for the stale-graph case (new amount, old rates) and quota mode (city rate 0 after the day's deposit).
Test it against these rows and against an exhaustive sweep of every split in whole percents and tariffs Rp1,000-10,000: the motorist must pay exactly the tariff and each party must get exactly its share, or the function must say the split is not exactly representable.
50/40/10 Rp2,000 -> attendant 800, city 1,000 at 1,250,000, supervisor 200 at 111,111.
50/40/10 Rp5,000 -> 2,000 / 2,500 / 500.
40/50/10 Rp5,000 -> 2,500, city 2,000 at 800,000, supervisor 500 at 111,111.
fiber-rpc: typed client for the fnn JSON-RPC calls listed in PLAN.md (node_info, connect_peer, open_channel, list_channels, update_channel, graph_channels, new_invoice, get_invoice, send_payment with dry_run, get_payment, shutdown_channel), with Biscuit bearer tokens, hex/decimal conversion, timeouts and typed errors.
```

- [ ] Exact-split tests pass for the three rows above
- [ ] Sweep test passes, and the list of splits that cannot be exact is written to `docs/fee-math.md`
- [ ] Stale-graph function reproduces the red team’s Rp6,250 case for the old hop order, and shows the new order needs only the city’s rate to change

### Phase 2: The node network and the first split on testnet

```text
Phase 2. Bring up six fnn v0.10.1 nodes with docker compose (infra/). Per node: its own key, RPC bound to localhost with a Biscuit token, P2P port, built-in watchtower on. Hub also exposes a WSS listener for browser nodes. Set gossip_store_maintenance_interval_ms to 1000 on all six. Attendant nodes: auto-accept for channels off. Issue the tIDR xUDT token (0 decimals) with @ckb-ccc/core and add it to udt_whitelist on every node.
Open public token channels: hub -> supervisor, supervisor -> city, city -> attendant-a/b/c, funded on the sending side for one busy day (state the numbers). Set fees with update_channel: hub 0 on hub->supervisor, supervisor 111111 on supervisor->city, city 1250000 on city->attendant; 0 on every reverse direction.
From a script (no UI), open a one-way token channel from a test motorist node to the hub, have attendant-a create an invoice for 800, and pay it with send_payment using max_fee_rate and max_fee_amount from fee-math. Read list_channels on every node before and after and print the per-hop balance changes.
Then try to open a second channel to attendant-a from the hub and show it is refused.
```

- [ ] Six nodes running with distinct node IDs; graph shows the four public channel types with the set fees
- [ ] First payment: attendant +800, city +1,000, supervisor +200, motorist -2,000, from `list_channels` deltas
- [ ] One-way channel works as the payer’s first hop on testnet
- [ ] Second inbound channel to an attendant is refused
- [ ] `send_payment_with_router` attempt fails with the expected error (kept as a test)

### Phase 3: The API

```text
Phase 3. Build apps/api (Fastify + SQLite). Endpoints:
- POST /scan {pointId, vehicleClass}: looks up tariff and current split, asks the attendant's node for an invoice (expiry 10 minutes, description "KARCIS <point> <class> <time>"), returns invoice, split preview, max_fee_amount, max_fee_rate, the split's effective time and fee version.
- POST /payments {paymentHash}: records it; a worker polls the attendant's get_invoice until Paid and reads list_channels on hub, supervisor and city to store per-hop deltas.
- GET /receipts and /receipts/:hash: public, with per-hop amounts, node pubkeys, channel outpoints, timings.
- Split editor (city role): new split + effective time; at that time calls update_channel on the city's channels, records when, and records the first payment that used it.
- Quota mode: per attendant daily deposit; when city fees for the day reach it, set the city's rate on that channel to 0; reset at midnight Asia/Jakarta. Respect the gossip limit (no more than a few updates per channel per hour).
- Liquidity monitor per channel direction with warnings; cash-out (attendant -> city -> supervisor -> hub, zero fees) and redeem (city and supervisor -> hub) that refill the channels, with the bank transfer itself mocked and labelled.
- Judge personas: hand out pre-funded demo motorist wallets and role sessions; reset-demo script.
- Audit export (CSV) for the city.
RPC tokens never leave the server; the browser gets only what each endpoint returns. Rate-limit public endpoints.
```

- [ ] A scripted payment through the API appears on `/receipts` with per-hop amounts matching fee-math
- [ ] A split change takes effect at the stated time and is visible in the receipt that first used it
- [ ] Quota mode drops the city’s fee to 0 after the deposit and the next payment is 100% to the attendant
- [ ] Cash-out and redeem restore channel balances (before/after printed)
- [ ] No RPC token appears in any response or front-end bundle (grep check)

### Phase 4: Motorist wallet

```text
Phase 4. Build apps/wallet, mobile first, Bahasa Indonesia default with English toggle. Flows:
1. Sign in with a passkey; derive or unwrap the browser node key; start fiber-js; connect to the hub over WSS.
2. Top up (mocked rupiah, labelled): the API sends testnet CKB and tIDR on-chain to the wallet's address; the wallet opens a one-way tIDR channel to the hub and shows honest progress (minutes, not seconds).
3. Scan the vest QR (camera) or tap a point on the demo map: show tariff, the three-way split and "paid in seconds" before paying (dry_run).
4. Pay with send_payment (never send_payment_with_router), max_fee_rate and max_fee_amount from the API; poll get_payment; show the receipt with per-hop amounts and a link to the public receipt.
5. History; balance; close the channel and get the unspent balance back.
Before each payment read the city channel's fee and timestamp with graph_channels; if it differs from the API's fee version, wait and show "split updating".
Serve with COOP/COEP headers. Show a clear message on browsers that cannot run the node, with the judge fallback wallet.
```

- [ ] Fresh passkey wallet completes top-up, channel open, and a paid scan on testnet
- [ ] Pre-funded judge wallet pays in one tap with no install
- [ ] No channel, node or fee words in the main flow; details one tap away
- [ ] Closing the channel returns the unspent balance (on-chain transaction linked)

### Phase 5: Attendant, supervisor, city and operator views

```text
Phase 5. Build apps/console with four roles.
Attendant (Bahasa first): today's earnings ticking up per car with time and vehicle class; node online status; cash-out to bank (mocked, labelled) that runs the real Fiber cash-out leg.
Supervisor: own share per attendant and street; payments live.
City: split editor with effective time and a preview table of what each tariff pays each party; quota mode per attendant; live revenue by point; digital takings vs expected per point; liquidity monitor; audit CSV.
Operator (hub/bank): channel balances, redemptions, top-ups, node health.
All balances read from the nodes (list_channels), not from the database.
```

- [ ] A payment made on a phone shows on the attendant, supervisor and city screens within the measured time
- [ ] Every balance on screen matches `list_channels` on that role’s node

### Phase 6: Receipts page and judge page

```text
Phase 6. Public receipts page: every payment with time, payment hash, amounts per hop, node pubkeys, channel outpoints, fee version, and links to the CKB testnet explorer for each channel's funding transaction. A judge page: four one-tap personas (motorist with a pre-funded wallet, attendant, supervisor, city), a 60-second guided path, testing instructions, and a box that states plainly what is live and what is mocked.
```

- [ ] A judge can complete motorist pay, see the attendant’s phone update, and open the receipt, with no install and no account
- [ ] Live/mocked box lists every mocked step

### Phase 7: Failure states

```text
Phase 7. Make every failure visible in the UI and covered by a Playwright or integration test on testnet:
- fee changed but the wallet's graph is old: fee too low -> Fiber's FeeInsufficient retry; fee too high -> blocked by max_fee_amount, message "split updated, try again" (this is the on-camera guard case)
- a hop has no balance in the needed direction -> "channel needs refilling" + monitor alert, no charge
- attendant node offline -> payment fails cleanly, nothing charged
- motorist channel still confirming -> progress state
- tab put to sleep mid-payment -> resume and reconcile from get_payment
- invoice expired; duplicate scan; quota reached mid-payment; more than 10 fee updates in a minute (gossip limit) refused by the city console
- overpayment after a fee drop (if it ever happens): the hop returns the difference by keysend and the receipt shows it
```

- [ ] Every state above has a screenshot in `docs/testing.md` and a passing test
- [ ] Zero overcharges across all failure tests (asserted)

### Phase 8: Measurement

Run the harness in section “Measurement harness”. Done when `measure/results.json` and its charts exist and `tools/check-numbers.ts` passes.

### Phase 9: Deploy

```text
Phase 9. Deploy to the VM: docker compose for nodes, api and Caddy; TLS for the three subdomains; WSS for the hub; COOP/COEP on the wallet origin only; firewall (RPC ports closed); systemd restart; nightly backup of node data and SQLite; a status page; reset-demo and rebalance on a schedule; uptime check every 5 minutes with an alert to me. Re-run the Phase 6 judge path against the public URLs.
```

- [ ] Public judge path passes from a phone on mobile data
- [ ] RPC ports unreachable from outside (port scan shown)
- [ ] Backup restore tested once

### Phase 10: Docs, site and video

See section “Docs, landing page and video”.

### Phase 11: Final checks

```text
Phase 11. Run the hackathon-compliance-check skill against the announcement rules and the CKBoost quest fields. Run tools/check-numbers.ts. Run the README steps from a fresh clone in a clean container. Search the repo for any credit or attribution line and remove it. List anything that still fails.
```

- [ ] Compliance check has no open disqualification risk
- [ ] Fresh-clone README run passes
- [ ] Numbers match everywhere

## Measurement harness

The headline number is seconds from scan to the attendant holding his share, measured on real testnet payments, against the agency’s own “within 24 hours” (E4). Every figure below is produced by a script in `measure/`, written to `measure/results.json`, and quoted only from there.

| # | Metric | How it is measured | Runs | Baseline it is shown against |
| --- | --- | --- | --- | --- |
| M1 | Scan to attendant paid: median, 95th percentile, success rate | Wallet timestamp at Pay; attendant invoice `Paid` time from polling at 100 ms | 500 payments, both tariffs, 3 attendants | “At the latest 24 hours” (E4); “up to a week” (E3) |
| M2 | Split exactness | Per-hop deltas from `list_channels` vs fee-math | Every payment in M1 | Must be 100% exact; any miss is reported |
| M3 | Share held by a third party before the attendant is paid | Count of payments where the attendant was paid in the same payment | Every payment in M1 | 100% held first under bank transfer (E5) and gateway splits (E18, E19) |
| M4 | Regulation change to first correctly split payment | `update_channel` time to first payment whose deltas match the new split | 30 trials at the tuned 1 s gossip interval, 10 at the default 20 s | Default propagation window |
| M5 | Stale-fee guard | Force a wallet to pay with an old graph after a fee rise and after a fee drop | 50 trials each | Overcharges must be 0; report failures and retries |
| M6 | Quota mode | Simulated day per attendant at Bogor’s deposits Rp120,000 and Rp480,000 (E17) with Surabaya tariffs | 1 simulated day per deposit level | Share of payments after the deposit that went 100% to the attendant |
| M7 | Concurrent load | 10 and 20 motorists paying the same attendant at once | 5 rounds each | Median and 95th percentile under load; 125 in-flight limit per channel |
| M8 | Soak | One payment every 10 s for 6 hours, mixed tariffs | 1 run, repeated once | Success rate both runs; any drift |
| M9 | Liquidity loop | Balances before and after a day of fares plus cash-out and redeem | 1 simulated day | Channels end within a set tolerance of where they started |
| M10 | Cost of the rails | On-chain fees paid to open and close every channel; CKB locked as reserves, in USD at the day’s price | Whole test campaign | Gateway fees and QRIS settlement delay (E18, E19) |

**Rules for honest numbers**

- **Held out:** tune timeouts and the gossip interval on a first campaign; report M1, M4 and M5 from a second campaign run after the code is frozen.
- **Same conditions written down:** VM size, node versions, network path from the browser, time of day, testnet block time.
- **One negative result, published:** the default 20 s gossip window (M4 at default), or whichever number comes out worst, with its cause.
- **Charts:** M1 as a latency distribution, M4 as delay per trial at 1 s and 20 s, M7 as latency by load. Generated by `measure/report.ts` from `results.json`.
- **Repeat runs:** M1 and M8 run twice; both runs are published, not the better one.
- **No invented speed:** until M1 exists, every text says “within seconds”; after it, the measured median and 95th percentile.

