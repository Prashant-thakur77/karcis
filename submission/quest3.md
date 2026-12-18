# Quest 3: project submission (draft, rewrite in your own words before pasting)

## 1. Pitch

Surabaya's parking attendants get their 40% a day after the city collects it, and on 31 August they protested for same-day pay. KARCIS splits each parking payment between attendant, supervisor and city inside one Fiber payment, so the attendant holds his share on his own node a median <!--k:headline.median_s-->0.42<!--/k--> s after the motorist pays (<!--k:m1.runs.0.n-->300<!--/k--> testnet payments).

## 2. Demo video

_YouTube link._ One complete journey: scan the vest, pay Rp2,000, the attendant, supervisor and city screens change at once; the city changes the split and the next car pays the new way; the receipt shows every hop. Mocked steps (top-up, bank cash-out, the tIDR token) are called out on screen.

## 3. Hosted demo and testing instructions

Judge page: https://karcis.prashantthakur.dev (no install, no account; Chrome, Firefox or Safari).

1. Open https://karcis.prashantthakur.dev/stage. It shows a motorist wallet, the attendant's phone, the supervisor and the city side by side.
2. In the motorist phone pick Jl. Tunjungan and Motorbike, tap Get ticket, then Pay Rp2.000. The wallet is a demo motorist node on CKB testnet.
3. Watch the attendant go up by Rp800, the supervisor by Rp200 and the city by Rp1.000.
4. Tap Public receipt: payment hash, what each hop carried and kept (read back from each node), fee rates, and node public keys.
5. Open https://karcis.prashantthakur.dev/city, choose 40/50/10 and tap Change the regulation. Go back to the stage and pay for a car (Rp5.000): Rp2.500 attendant, Rp2.000 city, Rp500 supervisor. Set 50/40/10 again when you are done so the next judge starts from the 2026 split.

All receipts: https://karcis.prashantthakur.dev/receipts

## 4. What works now and what comes next

Works on CKB testnet: payments over 4 hops between 8 fnn v0.10.1 nodes with separate keys; exact splits (<!--k:m2.exact-->600<!--/k-->/<!--k:m2.checked-->600<!--/k--> measured); regulation changes by `update_channel`; quota mode; cash-out and redemption back to the hub at fee 0; public receipts; a fee cap that turns a stale fee into a refused payment instead of an overcharge.

Mocked: tIDR is a test token, not rupiah; top-up and the bank transfer after cash-out are simulated; judge wallets and all role nodes are hosted by us.

Next: attendants holding their own keys on their phones; a licensed rupiah asset; a one-street pilot with a city agency and its bank.

User testing since Quest 2: _fill in from real testers only._
