import { describe, expect, it } from 'vitest';
import {
  SPLITS,
  attendantAmountFor,
  computeSplit,
  hopFee,
  hopsCityFirst,
  hopsFor,
  quotaPayment,
  simulateQuotaDay,
  staleGraph,
  type Split,
} from './index.js';

describe('hopFee', () => {
  it('rounds up like Fiber', () => {
    expect(hopFee(800, 1_250_000)).toBe(1000);
    expect(hopFee(1800, 111_111)).toBe(200); // 199.9998 -> 200
    expect(hopFee(0, 1_250_000)).toBe(0);
    expect(hopFee(1, 1)).toBe(1);
  });
  it('rejects bad input', () => {
    expect(() => hopFee(-1, 10)).toThrow();
    expect(() => hopFee(1.5, 10)).toThrow();
  });
});

describe('plan rows', () => {
  it('50/40/10 Rp2,000', () => {
    const r = computeSplit(2000, SPLITS.plan2026);
    expect(r).toMatchObject({
      attendant: 800,
      cityRate: 1_250_000,
      supervisorRate: 111_111,
      fees: { city: 1000, supervisor: 200, hub: 0 },
      total: 2000,
      maxFeeAmount: 1200,
      minMaxFeeRate: 1500,
      exact: true,
    });
  });
  it('50/40/10 Rp5,000', () => {
    const r = computeSplit(5000, SPLITS.plan2026);
    expect([r.attendant, r.fees.city, r.fees.supervisor, r.total]).toEqual([2000, 2500, 500, 5000]);
    expect(r.exact).toBe(true);
  });
  it('40/50/10 Rp5,000', () => {
    const r = computeSplit(5000, SPLITS.demoChange);
    expect(r).toMatchObject({ attendant: 2500, cityRate: 800_000, supervisorRate: 111_111, exact: true });
    expect([r.fees.city, r.fees.supervisor]).toEqual([2000, 500]);
  });
  it('appendix table rows', () => {
    const rows: [Split, number, number[]][] = [
      [SPLITS.launch2024, 2000, [700, 1_714_285, 1200, 52_631, 100, 1300, 1858]],
      [SPLITS.launch2024, 5000, [1750, 1_714_285, 3000, 52_631, 250, 3250, 1858]],
      [SPLITS.y2025, 2000, [400, 3_500_000, 1400, 111_111, 200, 1600, 4000]],
      [SPLITS.y2025, 5000, [1000, 3_500_000, 3500, 111_111, 500, 4000, 4000]],
      [SPLITS.demoChange, 2000, [1000, 800_000, 800, 111_111, 200, 1000, 1000]],
      [SPLITS.sidoarjo, 2000, [800, 1_500_000, 1200, 0, 0, 1200, 1500]],
      [SPLITS.sidoarjo, 5000, [2000, 1_500_000, 3000, 0, 0, 3000, 1500]],
    ];
    for (const [split, tariff, want] of rows) {
      const r = computeSplit(tariff, split);
      expect([
        r.attendant,
        r.cityRate,
        r.fees.city,
        r.supervisorRate,
        r.fees.supervisor,
        r.maxFeeAmount,
        r.minMaxFeeRate,
      ]).toEqual(want);
      expect(r.exact).toBe(true);
    }
  });
  it('only the city rate changes between splits when supervisor is 10%', () => {
    expect(hopsFor(SPLITS.plan2026)[1]).toEqual(hopsFor(SPLITS.demoChange)[1]);
    expect(hopsFor(SPLITS.y2025)[1]).toEqual(hopsFor(SPLITS.demoChange)[1]);
  });
});

describe('validation', () => {
  it('rejects bad splits', () => {
    expect(() => computeSplit(2000, { city: 50, attendant: 40, supervisor: 5 })).toThrow();
    expect(() => computeSplit(2000, { city: 90, attendant: 0, supervisor: 10 })).toThrow();
    expect(() => computeSplit(0, SPLITS.plan2026)).toThrow();
  });
  it('flags shares that are not whole rupiah', () => {
    const r = computeSplit(1001, SPLITS.plan2026);
    expect(r.exact).toBe(false);
    expect(r.reason).toMatch(/whole rupiah/);
  });
});

