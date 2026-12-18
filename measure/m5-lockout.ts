/**
 * Negative result: after a stale payment is refused with FeeInsufficient at the city
 * (a fee rise the payer had not yet seen), fnn v0.10.1 stores the failure in the payer's
 * payment history and the payer's path finder returns "no path found" for every later
 * payment, on every route, even after a node restart. This probe pays Rp2,000 from the
 * locked payer and records each attempt, so the lockout's length is measured, not guessed.
 * Usage: tsx measure/m5-lockout.ts <stalePaymentHash>   (appends one probe per run)
 */
import { pay } from '../scripts/pay.js';
import { nodes } from '../scripts/lib.js';
import { loadRaw, saveRaw } from './common.js';

type Probe = { at: string; ok: boolean; status: string; error: string | null };
type Raw = { payer: string; stalePayment: { hash: string; createdAt: string; status: string; error: string | null }; probes: Probe[] };

const PAYER = 'motorist-1' as const;
const hash = process.argv[2];

async function main() {
  let raw = loadRaw<Raw>('m5-lockout');
  if (!raw) {
    if (!hash) throw new Error('first run needs the stale payment hash');
    const p = await nodes[PAYER].getPayment(hash);
    raw = {
      payer: PAYER,
      stalePayment: { hash, createdAt: new Date(Number(p.created_at)).toISOString(), status: String(p.status), error: p.failed_error ?? null },
      probes: [],
    };
  }
  const r = await pay({ payer: PAYER, attendant: 'attendant-a', tariff: 2000, skipDeltas: true });
  raw.probes.push({ at: new Date().toISOString(), ok: r.ok, status: r.status, error: r.error ? r.error.slice(0, 160) : null });
  saveRaw('m5-lockout', raw);
  console.log(new Date().toISOString(), r.status);
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
