/**
 * fiber-split <price> <name:percent> <name:percent> [...] [--json]
 *
 * Parties go in route order from the payer side; the last one is the recipient.
 * Example: fiber-split 2000 supervisor:10 city:50 attendant:40
 */
import { planSplit, nearestExactPrices, parseParties } from './index.js';

const args = process.argv.slice(2);
const json = args.includes('--json');
const rest = args.filter((a) => !a.startsWith('--'));

if (rest.length < 3 || args.includes('--help')) {
  console.log(`Usage: fiber-split <price> <name:percent> <name:percent> [...] [--json]

Parties go in route order from the payer side. The last party is the
recipient and issues the invoice; every party before it keeps its share
as the routing fee on its hop.

Example:
  fiber-split 2000 supervisor:10 city:50 attendant:40`);
  process.exit(rest.length < 3 && !args.includes('--help') ? 1 : 0);
}

try {
  const price = Number(rest[0]);
  const parties = parseParties(rest.slice(1));
  const plan = planSplit(price, parties);
  if (json) {
    console.log(JSON.stringify(plan, null, 2));
  } else {
    const w = Math.max(...parties.map((p) => p.name.length), 9);
    console.log(`Price ${price}, ${plan.exact ? 'exact' : 'NOT exact: ' + plan.reason}\n`);
    console.log(`${'party'.padEnd(w)}  share  gets      fee rate (ppm)`);
    for (const f of plan.forwarders) console.log(`${f.name.padEnd(w)}  ${String(f.percent + '%').padEnd(5)}  ${String(f.fee).padEnd(8)}  ${f.rate}`);
    console.log(`${plan.recipient.name.padEnd(w)}  ${String(plan.recipient.percent + '%').padEnd(5)}  ${String(plan.recipient.amount).padEnd(8)}  (invoice)`);
    console.log(`\nsend_payment max_fee_amount ${plan.maxFeeAmount} (${plan.rpc.sendPayment.max_fee_amount}), max_fee_rate ${plan.maxFeeRate} per thousand`);
    for (const u of plan.rpc.updateChannel) console.log(`update_channel on ${u.party}'s outbound channel: tlc_fee_proportional_millionths ${u.params.tlc_fee_proportional_millionths}`);
    if (!plan.exact) console.log(`\nNearest exact prices: ${nearestExactPrices(price, parties).join(', ')}`);
  }
  process.exit(plan.exact ? 0 : 2);
} catch (e) {
  console.error(String((e as Error).message));
  process.exit(1);
}