describe('exhaustive sweep', () => {
  it('every whole-percent split and every tariff Rp1,000-10,000 is exact or reported', () => {
    let exact = 0;
    let notExact = 0;
    let exactButWrong = 0;
    let otherReason = 0;
    for (let att = 1; att <= 100; att++) {
      for (let city = 0; city <= 100 - att; city++) {
        const split = { attendant: att, city, supervisor: 100 - att - city };
        for (let t = 1000; t <= 10000; t++) {
          const r = computeSplit(t, split);
          if (r.exact) {
            exact++;
            if (
              r.total !== t ||
              r.attendant !== r.expected.attendant ||
              r.fees.city !== r.expected.city ||
              r.fees.supervisor !== r.expected.supervisor
            )
              exactButWrong++;
          } else {
            notExact++;
            // Not exact only ever means the shares are not whole rupiah.
            if (!r.reason?.includes('whole rupiah')) otherReason++;
          }
        }
      }
    }
    expect(exactButWrong).toBe(0);
    expect(otherReason).toBe(0);
    expect(exact).toBeGreaterThan(0);
    expect(notExact).toBeGreaterThan(0);
  }, 120_000);

  it('every split is exact at tariffs that are multiples of Rp100', () => {
    let misses = 0;
    for (let att = 1; att <= 100; att++)
      for (let city = 0; city <= 100 - att; city++)
        for (let t = 100; t <= 20_000; t += 100)
          if (!computeSplit(t, { attendant: att, city, supervisor: 100 - att - city }).exact) misses++;
    expect(misses).toBe(0);
  }, 120_000);
});

describe('stale graph', () => {
  it("reproduces the Rp6,250 overcharge in the old city-first order, and the cap blocks it", () => {
    const s = staleGraph(5000, SPLITS.demoChange, hopsCityFirst(SPLITS.plan2026), hopsCityFirst(SPLITS.demoChange));
    expect(s.route.total).toBe(6250);
    expect(s.wouldOvercharge).toBe(1250);
    expect(s.blockedByCap).toBe(true);
  });
  it('in the city-first order both rates change between splits', () => {
    const a = hopsCityFirst(SPLITS.plan2026);
    const b = hopsCityFirst(SPLITS.demoChange);
    expect(a[1]!.rate).not.toBe(b[1]!.rate);
    expect(a[2]!.rate).not.toBe(b[2]!.rate);
  });
  it('in the KARCIS order only the city rate changes, and a fee rise is still blocked by the cap', () => {
    const a = hopsFor(SPLITS.plan2026);
    const b = hopsFor(SPLITS.demoChange);
    expect(a[1]!.rate).toBe(b[1]!.rate);
    expect(a[2]!.rate).not.toBe(b[2]!.rate);
    const s = staleGraph(5000, SPLITS.demoChange, a);
    expect(s.route.total).toBe(6250);
    expect(s.blockedByCap).toBe(true);
  });
  it('a fee drop with a stale (lower) graph triggers FeeInsufficient, not an overcharge', () => {
    // City raises its rate (40/50/10 -> 50/40/10) and the payer still holds 800,000.
    const s = staleGraph(5000, SPLITS.plan2026, hopsFor(SPLITS.demoChange));
    expect(s.feeInsufficient).toBe(true);
    expect(s.wouldOvercharge).toBe(0);
  });
});

describe('quota mode', () => {
  it('city share until the deposit is met, then 0', () => {
    expect(quotaPayment(2000, SPLITS.plan2026, 500)).toMatchObject({
      attendant: 800,
      quotaMet: false,
      remainingAfter: 0,
    });
    const after = quotaPayment(2000, SPLITS.plan2026, 0);
    expect(after).toMatchObject({ attendant: 1800, cityRate: 0, total: 2000, quotaMet: true });
    expect(after.fees).toEqual({ hub: 0, supervisor: 200, city: 0 });
  });
  it("simulates Bogor deposits with Surabaya tariffs", () => {
    const day = Array.from({ length: 900 }, (_, i) => (i % 3 === 0 ? 5000 : 2000));
    for (const deposit of [120_000, 480_000]) {
      const r = simulateQuotaDay(day, SPLITS.plan2026, deposit);
      expect(r.exactTotals).toBe(true);
      expect(r.cityTotal).toBeGreaterThanOrEqual(deposit);
      expect(r.cityTotal).toBeLessThan(deposit + 2500);
      expect(r.afterQuotaCityZero).toBe(true);
      expect(r.cityTotal + r.attendantTotal + r.supervisorTotal).toBe(day.reduce((a, b) => a + b, 0));
    }
  });
});

describe('attendantAmountFor', () => {
  it('recovers the attendant share from live rates', () => {
        expect(attendantAmountFor(2000, hopsFor(SPLITS.plan2026))).toBe(800);
    expect(attendantAmountFor(5000, hopsFor(SPLITS.demoChange))).toBe(2500);
    expect(attendantAmountFor(2000, [{ party: 'hub', rate: 0 }, { party: 'supervisor', rate: 111_111 }, { party: 'city', rate: 0 }])).toBe(1800);
  });
  it('agrees with computeSplit for every whole-percent split at Rp2,000 and Rp5,000', () => {
        for (let att = 1; att <= 100; att++)
      for (let city = 0; city <= 100 - att; city++)
        for (const t of [2000, 5000]) {
          const split = { attendant: att, city, supervisor: 100 - att - city };
          const r = computeSplit(t, split);
          if (r.exact) expect(attendantAmountFor(t, hopsFor(split))).toBe(r.attendant);
        }
  });
});
