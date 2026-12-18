import { forwardBalances } from '../../measure/common.js';
console.log(JSON.stringify(await forwardBalances(), null, 1));
process.exit(0);
