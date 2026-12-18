# KARCIS

KARCIS pays a street-parking attendant his share inside the motorist's own payment, so the city never holds his money and never has to pay him later. It runs on Fiber Network (fnn v0.10.1) on CKB testnet.

Live demo: https://karcis.prashantthakur.dev (judge page, no install, no account) · Receipts: https://karcis.prashantthakur.dev/receipts · Video: _link added at submission_

![One payment, three phones](docs/screens/stage-paid.png)

## The problem

In Surabaya a parking attendant (juru parkir) keeps 40% of each fee under the 2026 split (50% city, 40% attendant, 10% supervisor). For digital payments the city collects the whole fee and pays the attendant's share later. The head of the transport agency put it at "at the latest 24 hours (H+1)" ([JatimTimes, 1 Sep 2026](https://jatimtimes.com/baca/3331349637/20260901/031900/privacy)). On 31 August 2026 attendants protested at city hall and asked, among other things, for the digital share to be paid the same day by 5 pm ([Suara Surabaya](https://www.suarasurabaya.net/kelanakota/2026/puluhan-jukir-unjuk-rasa-di-balai-kota-surabaya-tuntut-bagi-hasil-hingga-asuransi/)). On 16 December 2026 the mayor said parking vouchers will end and parking will be paid by QRIS or by a subscription tied to vehicle-tax renewal ([Suara Surabaya](https://www.suarasurabaya.net/kelanakota/2026/pemkot-surabaya-akan-hapus-voucher-wajib-bayar-qris-atau-parkir-berlangganan/)). The full evidence list with sources is in [docs/evidence.md](docs/evidence.md).

KARCIS does not change the size of the share. The attendants also asked for 70%; that is a political decision, not a software one.

## What it does

The motorist scans the QR on the attendant's vest, sees how the Rp2,000 motorbike fee splits, and taps Pay. One Fiber payment travels motorist → hub → supervisor → city → attendant. The attendant's invoice is for his Rp800. The city's node charges a routing fee of 1,250,000 ppm on the hop it forwards (Rp1,000) and the supervisor's node charges 111,111 ppm on its hop (Rp200). Each share settles on its owner's node in the same payment, or the whole payment fails and nobody is charged.

On held-out testnet runs, the attendant's invoice read Paid a median <!--k:headline.median_s-->0.42<!--/k--> s after the motorist pressed Pay (p95 <!--k:headline.p95_s-->0.42<!--/k--> s, <!--k:m1.runs.0.n-->300<!--/k--> payments, <!--k:m1.runs.0.success_rate-->100%<!--/k--> succeeded). Today that share arrives within 24 hours, after the agency has held it.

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

The arithmetic: Fiber charges `ceil(rate × amount / 1e6)` per hop, stacked from the recipient backwards. KARCIS rounds the rates down (`city% / attendant% × 1e6` and `supervisor% / (attendant% + city%) × 1e6`), so every party gets exactly its share. An exhaustive test over every whole-percent split and every tariff from Rp1,000 to Rp10,000 finds that a split is only inexact when the shares are not whole rupiah. Tables for every split Surabaya has used are in [docs/fee-math.md](docs/fee-math.md).

KARCIS never pays with `send_payment_with_router`. It has no fee parameters, so it uses the default 0.5% budget, and on this route it fails with "max_fee_amount is too low for selected route". `scripts/phase2.ts` keeps that failure as a test. More in [docs/architecture.md](docs/architecture.md).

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

The remaining metrics (fee changes, the stale-fee guard, quota mode, load, soak, liquidity and cost) are in [docs/results.md](docs/results.md), with the one negative result we publish.

## Run it yourself

Requirements: Linux or macOS, Node 22+, pnpm, the fnn v0.10.1 binary, and about 8,000 testnet CKB.

```bash
pnpm install
pnpm test                                  # fee maths (exhaustive sweep) and RPC client
pnpm keys                                  # prints the funder address; send it testnet CKB
npx tsx scripts/node-config.ts && scripts/nodes.sh start
scripts/bootstrap.sh                       # fund roles, issue tIDR, open the channels
npx tsx scripts/phase2.ts                  # one Rp2,000 payment splits 800 / 1,000 / 200
pnpm --filter @karcis/web build && npx tsx apps/api/src/server.ts   # http://127.0.0.1:8787
```

Step-by-step, including measurements and recovery, in [docs/runbook.md](docs/runbook.md).

## Known limitations

- All nodes run on one server in this build. Separate keys show separate parties, but whoever runs the server could use them. Attendants holding their own keys on their phones is the next step ([docs/threat-model.md](docs/threat-model.md)).
- A fee change has to reach the payer's graph by gossip. At fnn's default 20 s interval that is slow; KARCIS runs at 1 s and wallets wait for it.
- The city must pre-fund each attendant's channel with a day's takings, and every token channel locks CKB as cell capacity. The cash-out loop moves the money back, but this is a real operating cost.
- tIDR is not rupiah. A pilot needs a licensed rupiah instrument and legal answers on the treasury account rule ([docs/regulation.md](docs/regulation.md)).
- Small tickets: the mayor has said people find Rp5,000 "too small to bother paying by QRIS". A prepaid one-tap payment helps, but adoption is unproven.

## Repository

`packages/fee-math` (rates and rounding, tested exhaustively), `packages/fiber-rpc` (typed fnn client), `scripts/` (keys, node configs, funding, token, channels, payment flow), `apps/api` (Fastify + SQLite), `apps/web` (React), `measure/` (harness and report), `docs/`.
