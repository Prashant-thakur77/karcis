/**
 * Issue tIDR (xUDT, 0 decimals, 1 unit = Rp1) from the token issuer and hand it
 * to the parties that fund channels. tIDR is a testnet stand-in for rupiah.
 *
 * Amounts are sized for one busy day at a demo point:
 *   hub 2,000,000 (hub -> supervisor), supervisor 2,000,000 (supervisor -> city),
 *   city 3,000,000 (3 x 1,000,000 to attendants), motorists 500,000 each.
 */
import { ccc } from '@ckb-ccc/core';
import { lockOf, signerFor, tidrBalance, tidrTypeScript, waitTx } from './lib.js';

export const TIDR_PLAN: Record<string, bigint> = {
  hub: 2_000_000n,
  supervisor: 2_000_000n,
  city: 3_000_000n,
  'motorist-1': 500_000n,
  'motorist-2': 500_000n,
};

async function main() {
  const issuer = signerFor('token-issuer');
  const type = await tidrTypeScript();
  console.log('tIDR type script', type.codeHash, type.hashType, type.args);
  const outputs: { lock: ccc.Script; type: ccc.Script }[] = [];
  const data: string[] = [];
  for (const [role, amount] of Object.entries(TIDR_PLAN)) {
    const have = await tidrBalance(role);
    if (have >= amount) {
      console.log(`${role} already holds ${have} tIDR`);
      continue;
    }
    outputs.push({ lock: await lockOf(role), type });
    data.push(ccc.hexFrom(ccc.numLeToBytes(amount - have, 16)));
    console.log(`${role.padEnd(12)} +${amount - have} tIDR`);
  }
  if (!outputs.length) return;
  const tx = ccc.Transaction.from({ outputs, outputsData: data });
  await tx.addCellDepsOfKnownScripts(issuer.client, ccc.KnownScript.XUdt);
  await tx.completeInputsByCapacity(issuer);
  await tx.completeFeeBy(issuer, 1000);
  const hash = await issuer.sendTransaction(tx);
  console.log('issue tx', hash);
  await waitTx(hash, 'issue');
  console.log('committed');
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
