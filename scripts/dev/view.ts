import { payerViewOfCityFee } from '../pay.js';
import { channelBetween } from '../network.js';
for (const a of ['attendant-a','attendant-b','attendant-c'] as const) {
  const live = await channelBetween('city', a);
  console.log(a, 'live', live?.tlc_fee_proportional_millionths.toString(), 'm1', JSON.stringify(await payerViewOfCityFee('motorist-1', a)), 'm2', JSON.stringify(await payerViewOfCityFee('motorist-2', a)));
}
process.exit(0);
