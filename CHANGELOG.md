# Changelog

All releases run on Fiber fnn v0.10.1 on CKB testnet. tIDR is a test token throughout.

## v0.14.0 · clearer failures, any day, more Indonesian

- A payment that cannot get through now says which side is short: the motorist's prepaid balance (top up first) or the city's channel to that attendant (the city tops it up, or the attendant cashes out). Both say nothing was charged.
- Supervisor: a day picker to look back at any earlier day in WIB (`GET /api/supervisor?day=YYYY-MM-DD`), with a way back to today.
- The whole site in Indonesian, not only the role screens: the home page, How it works, Measured, About, the live demo, the network map, the agents page with its decision log, Check it live (claims, methods and results), Split any fee, the impact calculator, the header, menu and footers, the route diagram and status badges, and the server's error messages for refunds, replies and failed payments. The developer page stays in English. "Mocked" is "disimulasikan" everywhere.
- The language switch stays readable while the menu is open.
- Tests: 79 unit and contract tests (supervisor day added); 40 of 40 routes in English and 40 of 40 in Indonesian (`routes.mjs --lang id`, which caught /impact overflowing a 360 px phone); 10 of 10 role checks.

## v0.13.0 · top up, simulated

- Motorist top-up, simulated end to end: the wallet's Top up opens a sheet to pick Rp20.000, Rp50.000 or Rp100.000, shows a sample payment code stamped SAMPLE with a 5-minute validity, and a button to simulate the bank receiving it. The code holds plain text, so a real banking app cannot pay it. No QRIS provider is connected and no money moves; the balance does not change, and the screen says why.
- Each simulated top-up is recorded: `POST /api/motorist/:id/topup`, a "Top-up requests" list on the operator page, and a `topup_simulated` line in the city's audit ledger.
- Tests: 78 unit and contract tests (top-up amounts, wallets and the ledger line); a role check that tops up in the browser and finds the request on the operator page (10 of 10).

## v0.12.1 · refunds survive a restart

- Every refund leg is recorded with its report. A retry, or a restart mid-refund, checks each earlier leg with the sending node before sending anything, so a leg that went through is never paid twice, and a report left claimed by a restart comes back retryable instead of stuck. A retry waits while a leg is still in flight.
- A partial refund records that the bank's transfer to the motorist waits until every share is back.
- Operator: old prepaid channels of a wallet that has another funded channel are folded into a "no action needed" line, so the attention list shows only what needs doing.
- Tests: 76 (restart recovery added).

## v0.12.0 · the operator can act

- Operator: a "Needs attention" list (offline nodes, low or empty channels with what refills each, and a return route too full for cash-outs) and a button that runs the liquidity keeper and shows what it did. The keeper now counts every prepaid channel of a wallet.
- City screen in Indonesian: headings, figures, the split editor and the revenue table.
- Supervisor: redeems their own share to the bank from their own page (the bank leg is mocked). The balance shown is labelled for what it is: what can go back to the bank now, not earnings.
- Return liquidity: the operator can advance float from the hub to the supervisor over their channel (a real Fiber payment at fee 0, recorded as an advance in the ledger), so cash-outs and refunds can travel back before enough parking payments have flowed forward. On testnet an advance of Rp100.000 took the return room from Rp2 to Rp68.402. The keeper now leaves Rp20.000 of room free for refunds and redemptions.
- Refunds are safer: a report is claimed before any money moves, so two clicks cannot refund it twice; a refund is sent only when the return route can carry all of it; a partly refunded payment stays counted as income and the city can retry the failed legs.
- The motorist's history marks refunded and reported payments; /receipts and /how fit a phone; the city's redeem amount can be set and a failed redeem shows as failed; operator transfers show their date.
- The rest of the city screen in Indonesian: the split editor and its confirmation, the report queue and the audit export.
- Tests: 75 unit and contract tests (concurrent and partial refunds added); 40 of 40 routes; 9 of 9 role checks.

## v0.11.0 · refunds count, every role can read it

