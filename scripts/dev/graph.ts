import { nodes } from '../lib.js';
import { roleOfPubkey } from '../network.js';
for (const p of ['motorist-1', 'motorist-2'] as const) {
  const g = await nodes[p].graphChannels();
  console.log(p, g.length);
  for (const c of g as any[]) {
    const n1 = await roleOfPubkey(c.node1), n2 = await roleOfPubkey(c.node2);
    const u1 = c.update_info_of_node1, u2 = c.update_info_of_node2;
    console.log(' ', n1, '<->', n2, 'cap', String(c.capacity), 'u1', u1 ? `${u1.enabled ?? ''} ${String(u1.fee_rate)} out${String(u1.outbound_liquidity ?? '')}` : '-', 'u2', u2 ? `${u2.enabled ?? ''} ${String(u2.fee_rate)}` : '-');
  }
}
process.exit(0);
