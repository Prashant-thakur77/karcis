import { pay } from '../pay.js';
for (const a of ['attendant-a', 'attendant-b', 'attendant-c'] as const) {
  const r = await pay({ payer: 'motorist-1', attendant: a, tariff: 5000, skipDeltas: true });
  console.log(a, r.status);
}
process.exit(0);
