# KARCIS

[![ci](https://github.com/Prashant-thakur77/karcis/actions/workflows/ci.yml/badge.svg)](https://github.com/Prashant-thakur77/karcis/actions/workflows/ci.yml) [![release](https://img.shields.io/github/v/release/Prashant-thakur77/karcis)](https://github.com/Prashant-thakur77/karcis/releases) [![live demo](https://img.shields.io/badge/live%20demo-karcis.prashantthakur.dev-c2410c)](https://karcis.prashantthakur.dev) [![npm fiber-split](https://img.shields.io/npm/v/fiber-split)](https://www.npmjs.com/package/fiber-split) ![Fiber fnn v0.10.1](https://img.shields.io/badge/Fiber-fnn%20v0.10.1-1f2937) ![CKB testnet](https://img.shields.io/badge/CKB-testnet-1f2937)

KARCIS pays a street-parking attendant his share inside the motorist's own payment, so the city never holds his money and never has to pay him later. It runs on Fiber Network (fnn v0.10.1) on CKB testnet. In this build every node, the attendant's included, runs on one KARCIS server, and the token is a test stand-in for rupiah; [Live and mocked](#live-and-mocked) lists exactly what is real.

Live demo: https://karcis.prashantthakur.dev (judge page, no install, no account) · Receipts: https://karcis.prashantthakur.dev/receipts · Video: https://youtu.be/tCHCenGZP5Y

[![Watch the 4-minute demo](https://img.youtube.com/vi/tCHCenGZP5Y/maxresdefault.jpg)](https://youtu.be/tCHCenGZP5Y)

![One payment, three phones](docs/screens/stage-paid.png)

| Try it | What you see |
| --- | --- |
| [/stage](https://karcis.prashantthakur.dev/stage) | four phones on one screen: pay Rp2.000 and watch three shares land |
| [/agents](https://karcis.prashantthakur.dev/agents) | a fleet bike paying its own parking within a budget, and a keeper refilling the route |
| [/verify](https://karcis.prashantthakur.dev/verify) | an attendant's income statement checked line by line against the receipts |
| [/uses](https://karcis.prashantthakur.dev/uses) | the same route for other shared fees: motorbike taxi fares, village tickets, minibus fares, tips |
| [/developers](https://karcis.prashantthakur.dev/developers) | the `fiber-split` package, its command line tool and the public split API, with a live playground |
| [/receipts](https://karcis.prashantthakur.dev/receipts) | every payment so far, each share read back from its owner's node |
| [/proof](https://karcis.prashantthakur.dev/proof) | the measurements, the negative result included |

## The problem

In Surabaya a parking attendant (juru parkir) keeps 40% of each fee under the 2026 split (50% city, 40% attendant, 10% supervisor). For digital payments the city collects the whole fee and pays the attendant's share later. The head of the transport agency put it at "at the latest 24 hours (H+1)" ([JatimTimes, 1 Sep 2026](https://jatimtimes.com/baca/3331349637/20260901/031900/privacy)). On 31 August 2026 attendants protested at city hall and asked, among other things, for the digital share to be paid the same day by 5 pm ([Suara Surabaya](https://www.suarasurabaya.net/kelanakota/2026/puluhan-jukir-unjuk-rasa-di-balai-kota-surabaya-tuntut-bagi-hasil-hingga-asuransi/)). On 16 December 2026 the mayor said parking vouchers will end and parking will be paid by QRIS or by a subscription tied to vehicle-tax renewal ([Suara Surabaya](https://www.suarasurabaya.net/kelanakota/2026/pemkot-surabaya-akan-hapus-voucher-wajib-bayar-qris-atau-parkir-berlangganan/)). The full evidence list with sources is in [docs/evidence.md](docs/evidence.md).

KARCIS does not change the size of the share. The attendants also asked for 70%; that is a political decision, not a software one.

## How big it is

Surabaya alone has 1,749 street-parking attendants at 1,510 points ([Suara Surabaya, 18 Dec 2025](https://www.suarasurabaya.net/kelanakota/2025/pjs-masih-menolak-parkir-digital-walau-jatah-bagi-hasil-jukir-naik-jadi-40-persen/)). The city put 2025 parking revenue at about Rp25 billion, in an advertorial ([CNN Indonesia, 18 Jun 2026](https://www.cnnindonesia.com/nasional/20260618173350-293-1370549/pemkot-surabaya-perluas-parkir-digital-mudah-dan-transparan)). If that figure is right, the attendants' 40% is roughly Rp10 billion a year that today sits with the city for up to a day before it reaches them. That is our estimate, not a city number. By June 2026 only 926 of the 1,749 attendants were active in the digital system; getting paid late is one reason the rest hold out.

The same model runs elsewhere, so there is more than one buyer. Sidoarjo pays attendants 40/60 and plans all parking on QRIS in 2027. Yogyakarta has about 700 points planned for digital payment. Semarang collected about 30% of a Rp25 billion parking target in 2024 and Batu 24% of Rp7 billion, mostly because attendants keep taking cash. Sources for each are in [docs/evidence.md](docs/evidence.md).

## What it does

The motorist scans the QR on the attendant's vest, sees how the Rp2,000 motorbike fee splits, and taps Pay. One Fiber payment travels motorist → hub → supervisor → city → attendant. The attendant's invoice is for his Rp800. The city's node charges a routing fee of 1,250,000 ppm on the hop it forwards (Rp1,000) and the supervisor's node charges 111,111 ppm on its hop (Rp200). Each share settles on its owner's node in the same payment, or the whole payment fails and nobody is charged.

On held-out testnet runs, the attendant's invoice read Paid a median <!--k:headline.median_s-->0.42<!--/k--> s after the wallet sent the payment (p95 <!--k:headline.p95_s-->0.42<!--/k--> s, <!--k:m1.runs.0.n-->300<!--/k--> payments, <!--k:m1.runs.0.success_rate-->100%<!--/k--> succeeded; timed from the wallet's `send_payment` call, all nodes on one machine). In the browser, the click on Pay to the Paid screen took under a second. Today that share arrives within 24 hours, after the agency has held it. The two are not the same kind of money yet: ours is a test token in a Fiber channel, theirs is rupiah in a bank account.

The city's console changes the regulation. Set 40/50/10 and the city node calls `update_channel`; once the new fee reaches the wallet's graph, the next Rp5,000 car pays the attendant Rp2,500, the city Rp2,000 and the supervisor Rp500. There is also a quota mode for cities that charge attendants a fixed daily deposit (Bogor charges Rp120,000 to Rp480,000 a day): the city's fee stays on until the deposit is covered, then drops to 0 and the attendant keeps the city's share for the rest of the day.

## How it uses Fiber

| Step | Call | Why it matters |
| --- | --- | --- |
| Invoice per scan | `new_invoice` on the attendant's node, tIDR type script, 10 min expiry | the invoice is for the attendant's share only |
| Shares | `update_channel { tlc_fee_proportional_millionths }` on the city → attendant and supervisor → city channels | the regulation is the fee; Fiber puts no cap on a fee rate |
| Preview | the wallet reads `graph_channels` for the city's fee and waits if its graph is stale | no payment at a fee the city has already changed |
| Pay | `send_payment { max_fee_amount: tariff − attendant share, max_fee_rate }` | a stale or wrong fee fails safely instead of overcharging |
| Done | `get_payment` = `Success` and `get_invoice` = `Paid` | both sides agree before the receipt is written |
| Receipt | `list_channels` on every node before and after | each party's share is read back from its own node |
| Prepaid balance | `open_channel { one_way: true }` from the motorist to the hub | the motorist funds it; the unspent part returns on close |
| Refill | attendant cash-out and city/supervisor redemption back to the hub at fee 0 | the same channels serve the next day |

The arithmetic: Fiber charges `ceil(rate × amount / 1e6)` per hop, stacked from the recipient backwards. KARCIS rounds the rates down (`city% / attendant% × 1e6` and `supervisor% / (attendant% + city%) × 1e6`), so every party gets exactly its share. In the 30-minute soak, 35 of 36 checked payments were exact; that run did not record per-hop balances, so the cause of the one mismatch is not known. An exhaustive test over every whole-percent split and every tariff from Rp1,000 to Rp10,000 finds that a split is only inexact when the shares are not whole rupiah. Tables for every split Surabaya has used are in [docs/fee-math.md](docs/fee-math.md).

KARCIS never pays with `send_payment_with_router`. It has no fee parameters, so it uses the default 0.5% budget, and on this route it fails with "max_fee_amount is too low for selected route". `scripts/phase2.ts` keeps that failure as a test. More in [docs/architecture.md](docs/architecture.md).

### The route

```mermaid
flowchart LR
  M["Motorist wallet<br/>one-way prepaid channel"] -->|Rp2.000| H[Operator / bank hub]
  H -->|fee 0| S["Supervisor node<br/>keeps Rp200 as routing fee"]
  S -->|"111,111 ppm"| C["City node<br/>keeps Rp1.000 as routing fee"]
  C -->|"1,250,000 ppm"| A["Attendant node<br/>invoice for Rp800"]
  A -. cash-out, fee 0 .-> C
  C -. redeem, fee 0 .-> S
  S -. redeem, fee 0 .-> H
```

### One payment, start to finish

```mermaid
sequenceDiagram
  autonumber
  participant W as Wallet (browser)
  participant API as KARCIS API
  participant At as Attendant node
  participant Mo as Motorist node
  W->>API: scan vest QR (point, vehicle)
  API->>At: new_invoice(Rp800, tIDR, 10 min)
  API-->>W: ticket: split, fee cap = tariff - attendant share
  W->>API: Pay
  API->>Mo: send_payment(invoice, max_fee_amount)
  Mo->>At: 4 hops; supervisor and city keep their fees
  API->>Mo: get_payment = Success
  API->>At: get_invoice = Paid
  API->>API: list_channels on every node, write receipt
  API-->>W: Paid, with each share read back
```

### The refill loop

Money only moves one way through a channel, so the attendant's side fills up and the route's side empties. Each evening the attendant cashes out back up the route at fee 0, the city and supervisor redeem their shares to the hub, and the same channels carry the next day. A cash-out can only move as much as the reverse hops hold, so the app shows each attendant that room and the keeper agent below divides it.

## Agents

The same route works for software that pays by itself. Both agents are plain rules, no language model, and every decision goes into a log with its reason, refusals included ([/agents](https://karcis.prashantthakur.dev/agents)).

The fleet bike pays every stop of a delivery shift from its own wallet. It pays at most Rp2.000 a stop, stops when the shift budget is spent, never lets the wallet fall under a floor, and checks every ticket before paying: the three shares must add up to the tariff and match the published split, and the fee cap must be the tariff minus the attendant's share. In the measured run it rode <!--k:m11.fleet.stops-->4<!--/k--> stops on a Rp6.000 budget: <!--k:m11.fleet.paid-->3<!--/k--> paid on testnet, <!--k:m11.fleet.refused_by_policy-->1<!--/k--> refused by its own budget rule before anything was sent.

The liquidity keeper reads what each attendant holds and how much the city and supervisor can pass back, splits that room in proportion to holdings, skips cash-outs under Rp5.000, and warns when a channel has fewer than 25 motorbike payments left. It can run every 10 minutes. On testnet, with Rp<!--k:m11.keeper_moving_run.room-->43,000<!--/k--> of room, it cashed out <!--k:m11.keeper_moving_run.cashouts-->3<!--/k--> attendants for Rp<!--k:m11.keeper_moving_run.moved-->42,998<!--/k--> in total, in proportion to what each held.

![The agents page](docs/screens/agents.png)

## An income record a lender can check

Attendants are paid in cash or by a transfer that carries no detail, so they have no record of what they earn. Every KARCIS payment is a Fiber payment with a public receipt, which makes the record possible. Each attendant page has a 30-day income statement with a CSV download. The file carries a SHA-256 digest of its payment hashes. On [/verify](https://karcis.prashantthakur.dev/verify) a lender or a cooperative drops in the file: the browser recomputes the digest and checks every line against its receipt and against what the attendant's node received. Add or drop a payment and the digest fails; change an amount and that line fails against its receipt. The page has a button that tries a statement with one edited line.

## Beyond parking

Any payment that has to be shared between three parties fits the same route: the last party gets an invoice, and the two before it keep routing fees. [/uses](https://karcis.prashantthakur.dev/uses) works out the split for a motorbike taxi fare (driver, platform, cooperative), a tourist village ticket (village group, regency, guides), a minibus fare (driver, owner, route association), a street performer's tip, or any three parties and price you type. It shows each node's fee rate, whether every share is exact to the rupiah (and the nearest prices that are, when not), the payer's fee cap, and the `update_channel` and `send_payment` settings to run it. Only parking runs on the testnet network behind the site; the other cases use the same fee maths the live payments use.

## For developers

The split maths is a package of its own, [`fiber-split`](packages/fiber-split), with no dependencies. Give it a price and 2 to 8 parties in route order, and it returns the fee rate each forwarding node must set, whether every share is exact, the nearest exact prices when it isn't, and the `update_channel`, `new_invoice` and `send_payment` parameters. A small `FiberNode` helper applies them over fnn's JSON-RPC.

```
npx fiber-split 2000 supervisor:10 city:50 attendant:40
```

The same planner is a public endpoint, open to any origin: [`/api/v1/split?price=2000&parties=supervisor:10,city:50,attendant:40`](https://karcis.prashantthakur.dev/api/v1/split?price=2000&parties=supervisor:10,city:50,attendant:40). [/developers](https://karcis.prashantthakur.dev/developers) has a playground and lists every public read endpoint (receipts, income statements, results, live events). The tests check the package against the maths behind the live payments for every whole-percent three-party split.

## Live and mocked

| Live on CKB testnet | Mocked |
| --- | --- |
| Every payment is a real Fiber payment over 4 hops between 8 fnn v0.10.1 nodes, each with its own key | tIDR is a self-issued xUDT test token (1 unit = Rp1). It is not rupiah and not e-money |
| Each share is a routing fee kept by its owner's node, read back with `list_channels` | Top-up: demo wallets are pre-funded with tIDR; no QRIS or bank money comes in |
| Split changes by `update_channel`, spread by gossip | The bank transfer after an attendant's cash-out |
| Quota mode switches the city's fee to 0 by `update_channel` | Judge wallets are motorist nodes hosted by KARCIS |
| Cash-out and redemption legs are real Fiber payments | Attendant, supervisor and city nodes have separate keys but run on one server |

## Measured results

Every number here comes from `measure/results.json`, written by `measure/report.ts` from the raw runs in `measure/raw/`. `tools/check-numbers.ts` fails if this file disagrees with it. Conditions: all 8 nodes on one machine (<!--k:conditions.machine-->20 vCPU, 15 GB RAM<!--/k-->), P2P over localhost, chain through the public testnet RPC, invoice polled every 100 ms (so times are accurate to about 0.1 s). The tuning campaign (60 payments) is not used for any figure below.

| # | Metric | Result | Compared with |
| --- | --- | --- | --- |
| M1 | Pay → attendant's invoice Paid | median <!--k:m1.runs.0.median_ms-->417<!--/k--> ms, p95 <!--k:m1.runs.0.p95_ms-->421<!--/k--> ms, <!--k:m1.runs.0.succeeded-->300<!--/k-->/<!--k:m1.runs.0.n-->300<!--/k--> succeeded | "at the latest 24 hours" |
| M2 | Split exactness (per-hop deltas vs fee maths) | <!--k:m2.exact-->600<!--/k--> of <!--k:m2.checked-->600<!--/k--> exact, <!--k:m2.overcharges-->0<!--/k--> overcharges | must be 100% |
| M3 | Attendant paid inside the motorist's payment | <!--k:m3.rate-->100%<!--/k--> of <!--k:m3.n-->600<!--/k--> | bank transfer and gateway splits: held first, every time |

![M1 latency](measure/charts/m1-latency.svg)

| Fee change reaching the wallet | Payments under concurrent load |
| --- | --- |
| ![M4 fee change](measure/charts/m4-fee-change.svg) | ![M7 load](measure/charts/m7-load.svg) |

The remaining metrics (fee changes, the stale-fee guard, quota mode, load, soak, liquidity and cost) are in [docs/results.md](docs/results.md), with the one negative result we publish.

## Tests

| Layer | Command | Last run |
| --- | --- | --- |
| Fee maths, RPC client, agents, API contract | `pnpm test` | 64 passed, 9 live tests skipped without nodes |
| Live failure cases on testnet | `KARCIS_LIVE=1 pnpm vitest run apps/api/src/live.test.ts` | 9 of 9 |
| Every route at 360 px and 1440 px, with axe-core | `node e2e/routes.mjs` | 32 of 32 |
| The judge path in a real browser | `node e2e/flow.mjs` | paid in under a second, no console errors |
| Numbers in the docs vs `measure/results.json` | `pnpm check-numbers` | 0 problems |

CI runs the first and last rows, the type check and the web build on every push. What each test covers, and the bugs they found, is in [docs/testing.md](docs/testing.md).

## Screens

| | | |
| --- | --- | --- |
| ![Home](docs/screens/home.png) | ![Pay](docs/screens/pay.png) | ![Receipt](docs/screens/receipt.png) |
| ![Attendant](docs/screens/attendant.png) | ![City console](docs/screens/city.png) | ![Proof](docs/screens/proof.png) |

## Run it yourself

Requirements: Linux or macOS, Node 22+, pnpm, the fnn v0.10.1 binary, and about 8,000 testnet CKB.

```bash
pnpm install
pnpm test                                  # fee maths, RPC client, agents, API contract
pnpm keys                                  # prints the funder address; send it testnet CKB
npx tsx scripts/node-config.ts && scripts/nodes.sh start
scripts/bootstrap.sh                       # fund roles, issue tIDR, open the channels
npx tsx scripts/phase2.ts                  # one Rp2,000 payment splits 800 / 1,000 / 200
pnpm --filter @karcis/web build && npx tsx apps/api/src/server.ts   # http://127.0.0.1:8787
```

Step-by-step, including measurements and recovery, in [docs/runbook.md](docs/runbook.md).

## Known limitations

- The public demo is one shared state with no logins: any visitor can change the split, run a cash-out or start an agent, and every judge sees the result. Write routes are rate-limited, and a changed split goes back to 50/40/10 after 15 minutes. A real deployment gives each role its own key and login.
- Receipts list off-chain payment hashes. Fiber payments do not appear on the CKB explorer; only the channel funding transactions do, and those are linked.
- All nodes run on one server in this build. Separate keys show separate parties, but whoever runs the server could use them. Attendants holding their own keys on their phones is the next step ([docs/threat-model.md](docs/threat-model.md)).
- A fee change has to reach the payer's graph by gossip. At fnn's default 20 s interval that is slow; KARCIS runs at 1 s and wallets wait for it.
- The city must pre-fund each attendant's channel with a day's takings, and every token channel locks CKB as cell capacity. The cash-out loop moves the money back, but this is a real operating cost.
- tIDR is not rupiah. A pilot needs a licensed rupiah instrument and legal answers on the treasury account rule ([docs/regulation.md](docs/regulation.md)).
- Small tickets: the mayor has said people find Rp5,000 "too small to bother paying by QRIS". A prepaid one-tap payment helps, but adoption is unproven.

## Repository

`packages/fee-math` (rates and rounding, tested exhaustively), `packages/fiber-rpc` (typed fnn client), `scripts/` (keys, node configs, funding, token, channels, payment flow), `apps/api` (Fastify + SQLite, agents), `apps/web` (React), `measure/` (harness and report), `e2e/` (browser tests), `docs/`. Release notes are in [CHANGELOG.md](CHANGELOG.md).
