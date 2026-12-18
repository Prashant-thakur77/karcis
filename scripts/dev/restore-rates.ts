import { setCityRate, channelBetween } from '../../measure/common.js';
for (const a of ['attendant-a', 'attendant-b', 'attendant-c'] as const) {
  const ch = await channelBetween('city', a);
  if (Number(ch!.tlc_fee_proportional_millionths) !== 1_250_000) await setCityRate(a, 1_250_000);
  console.log(a, 'rate', Number((await channelBetween('city', a))!.tlc_fee_proportional_millionths));
}
process.exit(0);
