# Quest 2: project details

Numbers in `<!--k:...-->` markers are checked against `measure/results.json` by `tools/check-numbers.ts`. Remove the markers when you paste (most Markdown views hide them). Sources for every news figure are in `docs/evidence.md`.

## 1. Team update

N/A. Solo entry. I did the research, the Fiber node setup, the API and web app, the measurements and the docs myself.

## 2. Team name

KARCIS

## 3. Project overview

KARCIS is a way to pay for street parking in Indonesian cities where the parking fee is shared with the attendant. The motorist scans the QR code on the attendant's vest and pays from a prepaid balance. That one Fiber payment passes through the supervisor's node and the city's node on its way to the attendant's node. The supervisor and the city each keep their share as the routing fee for the hop they forward, and the attendant's invoice is for the attendant's share. So the attendant has the money a fraction of a second after the motorist pays, and the city never holds it.

The buyer would be the city transport agency (Dinas Perhubungan) together with its bank. The people using it are attendants, supervisors and motorists.

## 4. Problem

Surabaya has 1,749 registered parking attendants, and under the 2026 split they keep 40% of each fee. When a motorist pays digitally, the city collects the whole fee and transfers the attendant's share to a Bank Jatim account afterwards. The head of the transport agency put it as "at the latest 24 hours (H+1)". On 31 August 2026 attendants protested at city hall, and one of their demands was to get the digital share the same day, by 5 pm.

Many attendants still avoid non-cash payment. The city had to issue 900 vests with printed QR codes because some attendants said their phone was dead, and by June only 926 of the 1,749 were active in the digital system. Parking is the top complaint on the mayor's hotline (4,666 of 27,585 reports). Other cities lose most of their on-street revenue to cash: Semarang collected about 30% of its target in 2024, Batu 24%. On 16 December 2026 the mayor said vouchers will end and parking will be paid by QRIS or by a subscription.

## 5. Value proposition

The attendant holds the share seconds after the motorist pays, and the city never touches it. In my testnet runs the attendant's invoice showed Paid a median <!--k:headline.median_s-->0.42<!--/k--> s after the wallet sent the payment. Today the same share takes up to 24 hours. To be fair about the comparison: mine is a test token in a Fiber channel, theirs is rupiah in a bank account.

## 6. Target audience

The buyers are city transport agencies that run revenue-share street parking (Surabaya at 50/40/10, Sidoarjo at 60/40, Yogyakarta with about 700 points planned for digital payment) and the regional banks that already pay attendants. The users are attendants, the supervisors who coordinate them in the field, and motorists, especially regulars who would keep a prepaid parking balance.

It is not meant for malls or private car parks with salaried staff, or for cities that pay attendants a salary.

## 7. Market size

Research so far is desk research: Surabaya's own statements, news reports on the attendants' 31 August protest, and other cities' parking revenue targets. Every source is linked in https://github.com/Prashant-thakur77/karcis/blob/main/docs/evidence.md and the market section of the README (https://github.com/Prashant-thakur77/karcis#how-big-it-is).

The figures below are estimates, with the working shown so they can be checked.

TAM: on-street parking revenue in Indonesian cities that use revenue-share attendants. Surabaya put its 2025 figure at about Rp25 billion (in an advertorial). Semarang's target is Rp25 billion and Batu's Rp7 billion. If 30 comparable cities average Rp10 billion, about Rp300 billion a year passes through attendants.

SAM: the cities already moving to QRIS or digital parking (Surabaya, Sidoarjo, Yogyakarta, Semarang, Batu, Bogor), roughly Rp75 billion a year.

SOM: one pilot city within two years at full digital adoption. For Surabaya that is about Rp25 billion a year; a fee of 0.5% of each payment, taken out of the city's share, would bring in about Rp125 million a year.

## 8. Competition and why now

Today the attendant's share arrives by bank transfer after the city has collected it. Payment gateways do offer split payments, but their own documentation says the split happens after settlement, and one of them settles funds that are not routed the next day. I could not find a product that splits a single QRIS payment between payees at the moment of payment.

The timing is good because the city has just announced the end of vouchers and a move to QRIS or subscriptions. The part that is hard to copy is that the split is enforced by the payment route itself, and the regulation changes it directly through the channel fees. That needs a payment-channel network; a gateway would have to be trusted to do the split.

