/**
 * M1 (scan -> attendant paid), M2 (split exactness), M3 (share held by nobody).
 * Usage: tsx measure/m1.ts <label> <n>
 *   label "tuning"  : first campaign, used to tune timeouts and gossip
 *   label "heldout" : second campaign after the code is frozen; the published one
 *   label "repeat"  : the held-out campaign run again, also published
 * Mix: 2 motorbikes (Rp2,000) for every car (Rp5,000); attendants A, B, C in turn;
 * both demo payers in turn. Rebalances the channels when the hub side runs low.
 */
import { pay } from '../scripts/pay.js';
import type { NodeRole } from '../scripts/roles.js';
import { conditions, forwardBalances, rebalance, saveRaw, sleep } from './common.js';

const label = process.argv[2] ?? 'tuning';
const n = Number(process.argv[3] ?? 100);
const ATT: NodeRole[] = ['attendant-a', 'attendant-b', 'attendant-c'];
const PAYERS: NodeRole[] = ['motorist-1', 'motorist-2'];

async function main() {
  const cond = await conditions();
  const rows = [];
  const rebalances = [];
  for (let i = 0; i < n; i++) {
    if (i % 40 === 0) {
      const f = await forwardBalances();
      if (Object.values(f).some((v) => v < 200_000)) rebalances.push({ at: i, result: await rebalance() });
    }
    const tariff = i % 3 === 2 ? 5000 : 2000;
    const attendant = ATT[i % 3]!;
    const payer = PAYERS[i % 2]!;
    const t = Date.now();
    try {
      const r = await pay({ payer, attendant, tariff });
      rows.push({
        i,
        at: t,
        payer,
        attendant,
        tariff,
        ok: r.ok,
        status: r.status,
        error: r.error ?? null,
        scanToPaidMs: r.scanToPaidMs ?? null,
        payToSuccessMs: r.payToSuccessMs ?? null,
        expected: { attendant: r.scan.attendantAmount, ...r.scan.fees },
        deltas: r.deltas ?? null,
        exact: r.exact ?? null,
        overcharge: r.deltas ? Math.max(0, -(r.deltas[payer] ?? 0) - tariff) : null,
        hash: r.paymentHash,
      });
      if (i % 10 === 0) console.log(label, i, r.status, r.scanToPaidMs, r.exact);
    } catch (e) {
      rows.push({ i, at: t, payer, attendant, tariff, ok: false, status: 'Error', error: (e as Error).message });
      console.log(label, i, 'ERROR', (e as Error).message);
      await sleep(2000);
    }
  }
  saveRaw(`m1-${label}`, { label, conditions: cond, n, rows, rebalances });
  const ok = rows.filter((r) => r.ok).length;
  console.log(`${label}: ${ok}/${n} ok`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
