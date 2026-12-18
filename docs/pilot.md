# Running a pilot

This is my plan for taking KARCIS from the testnet demo to a pilot on real streets. None of it is built beyond what the [README](../README.md#live-and-mocked) lists as live. Where the demo already does part of a step, I say so.

## Scope

One corridor, one supervisor (korlap), and the attendants on it. The city's parking agency (Dishub) runs the city node, and a bank runs the hub. Surabaya's own figures are the reason to start small: 1,749 attendants and 1,510 points (E2 in [evidence.md](evidence.md)), with 926 attendants in the digital system by June 2026 (E7).

## Onboarding an attendant

1. **Identity and bank account.** The agency already requires each attendant to have a Bank Jatim account for the 40% transfer (E5). KARCIS uses the same account for cash-outs.
2. **A node and a key.** In the demo every node runs on one server. In a pilot the attendant's key must be his. I see two options. A light node on his phone keeps the key in his hands, but the phone must be online to receive payments. A node hosted by the bank, with a key the attendant controls, stays online but adds a custodian. I would start with the hosted node and a phone app that signs his cash-outs.
3. **A channel.** The city opens a channel to his node and funds it. Every payment he receives moves along this channel, so its size caps how much he can take in before a refill. The operator page already shows each channel's balance and flags the ones that need refilling.
4. **A vest QR.** `/vest/<point>` prints the QR for his point today. The agency already hands out QR vests (E6).
5. **Ten minutes of training.** Three things to learn: press "Show my QR", check that the 4-character code on his phone matches the motorist's, and cash out at the end of the day.

## Who may press which button

The demo is shared, so anyone can press the city's and the operator's buttons. Rate limits and a 15-minute reset on split changes keep it usable. A pilot needs:

- **City and operator:** staff accounts behind the agency's sign-in. A split change needs a second person to approve it, because it changes everyone's income. Every change is already written to the audit ledger with its time and version.
- **Attendant:** his cash-out and his answers to reports are signed by his own node key, so a lost password cannot move his money.
- **Motorist:** a report needs the receipt and a one-time code to the phone that paid, so nobody can file reports against other people's payments.
- **Lender or cooperative:** read-only. They need nothing more than `/verify` and the public receipts.

## Liquidity and who pays for it

This is the hardest part to sell. Fiber needs money already sitting in the channels before a payment can move. For one corridor that means:

- the hub's channel to the supervisor, the supervisor's to the city, and the city's to each attendant must hold at least one busy day of takings;
- cash-outs run back through the same channels, so the attendant can only cash out as much as the city's and the supervisor's channels can pass back. His screen shows both figures and explains the gap.

When parking payments have not yet flowed forward enough to carry the day's cash-outs back, the bank can advance float to the supervisor over their channel. The operator page does this as a real Fiber payment at fee 0, recorded as an advance in the ledger, and the next cash-outs carry it back to the hub. The city or the bank provides this float. It is a working-capital cost, and `/impact` estimates its size for Surabaya. In the demo a keeper agent tops up the route when it runs low (`/agents`). In a pilot that job belongs to the bank.

### What one attendant costs to connect

These are estimates from the sourced figures in [evidence.md](evidence.md) and one measured number; `/impact` shows the same working for any city.

| Item | Estimate | Working |
| --- | --- | --- |
| An average attendant's share per day | about Rp15.700 | Rp25 billion a year (E7) × 40% (E2) ÷ 1,749 attendants (E2) ÷ 365 |
| A busy point's share per day | about Rp77.000 | Tanjung Anom: about Rp2.3 million a month per attendant (E11) ÷ 30 |
| Float in the city's channel to him | one busy day, so Rp16.000 to Rp77.000 | his channel must hold a day of takings before it is refilled |
| Float on the return route | the same again, shared by all attendants on the corridor | cash-outs travel back through the city and the supervisor |
| CKB locked in his channel | 362 CKB | measured median per channel on testnet (`measure/results.json`) |
| Fiber routing fees | 0 beyond the shares | the hub charges fee 0; the city's and supervisor's fees are their shares |

For all of Surabaya that is about Rp27 million of forward float for one average day and about 633,000 CKB locked in attendant channels, before the return route. The float is not spent: it moves back and forth every day. Its cost is what the money would earn elsewhere, which the city and the bank have to agree on.

## Getting money in

Motorists pay by QRIS or e-wallet today, and Surabaya is moving parking to QRIS or a subscription tied to vehicle-registration renewal (E9). KARCIS does not replace that. The bank takes the QRIS or subscription money and credits the motorist's prepaid channel. Each parking payment then splits on the way to the attendant. In the demo the prepaid channels are funded with test tokens. The wallet's Top up button walks through the motorist's side as a simulation: pick Rp20.000, Rp50.000 or Rp100.000, see a sample code (plain text, so no banking app can pay it), confirm, and the request appears in the operator's top-up list and the city's audit ledger. What is missing for a pilot is the provider and the bank: a QRIS merchant account for the city bank, and the bank's step that funds the motorist's prepaid channel once the payment settles.

## Cash leakage

Other cities lose most of their parking revenue to cash: Semarang collected about 30% of its target (E15) and Batu 24% (E16). KARCIS cannot stop a motorist from paying cash. It does give the supervisor and the city three signals:

- points that have gone quiet for two hours, on the supervisor page;
- reports per point, including "the attendant still asked for cash";
- payments per point per day in the daily CSV, which the agency can compare with what it expects from that street.

## Reports and refunds

The flow is built: a motorist reports a problem from the receipt, the attendant sees the report and can answer once, and the city refunds or rejects it. A refund sends each share back as a real Fiber payment, and the bank's transfer to the motorist is simulated. A refunded payment drops out of the attendant's income, the statement, its digest and the city's totals. In this build the attendant's share is always taken back. The city must decide whether that is fair when the fault is not his. One option is to pay refunds from a city float and leave his share alone. See [threat-model.md](threat-model.md#disputes-and-refunds).

## Data

A public receipt shows the point, the time, the amounts, the route and which demo wallet paid. It holds no name or phone number. In a pilot I would drop the payer from the public view and keep it only in the city's ledger. Receipts and the ledger would be kept for as long as the city's records rules require. [regulation.md](regulation.md) covers data and consumer rules.

## What the pilot measures

These come from the same code that produced the testnet numbers in [results.md](results.md):

- time from payment to the attendant's share landing, against today's "at the latest 24 hours" (E4);
- payments exact to the rupiah, read back from each node;
- failed payments, and why each one failed;
- reports per thousand payments, and how long the city takes to decide them;
- how often an attendant cannot cash out all of his money, and for how long.
