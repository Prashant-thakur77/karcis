# KARCIS design system: "Karcis Lunas"

A Surabaya parking ticket on screen: flat two-ink print on ticket stock, chapters in one ink each, the tariff set huge, and the payment as a ticket you tear off the pad, with the split landing as three rubber stamps.

## Taste (from taste.md)
IS street-honest, exact, warm and quick. NEVER crypto-casino, government-grey, cute.
Motion is snappy and mechanical with a paper settle. Material: ticket stock, offset ink, rubber stamp, perforation, numbering machine.
Lines not to cross: no fake official seals, no dark default, no moving numbers people are reading, no art behind body text, no number that is not from results.json, mocked parts always labelled.

## Tokens
Colour (light only; sampled sources in world.md)
- --paper #F6F0E1 ticket stock (ground) · --card #FFFBF1 raised · --paper-2 #EFE6D2 inset · --line #D9CDB4
- --ink #23201A asphalt ink · --ink-2 #4A4336 · --ink-3 #6E6552 quiet (4.6:1 on paper)
- --vest #F26A1B vest orange (chapter ink, attendant fill) · --att #C4480A attendant text form
- --city #00845A Surabaya-bus green · --sup #4B3B8F stamp violet · --red #C8202F numbering red · --pink #F4C9C4 pink ticket stock · --kerb #F2C230 kerb yellow
- Roles never change meaning: attendant = vest orange, city = green, supervisor = violet, hub = ink-3.
- Proportion: ~70 paper, ~20 ink, ~10 orange plus one role colour per view.
Type
- Display: Archivo variable at width 62 (condensed), weight 800-850, uppercase, line-height 0.86, tracking -0.01em. Hero clamp(64px, 11vw, 190px); chapter titles clamp(72px, 19vw, 300px); h2 clamp(40px, 6vw, 96px).
- Text: Archivo width 100, weight 400/600, 18px story body (17 on phone), line-height 1.55, max 62ch. App screens 16px.
- Numbers: DM Mono 400/500, tabular; serials in --red.
Space: 4/8/12/16/24/32/48/72/120. Radius 0 for print surfaces (tickets, chapters), 10px only for app-screen controls. Borders 2px ink.

## Motion
Durations: snap 150 ms · ui 300 ms · reveal 600 ms · show 1200 ms. Easings: press = cubic-bezier(.33,0,0,1) (UI, hovers), tear = expo.out cubic-bezier(.19,1,.22,1) (reveals, the tear), stamp = power4.in down then back.out(3) 120 ms settle. Staggers 40-60 ms.
Reduced motion: no travel, no falling letters, no scrub; stamps appear in place; everything readable at once.
Page transitions: View Transitions; the old page tears off upward along a perforated edge (clip-path), 450 ms tear ease.

## Home motion score
1. Hero (vest orange ground): headline lines rise from masks (600 ms, 60 ms stagger); the ticket drops onto the pad with a stamp settle. Idle: the ticket's serial ticks with every real payment (SSE). Play: drag or click the stub to TEAR; the torn ticket flies off and three stamps (Rp800 attendant, Rp1.000 city, Rp200 supervisor) slam onto the page in route order with the real latency. Keyboard: Enter on "Tear to pay".
2. ROUTE chapter (ink ground): giant title; the four hops as a hover/scroll list; the active hop dot travels; each item shows what that node keeps. Scroll: list items light in order.
3. "Who keeps what" (paper): rotating sentence ("Pak Darto keeps Rp800 · The city keeps Rp1.000 · His supervisor Rp200 · The hub Rp0"), switches every 2.4 s, pauses on hover/focus.
4. MEASURED chapter (pink stock): one giant number with a selector list (median tap-to-paid, exact splits, overcharges, fee change reaches payer, concurrent load). Number rolls on arrival only.
5. RECEIPTS (paper): slider of the latest real receipts from SSE, drag/arrow keys.
6. REGULATION chapter (kerb yellow): two dials (vehicle, split preset) the visitor turns; the ticket shows the exact split and the city's fee rate (fee-math in the browser). Teaches: a regulation is one fee rate.
7. TRY IT (green): one huge CTA to /stage.
Footer (paper): giant KARCIS wordmark whose letters drop in like stamps and settle at small rotations; nudge on pointer; link columns; tagline.

## Art system
Drawn in SVG from code: ticket (two inks, perforation, serial, tariff), rubber stamp (rotated frame, uneven ink via SVG turbulence mask), perforation rule, semanggi clover (quiet pattern only on chapter edges), motorbike line icon. No art behind text, none in tables or forms.

## Play
Tear to pay (hero), dials (regulation), stat selector (measured), receipt slider, falling stamp letters (footer). Each has a keyboard path and a one-line instruction.

## Sitemap
/ home · /how How it works · /stage Live demo · /receipts and /receipts/:hash · /proof Measured · /about Why Surabaya · app screens /pay /attendant/:id /supervisor /city /operator /vest (calm) · 404.
Header: wordmark, How it works, Live demo, Receipts, Measured, Why Surabaya, Menu (full-screen stacked links on ink). Rail: a fixed perforated stub on the right edge on desktop with the live payment serial.
