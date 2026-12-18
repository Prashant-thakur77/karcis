# Quest 3: project submission

## 1. Pitch

Surabaya's parking attendants get their 40% a day after the city collects it, and on 31 August they protested to be paid the same day. KARCIS splits each parking payment between the attendant, the supervisor and the city inside one Fiber payment. In <!--k:m1.runs.0.n-->300<!--/k--> testnet payments the attendant's share landed on the attendant's own node a median <!--k:headline.median_s-->0.42<!--/k--> s after the wallet sent it.

## 2. Demo video

https://youtu.be/tCHCenGZP5Y

The film follows one complete journey: scan the vest, pay Rp2,000, and watch the attendant, supervisor and city screens change together. Then the city changes the split and the next car pays the new way, and the receipt shows every hop. The mocked steps (top-up, the bank cash-out and the tIDR token) are labelled on screen.

## 3. Hosted demo and testing instructions

Judge page: https://karcis.prashantthakur.dev. Nothing to install and no account needed; it works in Chrome, Firefox or Safari. Code: https://github.com/Prashant-thakur77/karcis

1. Open https://karcis.prashantthakur.dev/stage. You will see a motorist wallet, the attendant's phone, the supervisor and the city side by side.
2. On the motorist phone pick Jl. Tunjungan and Motorbike, tap Get ticket, then Pay Rp2.000. The wallet is a demo motorist node on CKB testnet.
3. The attendant goes up by Rp800, the supervisor by Rp200 and the city by Rp1.000.
4. Tap Public receipt to see the payment hash, what each hop carried and kept (read back from each node), the fee rates and the node public keys.
5. Open https://karcis.prashantthakur.dev/city, choose 40/50/10 and tap Change the regulation. Back on the stage, pay for a car (Rp5.000): the attendant gets Rp2.500, the city Rp2.000 and the supervisor Rp500. The demo is shared by every judge, so the split goes back to 50/40/10 by itself after 15 minutes.
6. Optional: on https://karcis.prashantthakur.dev/agents, send the fleet bike on a 4-stop ride. With a Rp6.000 budget it pays three stops and refuses the fourth. On https://karcis.prashantthakur.dev/verify, check Pak Darto's income statement, then try the copy with one edited line and see it fail.

Every receipt so far: https://karcis.prashantthakur.dev/receipts

## 4. What works now and what comes next

Working on CKB testnet: payments over 4 hops between 8 fnn v0.10.1 nodes with separate keys, exact splits (<!--k:m2.exact-->600<!--/k-->/<!--k:m2.checked-->600<!--/k--> measured), regulation changes through `update_channel`, quota mode, cash-out and redemption back to the hub at fee 0, and public receipts. A fee cap turns a stale fee into a refused payment instead of an overcharge. On top of that: a fleet agent that pays parking within a budget, a keeper that splits the cash-out room fairly, and a 30-day income statement that a lender can verify line by line against the receipts. The /uses page applies the same route to other fees that three parties share, such as a motorbike taxi fare or a village entry ticket, and works out the exact Fiber settings for each. Only parking runs on testnet; the rest is the same maths as a calculator. For other developers the split maths is a package, fiber-split, with a command line tool and a public API (https://karcis.prashantthakur.dev/developers).

Mocked: tIDR is a test token, not rupiah. Top-ups and the bank transfer after a cash-out are simulated. Judge wallets and all role nodes are hosted by me on one server.

Next: attendants keeping their own keys on their phones, a licensed rupiah asset, and a one-street pilot with a city agency and its bank.

User testing since Quest 2: _fill in from real testers only._
