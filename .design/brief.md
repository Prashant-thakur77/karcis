# KARCIS site brief

## Subject
KARCIS is a street-parking payment for Surabaya. A motorist scans the code on the attendant's vest and pays Rp2,000 (motorbike) or Rp5,000 (car) in one Fiber payment on CKB testnet. The route (motorist → hub → supervisor → city → attendant) splits it while it travels: the attendant (jukir) holds his 50% on his own node about 0.42 s later, the city and the supervisor keep theirs as routing fees. The city changes the split by changing one fee rate. Today the attendant waits a day for his share via the city, and in August 2025 attendants protested for same-day pay.

## Audience
1. Hackathon judges (Nervos / Fiber team, CKB community). Desktop, English, technical; they spend 2-5 minutes, often only on the home page. They must see: it is real (testnet, receipts, measured numbers), it is a real use case (Surabaya, jukir, regulation), and they can try it in 60 seconds.
2. Later: Surabaya city staff, jukir, motorists. Phone, Bahasa Indonesia, bright sun.

## One job
Make a judge press "Try the 60-second demo" and watch one payment split into three wallets, then trust the numbers.
Primary CTA: Try the demo (/stage). Secondary: Read a real receipt (/receipts), How it works.

## The subject's world
Surabaya street parking: orange and yellow vests with a printed number, paper parking tickets (karcis parkir) torn off a perforated pad, printed in one or two inks with a serial number and the tariff, stamped by the agency; whistles; hand signals ("terus, terus... stop"); coin and small-note change; motorbikes in rows on Jl. Tunjungan in front of colonial shopfronts; Suroboyo Bus; Batik Semanggi (the clover motif of Surabaya batik); green-and-white city signage; tropical sun, rain in the afternoon.
Motion of this world: tear (a clean pull along a perforation), stamp (press, then settle), wave a car back in short steps, coins dropping and stacking, a whistle's short bursts.
Sounds: whistle, tear of paper, stamp thud, motorbike idle. (Sound only behind a toggle, off by default.)

## Dials
CRAZINESS 8, MOTION 8, DENSITY 4, ART 7, PLAY 8, CALM 7. App screens (wallet, attendant, city console): CRAZINESS 3, MOTION 3, CALM 8.

## Hard constraints
- Stack stays: Vite + React 19 + react-router in apps/web, served by the Fastify API on the same origin with COOP/COEP headers (so no third-party iframes or cross-origin assets without CORP; self-host fonts and media).
- Live data must keep working: SSE /api/events, /api/results, /api/receipts, the wallet pay flow, the role consoles, and the e2e flow (stage → Get ticket → Pay → "✓ Paid" → receipt).
- Every number shown comes from /api/results (measure/results.json). Mocked steps are labelled "mocked".
- No credits or attribution anywhere. No official Surabaya city logo or real agency marks.
- Deadline: Fri 18 Dec 2026 23:59 UTC. The site must be shippable in a few hours.
- Performance: Lighthouse mobile 85+, CLS < 0.1; bundle kept small (GSAP + Lenis are fine).

## Sitemap draft
- / Home: the whole story in one scroll (problem, one tap, the split travelling, live numbers, try it).
- /how How it works: route, fee maths, regulation change, the stale-fee guard.
- /stage Live demo: the four phones side by side (existing).
- /receipts and /receipt/:hash: public receipts (existing).
- /proof Measured: every number from results.json with charts and the negative result.
- /city /attendant/:id /supervisor /operator /pay /vest: the working app screens (existing, calm).
- /about Why Surabaya: the attendants, the regulation, what is mocked, what comes next.
- 404 designed.
