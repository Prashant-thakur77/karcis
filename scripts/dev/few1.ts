import { pay } from '../pay.js';
const r = await pay({ payer: 'motorist-1', attendant: 'attendant-a', tariff: 2000, skipDeltas: true });
console.log(r.status, (r.error ?? '').slice(0, 90));
process.exit(0);
