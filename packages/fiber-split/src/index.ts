/**
 * fiber-split: split one Fiber Network payment between several parties.
 *
 * The parties sit on the payment route, in order from the payer side. The last
 * party is the recipient and issues the invoice for its own share. Every party
 * before it forwards the payment and keeps its share as the routing fee on its
 * hop. Fiber charges each hop ceil(rate x amount_to_forward / 1e6), so the rate
 * for a forwarder is its share divided by everything downstream of it, rounded
 * down. planSplit() works out those rates, checks that every share comes out
 * exact, and returns the RPC parameters to set the rates and make the payment.
 *
 * All amounts are integers in the token's smallest unit.
 */

export * from './rpc.js';

export const MILLION = 1_000_000;

export interface Party {
  /** Any label, e.g. "city" or "driver". */
  name: string;
  /** Whole percent of the price. All parties together must make 100. */
  percent: number;
}

export interface ForwarderPlan {
  name: string;
  percent: number;
  /** Fee rate to set on this party's outbound channel (tlc_fee_proportional_millionths). */
  rate: number;
  /** Fee this party's node keeps on the hop. */
  fee: number;
  /** price x percent / 100. */
  expected: number;
  /** What this party's node forwards onward. */
  forwards: number;
}

export interface SplitPlan {
  price: number;
  parties: Party[];
  /** The recipient: the last party. Its invoice is for `amount`. */
  recipient: { name: string; percent: number; amount: number; expected: number };
  /** Every party before the recipient, in route order from the payer side. */
  forwarders: ForwarderPlan[];
  /** What leaves the payer's channel. Equal to price when the plan is exact. */
  total: number;
  /** True when every party gets exactly price x percent / 100. */
  exact: boolean;
  reason?: string;
  /** Fee budget for send_payment: price minus the recipient's share. */
  maxFeeAmount: number;
  /** Smallest max_fee_rate (per thousand) whose budget covers maxFeeAmount. */
  maxFeeRate: number;
  /** Ready-to-send JSON-RPC params for fnn (integers as 0x hex). */
  rpc: {
    updateChannel: { party: string; params: { tlc_fee_proportional_millionths: string } }[];
    newInvoice: { amount: string };
    sendPayment: { max_fee_amount: string; max_fee_rate: string };
  };
}

export const toHex = (n: number | bigint) => '0x' + BigInt(n).toString(16);
const ceilDiv = (a: number, b: number) => Math.floor((a + b - 1) / b);

function assertInt(n: number, what: string) {
  if (!Number.isSafeInteger(n)) throw new TypeError(`${what} must be a whole number`);
}

/** Fiber's fee for one hop: ceil(amount x rate / 1e6). */
export function hopFee(amountToForward: number, rate: number): number {
  assertInt(amountToForward, 'amount');
  assertInt(rate, 'rate');
  if (amountToForward < 0 || rate < 0) throw new RangeError('negative amount or rate');
  return ceilDiv(amountToForward * rate, MILLION);
}

export function validateParties(parties: Party[]): void {
  if (!Array.isArray(parties) || parties.length < 2) throw new RangeError('need at least 2 parties');
  if (parties.length > 8) throw new RangeError('at most 8 parties');
  let sum = 0;
  for (const p of parties) {
    if (!p || typeof p.name !== 'string' || !p.name.trim()) throw new TypeError('every party needs a name');
    assertInt(p.percent, `${p.name} percent`);
    if (p.percent < 0 || p.percent > 100) throw new RangeError(`${p.name} percent out of range`);
    sum += p.percent;
  }
  if (sum !== 100) throw new RangeError(`percents must add up to 100 (got ${sum})`);
  if (parties[parties.length - 1]!.percent === 0) throw new RangeError('the recipient (last party) needs a share above 0');
}

/** Rate for each forwarder: floor(its percent x 1e6 / percent of everyone downstream). */
export function ratesFor(parties: Party[]): number[] {
  validateParties(parties);
  const rates: number[] = [];
  for (let i = 0; i < parties.length - 1; i++) {
    const downstream = parties.slice(i + 1).reduce((s, p) => s + p.percent, 0);
    rates.push(Math.floor((parties[i]!.percent * MILLION) / downstream));
  }
  return rates;
}

/** Work out the rates, fees and RPC params for one payment of `price`. */
export function planSplit(price: number, parties: Party[]): SplitPlan {
  assertInt(price, 'price');
  if (price <= 0) throw new RangeError('price must be positive');
  const rates = ratesFor(parties);
  const last = parties[parties.length - 1]!;
  const share = (pct: number) => (price * pct) / 100;
  const recipientExpected = share(last.percent);
  const recipientAmount = Math.floor(recipientExpected);

  // Stack fees from the recipient backwards, as Fiber does.
  const forwarders: ForwarderPlan[] = new Array(parties.length - 1);
  let amount = recipientAmount;
  for (let i = parties.length - 2; i >= 0; i--) {
    const p = parties[i]!;
    const fee = hopFee(amount, rates[i]!);
    forwarders[i] = { name: p.name, percent: p.percent, rate: rates[i]!, fee, expected: share(p.percent), forwards: amount };
    amount += fee;
  }
  const total = amount;

  let reason: string | undefined;
  const wholes = [recipientExpected, ...forwarders.map((f) => f.expected)].every(Number.isInteger);
  if (!wholes) reason = 'shares are not whole units at this price';
  else {
    const off = forwarders.find((f) => f.fee !== f.expected);
    if (off) reason = `${off.name} would get ${off.fee}, not ${off.expected}`;
    else if (total !== price) reason = `total ${total} is not the price ${price}`;
  }

  const maxFeeAmount = price - recipientAmount;
  const maxFeeRate = maxFeeAmount === 0 ? 0 : ceilDiv(maxFeeAmount * 1000, recipientAmount);
  return {
    price,
    parties,
    recipient: { name: last.name, percent: last.percent, amount: recipientAmount, expected: recipientExpected },
    forwarders,
    total,
    exact: reason === undefined,
    ...(reason ? { reason } : {}),
    maxFeeAmount,
    maxFeeRate,
    rpc: {
      updateChannel: forwarders.map((f) => ({ party: f.name, params: { tlc_fee_proportional_millionths: toHex(f.rate) } })),
      newInvoice: { amount: toHex(recipientAmount) },
      sendPayment: { max_fee_amount: toHex(maxFeeAmount), max_fee_rate: toHex(maxFeeRate) },
    },
  };
}

/** The `count` exact prices closest to `price` (within `radius`), in ascending order. */
export function nearestExactPrices(price: number, parties: Party[], count = 4, radius = 5000): number[] {
  validateParties(parties);
  const found: number[] = [];
  for (let d = 0; d <= radius && found.length < count; d++) {
    for (const p of d === 0 ? [price] : [price - d, price + d]) {
      if (p > 0 && found.length < count && planSplit(p, parties).exact) found.push(p);
    }
  }
  return found.sort((a, b) => a - b);
}

/** Parse "city:50,attendant:40" or ["city:50", "attendant:40"]. */
export function parseParties(input: string | string[]): Party[] {
  const items = (Array.isArray(input) ? input : input.split(',')).map((s) => s.trim()).filter(Boolean);
  return items.map((s) => {
    const i = s.lastIndexOf(':');
    if (i < 1) throw new TypeError(`"${s}" should look like name:percent`);
    const percent = Number(s.slice(i + 1));
    return { name: s.slice(0, i), percent };
  });
}
