import { describe, expect, it } from 'vitest';
import { computeSplit } from '@karcis/fee-math';
import { hopFee, nearestExactPrices, parseParties, planSplit, ratesFor } from './index.js';

const parking = (a: number, c: number, s: number) => [
  { name: 'supervisor', percent: s },
  { name: 'city', percent: c },
  { name: 'attendant', percent: a },
];

describe('fiber-split', () => {
  it('matches the live parking route for Rp2000 at 40/50/10', () => {
    const plan = planSplit(2000, parking(40, 50, 10));
    expect(plan.exact).toBe(true);
    expect(plan.recipient.amount).toBe(800);
    expect(plan.forwarders.map((f) => [f.name, f.rate, f.fee])).toEqual([
      ['supervisor', 111_111, 200],
      ['city', 1_250_000, 1000],
    ]);
    expect(plan.total).toBe(2000);
    expect(plan.maxFeeAmount).toBe(1200);
    expect(plan.rpc.newInvoice.amount).toBe('0x320');
    expect(plan.rpc.updateChannel[1]!.params.tlc_fee_proportional_millionths).toBe('0x1312d0');
  });

  it('agrees with @karcis/fee-math on every whole-percent 3-party split', () => {
    for (const tariff of [2000, 5000, 1000, 3500]) {
      for (let a = 1; a <= 100; a++) for (let c = 0; c + a <= 100; c++) {
        const s = 100 - a - c;
        const ours = planSplit(tariff, parking(a, c, s));
        const live = computeSplit(tariff, { attendant: a, city: c, supervisor: s });
        expect(ours.exact).toBe(live.exact);
        expect(ours.total).toBe(live.total);
        expect(ours.forwarders[0]!.rate).toBe(live.supervisorRate);
        expect(ours.forwarders[1]!.rate).toBe(live.cityRate);
        expect(ours.maxFeeAmount).toBe(live.maxFeeAmount);
      }
    }
  });

  it('never charges more than the price on any 4-party split at Rp10000', () => {
    let exact = 0;
    for (let a = 5; a <= 100; a += 5) for (let b = 0; a + b <= 100; b += 5) for (let c = 0; a + b + c <= 100; c += 5) {
      const plan = planSplit(10_000, [
        { name: 'a', percent: 100 - a - b - c }, { name: 'b', percent: b }, { name: 'c', percent: c }, { name: 'r', percent: a },
      ]);
      expect(plan.total).toBeLessThanOrEqual(10_000);
      if (plan.exact) exact++;
    }
    expect(exact).toBeGreaterThan(0);
  });

  it('flags a split that cannot be exact and suggests prices that are', () => {
    const parties = parking(40, 50, 10);
    const plan = planSplit(2005, parties);
    expect(plan.exact).toBe(false);
    const near = nearestExactPrices(2005, parties);
    expect(near).toHaveLength(4);
    for (const p of near) expect(planSplit(p, parties).exact).toBe(true);
  });

  it('rejects bad input', () => {
    expect(() => planSplit(2000, [{ name: 'x', percent: 100 }])).toThrow(/at least 2/);
    expect(() => planSplit(2000, parking(40, 50, 20))).toThrow(/add up to 100/);
    expect(() => planSplit(0, parking(40, 50, 10))).toThrow(/positive/);
    expect(() => ratesFor([{ name: 'a', percent: 100 }, { name: 'r', percent: 0 }])).toThrow(/recipient/);
    expect(() => parseParties('city')).toThrow(/name:percent/);
  });

  it('parses parties and computes Fiber hop fees', () => {
    expect(parseParties('city:50, attendant:40')).toEqual([{ name: 'city', percent: 50 }, { name: 'attendant', percent: 40 }]);
    expect(hopFee(800, 1_250_000)).toBe(1000);
    expect(hopFee(1, 1)).toBe(1);
  });
});
