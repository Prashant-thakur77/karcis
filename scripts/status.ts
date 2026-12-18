/** Print every role's node identity, on-chain CKB and tIDR balances, and channels. */
import { NODE_ROLES, ROLES } from './roles.js';
import { ckbBalance, fmtCkb, lockOf, nodes, tidrBalance } from './lib.js';

async function main() {
  for (const role of ROLES) {
    const [ckb, tidr] = await Promise.all([ckbBalance(role), tidrBalance(role).catch(() => 0n)]);
    let extra = '';
    if (NODE_ROLES.includes(role as never)) {
      try {
        const n = nodes[role as (typeof NODE_ROLES)[number]];
        const info = await n.nodeInfo();
        const lock = await lockOf(role);
        const match = info.default_funding_lock_script.args === lock.args ? 'key ok' : 'KEY MISMATCH';
        const { channels } = await n.listChannels();
        extra = ` node ${info.pubkey.slice(0, 12)}… ${match} peers ${info.peers_count} channels ${channels.length}`;
        for (const c of channels) {
          extra += `\n    ${c.state.state_name.padEnd(22)} ${c.is_one_way ? 'one-way ' : ''}${c.is_public ? 'public ' : 'private '}peer ${c.pubkey.slice(0, 10)}… local ${c.local_balance} remote ${c.remote_balance} fee ${c.tlc_fee_proportional_millionths}`;
        }
      } catch (e) {
        extra = ` node unreachable (${(e as Error).message})`;
      }
    }
    console.log(`${role.padEnd(13)} ${fmtCkb(ckb).padStart(14)} tIDR ${String(tidr).padStart(9)}${extra}`);
  }
}

main().then(() => process.exit(0)).catch((e) => {
  console.error(e);
  process.exit(1);
});
