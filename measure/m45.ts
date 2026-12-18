/**
 * M4 (regulation change -> first correctly split payment) and M5 (stale-fee guard).
 * Usage: tsx measure/m45.ts <label> <trials>
 *
 * Each trial changes the city's rate on one attendant channel, alternating
 *   drop: 1,250,000 -> 800,000  (50/40/10 -> 40/50/10)
 *   rise:   800,000 -> 1,250,000
 * then:
 *   1. pays AT ONCE from a payer whose graph still holds the old fee (M5):
 *      drop -> the stale route's fees exceed max_fee_amount: Fiber must refuse it;
 *      rise -> the city hop answers FeeInsufficient and the payer retries.
 *      Either way the motorist must never pay more than the tariff.
 *   2. waits until the payer's own graph shows the new fee, as the KARCIS wallet
 *      does, and pays again (M4). Records propagation time and the time to the
 *      first payment whose per-hop deltas match the new split.
 * Trials rotate over the three city channels and are spaced so no channel gets
 * more than one fee update a minute (Fiber's gossip budget).
 */
import { pay, payerViewOfCityFee } from '../scripts/pay.js';
import type { NodeRole } from '../scripts/roles.js';
import { conditions, saveRaw, setCityRate, sleep, channelBetween } from './common.js';

const label = process.argv[2] ?? 'gossip1s';
const trials = Number(process.argv[3] ?? 30);
const ATT: NodeRole[] = ['attendant-a', 'attendant-b', 'attendant-c'];
const HIGH = 1_250_000;
const LOW = 800_000;
// motorist-2: a stale payment that reaches the city and gets FeeInsufficient makes
// fnn's payment history refuse every later route from that payer for a long time
// (see measure/m5-lockout.ts), so rises are not paid stale here; drops are refused
// locally, before any TLC is sent, and leave the payer usable.
const PAYER: NodeRole = 'motorist-2';
const MIN_GAP_PER_CHANNEL_MS = 62_000;

async function main() {
  const cond = await conditions();
  const lastUpdate = new Map<NodeRole, number>();
  const rows = [];
  for (let i = 0; i < trials; i++) {
    const att = ATT[i % 3]!;
    const ch = await channelBetween('city', att);
    const from = Number(ch!.tlc_fee_proportional_millionths);
    const to = from === HIGH ? LOW : HIGH;
    const kind = to < from ? 'drop' : 'rise';
    const wait = (lastUpdate.get(att) ?? 0) + MIN_GAP_PER_CHANNEL_MS - Date.now();
    if (wait > 0) await sleep(wait);
    // Make sure the payer currently knows the old fee, so the next payment is truly stale.
    const before = await payerViewOfCityFee(PAYER, att);
    const t0 = await setCityRate(att, to);
    lastUpdate.set(att, t0);
    const tariff = 2000;

    // M4 propagation is timed from the update, in parallel with the stale attempt.
    const propagation = (async () => {
      for (let k = 0; k < 1800; k++) {
        const v = await payerViewOfCityFee(PAYER, att);
        if (v?.rate === to) return Date.now() - t0;
        await sleep(100);
      }
      return null;
    })();

    // M5: pay at once with the stale graph.
    const staleView = await payerViewOfCityFee(PAYER, att);
    const stale = kind === 'rise'
      ? { ok: false, status: 'Skipped', error: 'rise: stale pay not attempted (payer lockout, see m5-lockout)', deltas: undefined, exact: undefined, scan: undefined, scanToPaidMs: undefined }
      : await pay({ payer: PAYER, attendant: att, tariff }).catch((e) => ({ ok: false, status: 'Error', error: (e as Error).message, deltas: undefined, exact: undefined, scan: undefined, scanToPaidMs: undefined }));
    const staleCharged = stale.deltas ? -(stale.deltas[PAYER] ?? 0) : 0;

    // M4: the wallet waits until its graph shows the new fee, then pays.
    const propagatedMs = await propagation;
    // The wallet pays once its graph shows the new fee; retry every second for up to
    // 60 s in case the first attempt still fails, and record the attempts.
    let fresh = await pay({ payer: PAYER, attendant: att, tariff });
    let freshAttempts = 1;
    const freshErrors: string[] = [];
    while (!fresh.ok && Date.now() - t0 < 60_000) {
      freshErrors.push((fresh.error ?? fresh.status).slice(0, 100));
      await sleep(1000);
      fresh = await pay({ payer: PAYER, attendant: att, tariff });
      freshAttempts++;
    }
    // First payment whose deltas match the new split: the stale attempt itself when the
    // FeeInsufficient retry succeeded at the new fee, otherwise the wallet's fresh payment.
    const staleCorrect = stale.ok && stale.exact && 'paidAt' in stale && stale.paidAt && stale.scan?.hops[2]?.rate === to;
    const firstCorrect = staleCorrect
      ? { ms: (stale as { paidAt: number }).paidAt - t0, viaStaleRetry: true }
      : fresh.ok && fresh.exact && fresh.paidAt
        ? { ms: fresh.paidAt - t0, viaStaleRetry: false }
        : null;

    const row = {
      i,
      attendant: att,
      kind,
      from,
      to,
      updateAt: t0,
      payerViewBefore: before?.rate ?? null,
      payerViewAtStalePay: staleView?.rate ?? null,
      staleWasStale: staleView?.rate === from,
      stale: { ok: stale.ok, status: stale.status, error: stale.error ?? null, charged: staleCharged, overcharge: Math.max(0, staleCharged - tariff), exact: stale.exact ?? null },
      propagatedMs,
      fresh: { ok: fresh.ok, exact: fresh.exact ?? null, scanToPaidMs: fresh.scanToPaidMs ?? null, attempts: freshAttempts, firstError: freshErrors[0] ?? null },
      firstCorrectMs: firstCorrect?.ms ?? null,
      firstCorrectViaStaleRetry: firstCorrect?.viaStaleRetry ?? null,
    };
    rows.push(row);
    console.log(label, i, kind, att, 'stale:', stale.status, staleCharged, 'prop', propagatedMs, 'fresh', fresh.ok, fresh.exact, 'attempts', freshAttempts, 'first', firstCorrect?.ms);
  }
  saveRaw(`m45-${label}`, { label, conditions: cond, trials, rows });
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