- Refunds now count everywhere: a refunded payment is left out of the attendant's earnings, the income statement and its digest, the supervisor's and the city's totals and the daily CSV (which gains a `refunded` column). It is struck through in the attendant's feed and marked "paid, then refunded" on the receipt and the receipts list. `/verify` fails a statement line that was refunded.
- Attendants see every report against their payments and can answer once before the city decides; the city sees the answer in its queue, and the supervisor sees open reports per point.
- Fixed: the motorist's balance read only one of their prepaid channels, so it did not drop after a payment. It now adds up all of them, and the low-balance check uses the largest one, since one payment travels over one channel.
- Indonesian on the supervisor screen and the receipt, and the language switch now shows on phones. The wallet remembers the last vehicle class.
- Phones: wide tables on the city, supervisor and receipt screens turn into one card per row.
- Plainer words on the city screen (no "gossip budget"), dates in the regulation history, WIB times on `/check`, and the city's page redeems only the city's own share.
- New `docs/pilot.md`: onboarding an attendant, who may press which button, liquidity and who pays for it, QRIS top-up, cash leakage, refunds and data.
- Softer claims where an outside review found them too strong: the browser time from Pay to Paid is about 1.1 to 1.4 s, not "under a second"; `/verify` says the receipts are KARCIS's record; the README says the city pre-funds the attendant's channel.
- Tests: 74 unit and contract tests (refund netting, the attendant's answer); every route at phone and desktop size (40 of 40); role checks against the live testnet (9 of 9).

## v0.10.0 · ready for the kerb

- Match codes: the motorist's paid screen, the attendant's screen, the receipt and every list show the same 4-character code for a payment, so both sides can agree at the kerb that it went through.
- Attendant: a full-screen "Show my QR" for the motorist to scan, a large PAID flash with vibration (and an optional sound) the moment a payment lands, and a "Your money" card that says what was earned today, what can be cashed out now and why the rest waits.
- Motorist: in-app QR scanning on every phone browser (a JavaScript decoder where the browser has no barcode reader, as on iPhone), a ticket countdown, plain messages for a low balance, an expired ticket or no signal, and a receipt that can be shared to WhatsApp or copied.
- Disputes: a motorist can report a problem from the receipt; the city refunds from its console, sending each party's share back to the hub as real Fiber payments at fee 0 (the bank's transfer to the motorist is simulated), or rejects it. Every report and decision is in the audit ledger.
- City: the split editor starts from the split in force and asks for confirmation with before and after amounts; the audit ledger now covers paid and failed payments, cash-outs, redemptions, refunds, regulation changes and disputes with WIB and UTC times for any date range, plus daily totals per point.
- Supervisor: motorbikes and cars per point, whether each attendant's node is up, the last payment time, and points quiet for two hours.
- The site installs as a phone app with shortcuts per role, opens offline, and keeps each screen's last figures with the time they were read; pages that can't load say so and offer a retry.
- Indonesian: the motorist and attendant screens and the server's messages are translated, a phone set to Indonesian opens in Indonesian, and the page language follows the switch.
- Fixed: the vest page for an attendant ID showed the first attendant's QR; it now finds the right one or says it doesn't exist.
- Docs: a role-by-role guide and an Indonesian summary in the README, the dispute policy in the threat model, and the home page now says that all nodes run on one server.
- Tests: 71 unit and contract tests; every route at phone and desktop size (40 of 40); a new role-by-role check against the live testnet (9 of 9).

## v0.9.0 · see the network, size the change

- New page `/network`: a live map of the 8 nodes and their channels. Each link shows its fee rate and how its balance sits, read from the nodes; each payment is drawn hop by hop across the route with what every node gained. Select a node to see its public key and channels with their funding transactions. On phones the route runs top to bottom.
- New page `/impact`: a calculator for a city. It starts on Surabaya's sourced figures (1,749 attendants, about Rp25 billion a year, the 40% share, up to 24 hours' wait) and shows the attendants' yearly share, what one attendant earns on an average day, how much of their money the city holds at once, the channel liquidity and CKB it would take, and the fee. Every output is an estimate with its working shown; the payment time and CKB per channel are measured.
- The liquidity endpoint now returns each channel's fee rate and pending payments.
- Tests: the every-route browser check covers 19 routes (38 of 38).

## v0.8.0 · check it yourself

- New page `/check` and endpoint `GET /api/v1/selfcheck`: eight of the project's main claims re-tested live every time, against the running nodes (keys, channels, fee rates, RPC binding), a public CKB testnet RPC (funding transactions) and the stored receipts (exactness, overcharges, speed). Each line says how it was checked. A button pays Rp2.000 on testnet and runs the checks again with that payment included.
- Every page footer shows how many of those claims hold right now and links to `/check`.
- `GET /api/v1/openapi.json`: an OpenAPI 3.1 description of the public API.
- The site now reads without JavaScript: a plain summary with links in the page itself, `llms.txt`, `sitemap.xml`, `robots.txt`, structured data and a link preview image.
- The public demo moved from a laptop to a cloud server, with the nodes, the API and the tunnel as system services that come back after a restart.
- README: a five-minute table of claims and how to check each one, and a map of where each judging question is answered.
- Tests: 66 unit and contract tests pass (the self-check reports failures instead of hiding them when nodes are down); the every-route browser check covers 17 routes (34 of 34).

## v0.7.0 · for developers

