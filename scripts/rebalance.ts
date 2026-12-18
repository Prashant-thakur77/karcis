/** Move tIDR back towards the hub (cash-out and redemption legs at fee 0) and print balances. */
import { forwardBalances, rebalance } from '../measure/common.js';
console.log('before', JSON.stringify(await forwardBalances()));
await rebalance();
console.log('after ', JSON.stringify(await forwardBalances()));
process.exit(0);
