/**
 * Phase 2 proof, from the command line, on real testnet:
 *  1. one Rp2,000 payment from a one-way prepaid channel splits 800 / 1,000 / 200;
 *  2. send_payment_with_router fails on the same route (no fee budget);
 *  3. a second inbound channel to an attendant (from the hub) is refused.
 * Writes measure/phase2.json.
 */
import { SPLITS, computeSplit } from '@karcis/fee-math';
import { mkdirSync, writeFileSync } from 'node:fs';
import { json, nodes, sleep, tidrScriptJson } from './lib.js';
import { channelBetween, connect, pubkeyOf } from './network.js';
import { pay, scan } from './pay.js';

async function routerAttempt() {
  const split = computeSplit(2000, SPLITS.plan2026);
  const udt = await tidrScriptJson();
  const s = await scan('attendant-a', 2000, 'KARCIS router check');
  const hops = [];
  for (const r of ['hub', 'supervisor', 'city', 'attendant-a'] as const) hops.push({ pubkey: await pubkeyOf(r) });
  try {
    const { router_hops } = await nodes['motorist-1'].buildRouter({ amount: split.attendant, udt_type_script: udt, hops_info: hops });
    const r = await nodes['motorist-1'].sendPaymentWithRouter({ invoice: s.invoice, router: router_hops, udt_type_script: udt });
    const done = await nodes['motorist-1'].waitPayment(r.payment_hash, { timeoutMs: 30_000 });
    return { failed: done.status !== 'Success', status: done.status, error: done.failed_error ?? null };
  } catch (e) {
    return { failed: true, status: 'rpc error', error: (e as Error).message };
  } finally {
    await nodes['attendant-a'].cancelInvoice(s.paymentHash).catch(() => undefined);
  }
}

async function secondChannelAttempt() {
  await connect('hub', 'attendant-a');
  const udt = await tidrScriptJson();
  let requested: string | null = null;
  let error: string | null = null;
  try {
    const r = await nodes.hub.openChannel({ pubkey: await pubkeyOf('attendant-a'), funding_amount: 1000, public: true, funding_udt_type_script: udt });
    requested = r.temporary_channel_id;
  } catch (e) {
    error = (e as Error).message;
  }
  // Attendant nodes run with auto-accept off and KARCIS only accepts the city.
  await sleep(15_000);
  const ready = await channelBetween('hub', 'attendant-a');
  if (requested) await nodes.hub.abandonChannel(requested).catch(() => undefined);
  return { requested, error, opened: Boolean(ready), refused: !ready };
}

async function main() {
  console.log('1. Rp2,000 split payment, motorist-1 (one-way channel) -> hub -> supervisor -> city -> attendant-a');
  const p = await pay({ payer: 'motorist-1', attendant: 'attendant-a', tariff: 2000, split: SPLITS.plan2026 });
  console.log(json({ ok: p.ok, status: p.status, error: p.error, attendantAmount: p.scan.attendantAmount, fees: p.scan.fees, deltas: p.deltas, exact: p.exact, scanToPaidMs: p.scanToPaidMs, route: p.route }));

  console.log('2. send_payment_with_router on the same route');
  const router = await routerAttempt();
  console.log(json(router));

  console.log('3. second inbound channel to attendant-a from the hub');
  const second = await secondChannelAttempt();
  console.log(json(second));

  mkdirSync('measure', { recursive: true });
  writeFileSync('measure/phase2.json', json({ at: new Date().toISOString(), payment: p, router, second }));
  const pass = p.ok && p.exact && p.scan.attendantAmount === 800 && router.failed && second.refused;
  console.log(pass ? 'PHASE 2 PASS' : 'PHASE 2 FAIL');
  process.exit(pass ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
