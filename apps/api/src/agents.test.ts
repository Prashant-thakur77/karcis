import { describe, expect, it } from 'vitest';
import { computeSplit, SPLITS } from '@karcis/fee-math';
import { Agents } from './agents.js';

const quoteFor = (tariff: number, split: { city: number; attendant: number; supervisor: number } = SPLITS.plan2026) => {
  const s = computeSplit(tariff, split);
  return { tariff, shares: { attendant: s.attendant, city: s.fees.city, supervisor: s.fees.supervisor, hub: s.fees.hub }, maxFeeAmount: s.maxFeeAmount, split };
};

describe('fleet agent quote check', () => {
  it('accepts an honest motorbike and car quote', () => {
    expect(Agents.checkQuote(quoteFor(2000))).toBeNull();
    expect(Agents.checkQuote(quoteFor(5000))).toBeNull();
    expect(Agents.checkQuote(quoteFor(2000, SPLITS.demoChange))).toBeNull();
  });
  it('rejects shares that do not add up to the tariff', () => {
    const q = quoteFor(2000);
    q.shares.city += 100;
    expect(Agents.checkQuote(q)).toMatch(/add up/);
  });
  it('rejects a fee cap that would let the route take more than the fees', () => {
    const q = quoteFor(2000);
    q.maxFeeAmount += 500;
    expect(Agents.checkQuote(q)).toMatch(/fee cap/);
  });
  it("rejects an attendant share that does not match the published split", () => {
    const q = quoteFor(2000);
    q.shares.attendant -= 100;
    q.shares.city += 100;
    q.maxFeeAmount += 100;
    expect(Agents.checkQuote(q)).toMatch(/published split/);
  });
});

describe('liquidity keeper fair shares', () => {
  it('splits the room in proportion to holdings', () => {
    expect(Agents.fairShares({ a: 100_000, b: 300_000 }, 40_000, 0)).toEqual({ a: 10_000, b: 30_000 });
  });
  it('never gives anyone more than they hold, and never more than the room', () => {
    const s = Agents.fairShares({ a: 5_000, b: 15_000 }, 1_000_000, 0);
    expect(s).toEqual({ a: 5_000, b: 15_000 });
    const t = Agents.fairShares({ a: 239_300, b: 367_000, c: 615_400 }, 90_000, 0);
    expect(Object.values(t).reduce((x, y) => x + y, 0)).toBeLessThanOrEqual(90_000);
    for (const [k, v] of Object.entries(t)) expect(v).toBeLessThanOrEqual({ a: 239_300, b: 367_000, c: 615_400 }[k]!);
  });
  it('drops dust below the minimum', () => {
    expect(Agents.fairShares({ a: 1_000, b: 999_000 }, 10_000, 5_000)).toEqual({ b: 9_990 });
  });
  it('does nothing with no room or nothing held', () => {
    expect(Agents.fairShares({ a: 10_000 }, 0, 0)).toEqual({});
    expect(Agents.fairShares({ a: 0 }, 10_000, 0)).toEqual({});
  });
});
