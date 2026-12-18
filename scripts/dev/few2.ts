import { pay } from '../pay.js';
for (const p of ['motorist-1', 'motorist-2'] as const)
  for (const a of ['attendant-a', 'attendant-b', 'attendant-c'] as const) {
    const r = await pay({ payer: p, attendant: a, tariff: 2000, skipDeltas: true });
    console.log(p, a, r.status, (r.error ?? '').slice(0, 80));
  }
process.exit(0);
