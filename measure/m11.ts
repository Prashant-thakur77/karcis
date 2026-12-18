/**
 * M11: the agents on testnet, through the running API.
 * A fleet ride of 4 stops with a Rp6.000 shift budget (expect 3 paid, the 4th
 * refused by policy, nothing charged for it), then one liquidity-keeper run
 * (the reverse room split between attendants in proportion to holdings).
 * Usage: npx tsx measure/m11.ts [apiBase]
 */
import { conditions, saveRaw } from './common.js';

const base = process.argv[2] ?? 'http://127.0.0.1:8787';
const post = async (path: string, body: unknown) => {
  const r = await fetch(base + '/api' + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(`${path}: ${r.status} ${JSON.stringify(j)}`);
  return j;
};

const ride = await post('/agents/fleet/ride', { shiftBudget: 6000 });
const keeper = await post('/agents/keeper/run', {});
saveRaw('m11-agents', { conditions: await conditions(), ride, keeper });
console.log(JSON.stringify({ spent: ride.spent, verdicts: ride.entries.map((e: { verdict: string }) => e.verdict), room: keeper.room, shares: keeper.shares }));
process.exit(0);
