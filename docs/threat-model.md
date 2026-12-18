# Threat model

What each party holds, who can take it, and what this build does not yet solve.

## Custody per role

| Role | Holds | Key held by | In this build |
| --- | --- | --- | --- |
| Motorist | prepaid balance in a one-way channel to the hub | the motorist | demo wallets are fnn nodes run by KARCIS (hosted, labelled) |
| Hub (operator / city's bank) | its side of the hub → supervisor channel; the motorists' spent balances | the operator | KARCIS server |
| Supervisor | supervisor share, on its own node | the supervisor | KARCIS server, own key |
| City | city share, on its own node | the city | KARCIS server, own key |
| Attendant | attendant share, on his own node, seconds after the payment | the attendant | KARCIS server, own key |

The point of the design is that no party holds another party's share: each share is a routing fee that settles on its owner's node inside the motorist's payment. In this hackathon build all nodes run on one server, so the server operator could in principle use any key. That is the main limitation; the next step is attendant nodes on the attendant's phone (a browser or mobile Fiber node) once hosted wallets are stable on Fiber.

## Attacks and failure cases

| Threat | Effect | Answer |
| --- | --- | --- |
| Stale fee after a regulation change | motorist overcharged | `max_fee_amount` = tariff − attendant share: Fiber refuses any route whose fees exceed it. Measured in M5 (overcharges must be 0). |
| Fee raised by a forwarding node outside the regulation | motorist overcharged | same cap; and the city and supervisor rates are public in the graph and in every receipt |
| A forwarding node holds the TLC and does not settle | payment stuck in flight | TLC expiry returns the funds; the wallet reconciles from `get_payment`; the receipt shows the state |
| Attendant node offline | payment cannot complete | the TLC fails back; nothing is charged; the wallet says so |
| Someone opens a second channel to an attendant to intercept or reroute | share could arrive by another route | attendant nodes run with auto-accept off and accept only the city's channel (`scripts/open-channels.ts`; Phase 2 test) |
| Counterparty publishes an old channel state | theft | fnn's built-in watchtower checks every 60 s |
| RPC exposed | full control of a node | RPC binds to 127.0.0.1; the browser only sees the API's responses; no RPC token or key reaches the front end |
| Public demo abused (split spam) | gossip budget used up | the city console refuses more than 10 fee updates per channel in 10 minutes; endpoints are rate-limited |
| Replay of a paid ticket | double charge | the API refuses a second payment for the same payment hash; Fiber will not pay a paid invoice twice |
| Attendant says a motorist did not pay | dispute at the kerb | both phones show the same 4-character match code, taken from the payment hash, and the public receipt shows the point, time and shares |
| Attendant asks for cash on top of a digital payment | motorist pays twice | the motorist reports it from the receipt ("the attendant still asked for cash"); the report and its outcome go into the city's audit ledger |
| Motorist reports a wrong or double payment | money must go back | the city refunds from its console: each party's share goes back to the hub as a real Fiber payment at fee 0 over the reverse direction of the same channels, and the bank returns the fare (simulated in this build). One report per payment; the decision and every refund leg are in the ledger |
| A refund is abused on the public demo | shares drained | rate-limited; a report is claimed before any money moves, so two clicks cannot refund it twice; a refund is sent only when the return route can carry all of it, and a partial one stays counted as income until it is retried, and a retry or a restart checks every earlier leg with its node first, so no leg is paid twice; in a deployment only the city role can resolve reports. The attendant sees every report against his payments, can answer once before the city decides, and a refunded payment is struck through on his screen and left out of his statement, its digest and the city's totals |

## Disputes and refunds

A Fiber payment cannot be reversed by the payer, so KARCIS treats refunds as new payments in the other direction. The motorist's prepaid channel is one-way (motorist to hub), so the refund cannot travel back over it; it stops at the hub, and the hub (the bank) pays the motorist back off-chain. In a pilot the same flow would credit the motorist's prepaid balance by the bank's top-up path. This build takes the attendant's share back on every refund, and says so on his screen. Policy questions for the city remain open: who decides, how fast, and whether the attendant's share should be taken back when the fault is not his. A pilot could refund from a city float instead and leave his share alone.

## Operator trust

The hub (the city's bank in the target design) issues and redeems the rupiah token and runs the hub. Motorists trust it to redeem tIDR; the city and supervisor trust it to redeem their shares. That is the same trust they place in a bank today, but the shares no longer pass through anyone else's account on the way.
