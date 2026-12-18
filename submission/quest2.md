# Quest 2: project details (draft, rewrite in your own words before pasting)

Numbers in `<!--k:...-->` markers are checked against `measure/results.json` by `tools/check-numbers.ts`. Remove the markers when you paste (they are invisible in most Markdown views).

## 1. Team update

_Your decision: who does what. A teammate is needed for Best Team and post-hackathon support._

## 2. Team name

_Your choice._

## 3. Project overview

KARCIS is a street-parking payment for Indonesian cities that share parking fees with attendants. The motorist scans the QR on the attendant's vest and pays from a prepaid balance. One Fiber payment carries the money through the supervisor's and the city's nodes to the attendant's node, and each of the first two keeps its share as the routing fee for the hop it forwards. The attendant holds his share on his own node a fraction of a second after the motorist pays, and the city never holds it. The buyer is the city transport agency (Dinas Perhubungan) and its bank; the users are attendants, supervisors and motorists.

## 4. Problem

Surabaya pays its 1,749 registered attendants 40% of each parking fee (2026 split, E2). For digital payments the city collects the whole fee and transfers the attendant's share to his Bank Jatim account later: "at the latest 24 hours (H+1)", according to the agency head (E4, E5). On 31 August 2026 attendants protested at city hall and asked for the digital share to be paid the same day by 5 pm (E3). Attendants still dodge non-cash payment: the city issued 900 vests with QR codes because some said their phone was dead (E6), and by June only 926 of 1,749 were active in the digital system (E7). Parking is the top complaint on the mayor's hotline (4,666 of 27,585 reports, E8). Other cities lose most of their on-street revenue: Semarang collected about 30% of its target in 2024 (E15), Batu 24% (E16). On 16 December 2026 the mayor announced that vouchers will end and parking will be paid by QRIS or by a subscription (E9).

## 5. Value proposition

Attendants hold their share seconds after the motorist pays, and the city never holds it. On our testnet runs the attendant's invoice read Paid a median <!--k:headline.median_s-->0.42<!--/k--> s after Pay, against "within 24 hours" today.

## 6. Target audience

Buyer: city transport agencies that run revenue-share street parking (Surabaya 50/40/10, Sidoarjo 60/40, Yogyakarta with about 700 points planned digital, E2, E13, E14) and the regional banks that already pay attendants. Users: attendants, supervisors (field coordinators) and motorists, especially regular motorists who would hold a prepaid parking balance. Not for: gated malls and private car parks with salaried staff, or cities that pay attendants a salary.

## 7. Market size

All figures are estimates; formulas stated so they can be checked.

- TAM: on-street parking revenue in Indonesian cities that use revenue-share attendants. Surabaya alone collected about Rp25 billion in 2025 (E7, advertorial figure); Semarang's target is Rp25 billion (E15), Batu's Rp7 billion (E16). Assuming 30 comparable cities at an average Rp10 billion: about Rp300 billion a year flowing through attendants.
- SAM: cities already moving to QRIS or digital parking (Surabaya, Sidoarjo, Yogyakarta, Semarang, Batu, Bogor): about Rp75 billion a year.
- SOM: one pilot city in two years at full digital adoption: Surabaya, about Rp25 billion a year; at a 0.5% per-payment fee from the city's share, about Rp125 million a year in revenue.

## 8. Competition and why now

Today the attendant's share is paid by bank transfer after the city collects (H+1, E4, E5). Payment gateways offer split payments, but they split after settlement: Xendit applies split rules once funds settle (E18), DOKU's collect-and-route splits at settlement after its fee, and unrouted funds settle H+1 (E19). We found no product that splits a single QRIS payment between payees at the moment of payment (E20). Why now: the city has just announced the end of vouchers and a move to QRIS or subscription (E9, 16 Dec 2026). Hard to copy: in KARCIS the split is enforced by the payment route itself and changed by the regulation, which only a payment-channel network can do; it needs no trusted splitter in the middle.

## 9. Product-market fit

What would show fit: attendants keep accepting digital payment without enforcement (today the city has to freeze permits, E5, and hand out QR vests, E6); a rising share of a point's takings going digital; repeat motorists topping up their prepaid balance; and the agency spending less time on reconciliation and complaints (E8). We have not measured these with real users yet.

## 10. Validation and traction

_Fill in only what real people said and did (see submission/interview-script.md). Do not invent quotes or numbers._

Technical validation so far: <!--k:m1.runs.0.n-->300<!--/k--> held-out payments on CKB testnet, <!--k:m1.runs.0.success_rate-->100%<!--/k--> successful, <!--k:m2.exact-->300<!--/k--> of <!--k:m2.checked-->300<!--/k--> split exactly to the rupiah, <!--k:m2.overcharges-->0<!--/k--> overcharges.

## 11. UX, onboarding and go-to-market

The motorist sees three things: the point, the tariff and where the money goes; one tap pays. Channel, node and fee words stay out of the main flow and sit one tap away. The prepaid balance is the "subscription" the mayor announced: the city's bank funds it at vehicle-tax renewal or by QRIS top-up. Go-to-market: sell to one agency and its bank together, pilot one street (for example Jl. Tunjungan) with attendants from the association that already supports digital parking (API, about 150 members, E10), then expand point by point.

## 12. Revenue model

Assumptions, not tested prices: a per-payment fee taken from the city's share (0.5%), or a monthly licence per parking point. Customer acquisition is a government sale through the agency and its bank, so slow and relationship-driven. No token incentives.

## 13. Fiber use and system design

Route: motorist (one-way prepaid channel) → hub (operator/bank, fee 0) → supervisor (fee 111,111 ppm) → city (fee 1,250,000 ppm for 50/40/10) → attendant. The attendant's invoice is for his share; the supervisor's and city's shares are the routing fees their nodes keep. Fiber has no cap on a fee rate and rounds each fee up, so we round the rates down and every share is exact (exhaustive test over every whole-percent split, docs/fee-math.md). Payments use `send_payment` with `max_fee_amount` = tariff − attendant share, so a stale fee fails safely; `send_payment_with_router` fails on this route because it has no fee budget. Regulation changes use `update_channel`; our nodes gossip every 1 s instead of 20 s, wallets wait until their graph shows the new fee, and the city console refuses more than 10 fee updates per channel in 10 minutes. Each attendant accepts exactly one inbound channel, from the city. Cash-out and redemption run back to the hub at fee 0, so the same channels serve the next day. Repo: _link_.

## 14. Technical implementation and roadmap

Stack: fnn v0.10.1 (8 nodes, each with its own key), TypeScript, Fastify and SQLite API, React web app, @ckb-ccc/core for keys and the tIDR token. Live on testnet: every payment, split change, quota switch, cash-out and receipt. Mocked: the rupiah token (tIDR is a test xUDT), top-up, the bank transfer after cash-out, and hosted demo wallets. Next: attendants holding their own keys on their phones, a licensed rupiah stable asset on mainnet, and a pilot street with one city.

## 15. Security, regulation and risks

Custody: each share settles on its owner's node, so no party holds another's money; in this build all nodes run on one server, which is the main gap (docs/threat-model.md). The fee cap means a wrong or stale fee can only make a payment fail, never overcharge. RPC is bound to localhost and never reaches the browser. Regulation: payments in Indonesia must be in rupiah; a rupiah token needs a licensed issuer; and regional revenue normally goes through the regional treasury account, so whether the attendant's share can bypass it is an open legal question (docs/regulation.md). We need Indonesian legal advice before any pilot.