## 9. Product-market fit

Signs of fit would be attendants accepting digital payment without being forced (right now the city freezes permits and hands out QR vests), a rising share of each point's takings arriving digitally, regular motorists topping up their balance, and the agency spending less time on reconciliation and complaints. I have not measured any of these with real users yet.

## 10. Validation and traction

_Fill in only what real people said and did (see submission/interview-script.md). Do not invent quotes or numbers._

On the technical side: <!--k:m1.runs.0.n-->300<!--/k--> held-out payments on CKB testnet, <!--k:m1.runs.0.success_rate-->100%<!--/k--> successful, <!--k:m2.exact-->600<!--/k--> of <!--k:m2.checked-->600<!--/k--> split exactly to the rupiah, and <!--k:m2.overcharges-->0<!--/k--> overcharges.

## 11. UX, onboarding and go-to-market

The motorist sees the parking point, the tariff and where the money goes, and pays with one tap. Words like channel, node and fee stay out of the main flow and are one tap away for anyone curious. The prepaid balance can be the "subscription" the mayor announced: the city's bank funds it when the vehicle tax is renewed, or the motorist tops it up by QRIS.

To go to market I would sell to one agency and its bank together, and pilot one street such as Jl. Tunjungan with attendants from the association that already supports digital parking (API, about 150 members). Then grow point by point.

## 12. Revenue model

These are assumptions, not tested prices: either a fee of 0.5% per payment taken from the city's share, or a monthly licence per parking point. Selling to a city agency and its bank is slow and depends on relationships. There are no token incentives.

## 13. Fiber use and system design

The route is motorist (one-way prepaid channel) → hub (operator or bank, fee 0) → supervisor (111,111 ppm) → city (1,250,000 ppm for the 50/40/10 split) → attendant. The attendant's invoice covers the attendant's share. The supervisor's and the city's shares are the routing fees their nodes keep.

Fiber puts no cap on a fee rate and rounds each fee up, so I round the rates down, and every share comes out exact. An exhaustive test over every whole-percent split confirms it (docs/fee-math.md). Payments go through `send_payment` with `max_fee_amount` set to the tariff minus the attendant's share, so a stale fee makes the payment fail instead of overcharging. `send_payment_with_router` fails on this route because it has no fee budget.

The city changes the regulation with `update_channel`. My nodes gossip every second instead of every 20, wallets wait until their graph shows the new fee, and the city console refuses more than 10 fee updates per channel in 10 minutes. Each attendant accepts exactly one inbound channel, from the city. Cash-out and redemption run back to the hub at fee 0, so the same channels carry the next day's payments.

Proof: route and sequence diagrams in the README (https://github.com/Prashant-thakur77/karcis#how-it-uses-fiber), the fee maths and its exhaustive test (https://github.com/Prashant-thakur77/karcis/blob/main/docs/fee-math.md), measured results (https://github.com/Prashant-thakur77/karcis/blob/main/docs/results.md), and the live demo (https://karcis.prashantthakur.dev).

## 14. Technical implementation and roadmap

The stack is fnn v0.10.1 (8 nodes, each with its own key), TypeScript, a Fastify and SQLite API, a React web app, and @ckb-ccc/core for keys and the tIDR token.

Live on testnet: every payment, split change, quota switch, cash-out and receipt. Two rule-based agents run on the same route: a delivery bike that pays its own parking within a budget, and a keeper that divides the cash-out room between attendants. Each attendant also gets a 30-day income statement that a lender can check against the public receipts.

Mocked: the rupiah token (tIDR is a test xUDT), top-ups, the bank transfer after a cash-out, and the hosted demo wallets.

Next: attendants keeping their own keys on their phones, a licensed rupiah stable asset on mainnet, and a pilot street with one city.

## 15. Security, regulation and risks

Each share settles on its owner's node, so in the design nobody holds anyone else's money. In this build, though, every node runs on one server, and that is the biggest gap (docs/threat-model.md). The fee cap means a wrong or stale fee can only make a payment fail, never overcharge. RPC is bound to localhost and never reaches the browser.

On regulation: payments in Indonesia must be in rupiah, a rupiah token needs a licensed issuer, and regional revenue normally goes through the regional treasury account. Whether the attendant's share may bypass that account is an open legal question (docs/regulation.md). I need Indonesian legal advice before any pilot.