- New package `fiber-split` ([on npm](https://www.npmjs.com/package/fiber-split)): plans a split of one Fiber payment between 2 to 8 parties (fee rate per forwarding node, exactness, nearest exact prices, fee budget, ready-to-send RPC params), with a command line tool and a small fnn JSON-RPC helper. No dependencies. The tarball is attached to this release.
- New public endpoint `GET /api/v1/split`, open to any origin and rate-limited.
- New page `/developers`: a live playground for the split API, install and usage, and every public read endpoint.
- Tests: the package matches the live fee maths on every whole-percent three-party split; 64 unit and contract tests pass and the every-route browser check covers 16 routes (32 of 32).

## v0.6.0 · beyond parking

- New page `/uses`: design a shared fee for any three parties on the KARCIS route, with presets for a motorbike taxi fare, a tourist village ticket, a minibus fare and a street performer's tip. It shows each hop's fee rate, whether every share is exact (with the nearest exact prices when not), the payer's fee cap and the Fiber settings to run it. Only parking is live on testnet.
- The demo video is linked from the README and the quest answers.
- The every-route browser check covers 15 routes (30 of 30 pass).

## v0.5.2 · public repo

- CI installs cleanly (the esbuild install script is allowed) and runs green on GitHub.
- Unknown API paths answer with a JSON 404 even when the web app has not been built.
- README badges for CI, the latest release and the live demo.
- Quest answers rewritten for a solo entry, with the repo link and the agents, statement and verify features.

## v0.5.1 · review fixes

- A changed split on the shared public demo goes back to 50/40/10 after 15 minutes; the city console says when.
- The README states plainly that every node runs on one server and that the headline compares a test token in a channel with rupiah in a bank.
- The latency is labelled as timed from the wallet's `send_payment` call; the browser click-to-paid time is given beside it.
- The quota table in the results is labelled simulated, with the live testnet check after it.
- The keeper run that cashed out three attendants on testnet is now part of the measurements.
- The API contract tests get more time to start the app on a cold run.

## v0.5.0 · income you can prove

- Each attendant page has a 30-day income statement: takings per day, payments, days worked, and a CSV download with a SHA-256 digest of the payment hashes.
- New page `/verify`: a lender drops in the CSV, the browser recomputes the digest and checks every line against its public receipt and the attendant node's balance change. A button shows the same check catching an edited amount.
- Statement API with contract tests (empty statement digest, CSV header, window bounds).

## v0.4.0 · agents, tests and load

- Fleet agent: a delivery bike pays parking from its own wallet within a shift budget, a per-stop limit and a wallet floor, and checks every ticket against the published split before paying. Refusals are logged with their reason.
- Liquidity keeper: splits the cash-out room between attendants in proportion to what each holds, skips dust, warns when a channel is running low, and can run every 10 minutes.
- New page `/agents` with a live decision log and links to each receipt.
- API contract tests: every write route refuses bad input with 400 before a node is called; unknown API paths return JSON 404; limits answer 429 in JSON.
- Browser check of all 13 routes at 360 px and 1440 px with axe-core. It found keyboard-unreachable scrolling tables, a link whose spoken name did not match its text, and low-contrast share labels; all fixed.
- CI on every push: type check, unit and contract tests, web build, number check.
- Measurements M11 (agents) and M12 (public site and API limiter under load).
- Fixed: the motorist balance on `/stage` no longer gets cut off on wide screens.

## v0.3.0 · the public site

- The site was redesigned as a printed parking ticket: a tear-to-pay hero, story pages (`/how`, `/proof`, `/about`) and a full-screen menu.
- Live at https://karcis.prashantthakur.dev through a Cloudflare tunnel. Node RPC stays on 127.0.0.1.
- Live failure tests on testnet (9 cases): double pay, expired and unknown tickets, a disabled hop, a stopped attendant node, the gossip budget, an inexact split and a payment left pending.
- Cash-outs are capped at the room the reverse hops can forward, and the refill loop measurement was re-run.
- Fixed: a stopped attendant node now gives a clean refusal instead of a server error; an invalid split returns 400 instead of 500.
- Assets are served pre-compressed (brotli and gzip). Mobile Lighthouse scores are 90 to 98 for performance and 100 for accessibility and best practices.

## v0.2.0 · every role and the measurements

- API and web app for every role: motorist wallet, attendant, supervisor, city console (split editor, quota mode, redemption) and operator.
- Public receipts, each share read back from its owner's node with `list_channels`.
- Measurement harness M1 to M10: latency, exactness, fee changes at two gossip intervals, the stale-fee guard, quota mode, load, soak, liquidity and on-chain cost. Also the negative result: the payer lockout after a refused stale payment.
- Docs: architecture, fee maths, runbook, threat model, regulation, evidence, and a script that checks every number in the docs against `measure/results.json`.

## v0.1.0 · one payment, three shares

- Fee maths with an exhaustive test over every whole-percent split and every tariff from Rp1.000 to Rp10.000.
- Typed client for the fnn JSON-RPC.
- Eight testnet nodes with their own keys, the tIDR xUDT token, the channels, and the first Rp2.000 payment that splits 800 / 1.000 / 200 inside one Fiber payment.
