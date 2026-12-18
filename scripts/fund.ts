/**
 * Spread testnet CKB from the funder to every role in one transaction.
 *
 * Arithmetic (CKB). Token channels lock about 185 CKB per side (cell occupied
 * capacity plus reserve); an xUDT cell holds about 143 CKB; change cells and fees
 * take the rest.
 *   hub         opens 1, accepts 2 one-way  -> 3 x 185 + tIDR cell 143 + change   = 1,300
 *   supervisor  accepts 1, opens 1          -> 2 x 185 + 143 + change             =   900
 *   city        accepts 1, opens 3          -> 4 x 185 + 143 + change             = 1,400
 *   attendant   accepts 1                   -> 185 + change                        =   350 each
 *   motorist    opens 1 one-way             -> 185 + 143 + change                  =   700 each
 *   token-issuer issues tIDR to 5 holders   -> 6 x 143 + fees                      = 1,300
 * Total 7,700 CKB; the funder keeps the rest as a margin for refills and reopens.
 */
import { ccc } from '@ckb-ccc/core';
import { ckbBalance, fmtCkb, lockOf, signerFor, waitTx } from './lib.js';

export const PLAN: Record<string, number> = {
  hub: 1300,
  supervisor: 900,
  city: 1400,
  'attendant-a': 350,
  'attendant-b': 350,
  'attendant-c': 350,
  'motorist-1': 700,
  'motorist-2': 700,
  'token-issuer': 1300,
};

async function main() {
  const funder = signerFor('funder');
  const have = await ckbBalance('funder');
  const need = Object.values(PLAN).reduce((a, b) => a + b, 0);
  console.log(`funder has ${fmtCkb(have)}, plan needs ${need} CKB`);
  const only = process.argv.slice(2);
  const outputs: { lock: ccc.Script; capacity: bigint }[] = [];
  for (const [role, amount] of Object.entries(PLAN)) {
    if (only.length && !only.includes(role)) continue;
    const current = await ckbBalance(role);
    const want = ccc.fixedPointFrom(amount);
    if (current >= want) {
      console.log(`${role.padEnd(13)} has ${fmtCkb(current)}, skip`);
      continue;
    }
    outputs.push({ lock: await lockOf(role), capacity: want - current < ccc.fixedPointFrom(62) ? ccc.fixedPointFrom(62) : want - current });
    console.log(`${role.padEnd(13)} +${fmtCkb(want - current)}`);
  }
  if (!outputs.length) return console.log('nothing to send');
  const tx = ccc.Transaction.from({ outputs, outputsData: outputs.map(() => '0x') });
  await tx.completeInputsByCapacity(funder);
  await tx.completeFeeBy(funder, 1000);
  const hash = await funder.sendTransaction(tx);
  console.log('sent', hash);
  await waitTx(hash, 'funding');
  console.log('committed');
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
