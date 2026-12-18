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

## Operator trust

The hub (the city's bank in the target design) issues and redeems the rupiah token and runs the hub. Motorists trust it to redeem tIDR; the city and supervisor trust it to redeem their shares. That is the same trust they place in a bank today, but the shares no longer pass through anyone else's account on the way.
