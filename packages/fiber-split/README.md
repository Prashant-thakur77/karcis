# fiber-split

Split one [Fiber Network](https://github.com/nervosnetwork/fiber) payment between several parties at the moment of payment, exact to the smallest unit.

The parties sit on the payment route, in order from the payer. The last party is the recipient and issues the invoice for its own share. Every party before it forwards the payment and keeps its share as the routing fee on its hop. Nobody holds anyone else's money, and if any hop fails the whole payment fails.

`fiber-split` works out the fee rate each forwarder must set, checks that every share comes out exact under Fiber's fee rounding, and gives you the `update_channel`, `new_invoice` and `send_payment` parameters. The fee budget it sets on `send_payment` means a stale or wrong fee makes the payment fail instead of overcharging the payer.

It runs the street-parking payments in [KARCIS](https://karcis.prashantthakur.dev) on CKB testnet: supervisor 10%, city 50%, attendant 40%.

## Install

```
npm install https://github.com/Prashant-thakur77/karcis/releases/download/v0.7.0/fiber-split-0.1.0.tgz
```

No dependencies. Node 18 or later, or the browser.

## Command line

```
npx --yes https://github.com/Prashant-thakur77/karcis/releases/download/v0.7.0/fiber-split-0.1.0.tgz 2000 supervisor:10 city:50 attendant:40
```

Once installed, the same tool is `fiber-split 2000 supervisor:10 city:50 attendant:40`.

```
Price 2000, exact

party       share  gets      fee rate (ppm)
supervisor  10%    200       111111
city        50%    1000      1250000
attendant   40%    800       (invoice)

send_payment max_fee_amount 1200 (0x4b0), max_fee_rate 1500 per thousand
update_channel on supervisor's outbound channel: tlc_fee_proportional_millionths 0x1b207
update_channel on city's outbound channel: tlc_fee_proportional_millionths 0x1312d0
```

When a price can't be split exactly it says why and lists the nearest prices that can. Add `--json` for the full plan. Exit code 0 means exact, 2 means not exact, 1 means bad input.

## Library

```ts
import { planSplit, nearestExactPrices, FiberNode } from 'fiber-split';

const parties = [
  { name: 'cooperative', percent: 5 },
  { name: 'platform', percent: 15 },
  { name: 'driver', percent: 80 },
];

const plan = planSplit(15_000, parties);
plan.exact;                 // true
plan.recipient.amount;      // 12000: the driver's invoice
plan.forwarders;            // cooperative keeps 750, platform keeps 2250, with their rates
plan.rpc.sendPayment;       // { max_fee_amount: '0xbb8', max_fee_rate: ... }

nearestExactPrices(15_050, parties); // [15020, 15040, 15060, 15080]
```

Apply it to real nodes:

```ts
// Each forwarder sets its rate once, on its channel towards the recipient.
await new FiberNode(platformRpc).setRate(platformToDriverChannelId, plan.forwarders[1].rate);
await new FiberNode(cooperativeRpc).setRate(cooperativeToPlatformChannelId, plan.forwarders[0].rate);

// The recipient issues an invoice for its share; the payer pays with the plan's fee budget.
const { invoice_address } = await new FiberNode(driverRpc).invoice(plan, { currency: 'Fibt', udtTypeScript });
await new FiberNode(payerRpc).pay(invoice_address, plan, { udtTypeScript });
```

Use `send_payment` with the plan's fee budget. `send_payment_with_router` has no fee budget and fails on routes like this.

## How the rates work

Fiber charges each hop `ceil(rate × amount_to_forward / 1,000,000)`. A forwarder's share is its percent of the price; what it forwards is everyone downstream of it. So its rate is its percent divided by the percent of everyone downstream, times a million, rounded down. Rounding down matters: Fiber rounds each fee up, so a rate rounded up could overcharge by one unit. The tests check every whole-percent three-party split at several prices against the maths the live KARCIS payments use.

## API

| Function | Returns |
| --- | --- |
| `planSplit(price, parties)` | Rates, fees, the recipient's invoice amount, `exact`, `reason`, fee budget and RPC params |
| `nearestExactPrices(price, parties, count?, radius?)` | The closest prices where every share is exact |
| `ratesFor(parties)` | The fee rate (ppm) for each forwarder |
| `hopFee(amount, rate)` | Fiber's fee for one hop |
| `parseParties("a:10,b:90")` | Parties from a string |
| `new FiberNode(url, headers?)` | `setRate`, `invoice`, `pay` and raw `call` over fnn JSON-RPC |

Between 2 and 8 parties, whole percents that add up to 100, recipient share above 0. Amounts are integers in the token's smallest unit.

A hosted version of `planSplit` is at `https://karcis.prashantthakur.dev/api/v1/split?price=2000&parties=supervisor:10,city:50,attendant:40`.

## Licence

MIT
