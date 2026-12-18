import { nodes, json } from '../lib.js';
const n = nodes['motorist-1'];
console.log('peers', json((await n.listPeers()).peers?.map((p: any) => p.pubkey)));
const s = await n.listChannels();
for (const c of s.channels as any[]) console.log(json({ st: c.state, l: c.local_balance, off: c.offered_tlc_balance, rcv: c.received_tlc_balance, en: c.enabled, pending: c.pending_tlcs, peer: c.peer_id ?? c.pubkey, fee: c.tlc_fee_proportional_millionths }));
process.exit(0);
