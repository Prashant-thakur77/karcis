/**
 * Mint more tIDR to the hosted demo motorists and open a second one-way prepaid
 * channel to the hub for each, so measurement campaigns do not run dry.
 * tIDR is a test token: this is the "mocked top-up" done on-chain.
 */
import { ccc } from '@ckb-ccc/core';
import { lockOf, nodes, signerFor, sleep, tidrBalance, tidrScriptJson, tidrTypeScript, waitTx } from './lib.js';
import { MOTORISTS, connect, pubkeyOf } from './network.js';

const MINT = BigInt(process.env.MINT ?? 2_000_000);

async function main() {
  const issuer = signerFor('token-issuer');
  const type = await tidrTypeScript();
  const outputs = [];
  for (const m of MOTORISTS) outputs.push({ lock: await lockOf(m), type });
  const tx = ccc.Transaction.from({ outputs, outputsData: outputs.map(() => ccc.hexFrom(ccc.numLeToBytes(MINT, 16))) });
  await tx.addCellDepsOfKnownScripts(issuer.client, ccc.KnownScript.XUdt);
  await tx.completeInputsByCapacity(issuer);
  await tx.completeFeeBy(issuer, 1000);
  const hash = await issuer.sendTransaction(tx);
  console.log('mint', hash);
  await waitTx(hash, 'mint');
  const udt = await tidrScriptJson();
  for (const m of MOTORISTS) {
    const bal = await tidrBalance(m);
    await connect(m, 'hub');
    const before = (await nodes[m].listChannels()).channels.filter((c) => c.state.state_name === 'ChannelReady').length;
    const r = await nodes[m].openChannel({ pubkey: await pubkeyOf('hub'), funding_amount: bal, public: false, one_way: true, funding_udt_type_script: udt });
    console.log(m, 'opening one-way channel of', bal.toString(), r.temporary_channel_id);
    for (let i = 0; i < 200; i++) {
      const ready = (await nodes[m].listChannels()).channels.filter((c) => c.state.state_name === 'ChannelReady').length;
      if (ready > before) break;
      await sleep(3000);
    }
    console.log(m, 'ready');
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
