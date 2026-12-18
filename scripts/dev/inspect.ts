import { nodes, json } from '../lib.js';
const r = await nodes['motorist-1'].listPayments({ limit: 3 });
console.log(json(r));
const s = await nodes['motorist-1'].listChannels();
console.log(json(s.channels.map(c=>({st:c.state.state_name,l:c.local_balance,r:c.remote_balance,o:c.channel_outpoint}))));
process.exit(0);
