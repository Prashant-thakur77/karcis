/**
 * KARCIS fee maths.
 *
 * One parking payment travels motorist -> hub -> supervisor -> city -> attendant.
 * The attendant's invoice is for the attendant's share. The city's and the
 * supervisor's shares are the routing fees their nodes charge on the hop they
 * forward. Fiber computes each fee as ceil(rate * amount / 1e6), where amount is
 * what the next hop must receive, so fees stack from the recipient backwards.
 *
 * All amounts are integers in token base units (1 unit = Rp1).
 */

export const MILLION = 1_000_000;

/** Percent split of a tariff. Must sum to 100. */
export interface Split {
  city: number;
  attendant: number;
  supervisor: number;
}

/** A forwarding hop: who forwards, at what fee rate (millionths). */
export interface Hop {
  party: 'hub' | 'supervisor' | 'city';
  rate: number;
}

export interface RouteFees {
  /** Amount the attendant's invoice asks for. */
  attendant: number;
  /** Fee kept by each forwarding party, in hop order from payer side. */
  fees: Record<Hop['party'], number>;
  /** What leaves the motorist's channel. */
  total: number;
}

export interface SplitResult extends RouteFees {
  tariff: number;
  split: Split;
  cityRate: number;
  supervisorRate: number;
  hubRate: number;
  /** max_fee_amount for send_payment: tariff minus the attendant's share. */
  maxFeeAmount: number;
  /** Smallest max_fee_rate (per thousand) whose budget covers maxFeeAmount. */
  minMaxFeeRate: number;
  /** Expected shares (tariff x percent / 100). */
  expected: { attendant: number; city: number; supervisor: number };
  exact: boolean;
  /** Why the split is not exact, when it is not. */
  reason?: string;
}

/** Fiber's fee for one hop: ceil(amount * rate / 1e6). */
export function hopFee(amountToForward: number, rate: number): number {
  assertInt(amountToForward, 'amount');
  assertInt(rate, 'rate');
  if (amountToForward < 0 || rate < 0) throw new RangeError('negative amount or rate');
  return ceilDiv(amountToForward * rate, MILLION);
}

/**
 * Stack fees from the recipient backwards. `hops` is in route order from the
 * payer side (e.g. hub, supervisor, city); the last hop forwards to the attendant.
 */
export function routeFees(attendantAmount: number, hops: Hop[]): RouteFees {
  const fees: Record<Hop['party'], number> = { hub: 0, supervisor: 0, city: 0 };
  let amount = attendantAmount;
  for (let i = hops.length - 1; i >= 0; i--) {
    const hop = hops[i]!;
    const fee = hopFee(amount, hop.rate);
    fees[hop.party] += fee;
    amount += fee;
  }
  return { attendant: attendantAmount, fees, total: amount };
}

export function validateSplit(split: Split): void {
  for (const k of ['city', 'attendant', 'supervisor'] as const) {
    assertInt(split[k], k);
    if (split[k] < 0 || split[k] > 100) throw new RangeError(`${k} percent out of range`);
  }
  if (split.city + split.attendant + split.supervisor !== 100) {
    throw new RangeError('split must sum to 100');
  }
  if (split.attendant === 0) throw new RangeError('attendant share must be above 0');
}

/** City rate = floor(city% / attendant% x 1e6). */
export function cityRate(split: Split): number {
  return Math.floor((split.city * MILLION) / split.attendant);
}

/** Supervisor rate = floor(supervisor% / (attendant% + city%) x 1e6). */
export function supervisorRate(split: Split): number {
  return Math.floor((split.supervisor * MILLION) / (split.attendant + split.city));
}

/** Route order used by KARCIS: hub -> supervisor -> city -> attendant. */
export function hopsFor(split: Split): Hop[] {
  return [
    { party: 'hub', rate: 0 },
    { party: 'supervisor', rate: supervisorRate(split) },
    { party: 'city', rate: cityRate(split) },
  ];
}

export function minMaxFeeRate(attendant: number, maxFeeAmount: number): number {
  if (maxFeeAmount === 0) return 0;
  return ceilDiv(maxFeeAmount * 1000, attendant);
}

/** Compute the full split for one tariff, and say whether Fiber will pay it exactly. */
export function computeSplit(tariff: number, split: Split): SplitResult {
  assertInt(tariff, 'tariff');
  if (tariff <= 0) throw new RangeError('tariff must be positive');
  validateSplit(split);

  const share = (pct: number) => (tariff * pct) / 100;
  const expected = {
    attendant: share(split.attendant),
    city: share(split.city),
    supervisor: share(split.supervisor),
  };
  const hops = hopsFor(split);
  const attendant = Math.floor(expected.attendant);
  const route = routeFees(attendant, hops);
  const maxFeeAmount = tariff - attendant;

  let reason: string | undefined;
  if (!Number.isInteger(expected.attendant) || !Number.isInteger(expected.city) || !Number.isInteger(expected.supervisor)) {
    reason = 'shares are not whole rupiah at this tariff';
  } else if (route.fees.city !== expected.city) {
    reason = `city fee ${route.fees.city} != ${expected.city}`;
  } else if (route.fees.supervisor !== expected.supervisor) {
    reason = `supervisor fee ${route.fees.supervisor} != ${expected.supervisor}`;
  } else if (route.total !== tariff) {
    reason = `total ${route.total} != tariff ${tariff}`;
  }

  return {
    ...route,
    tariff,
    split,
    hubRate: 0,
    cityRate: hops[2]!.rate,
    supervisorRate: hops[1]!.rate,
    maxFeeAmount,
    minMaxFeeRate: minMaxFeeRate(attendant, maxFeeAmount),
    expected,
    exact: reason === undefined,
    ...(reason ? { reason } : {}),
  };
}

export interface StaleOutcome {
  /** Fees the payer's (stale) graph would attach. */
  route: RouteFees;
  /** Budget the API handed out for the new split. */
  maxFeeAmount: number;
  /** True when Fiber refuses the route because fees exceed the budget. */
  blockedByCap: boolean;
  /** True when the stale fee is below the hop's current fee: the hop answers FeeInsufficient and the payer retries. */
  feeInsufficient: boolean;
  /** What the motorist would be overcharged if nothing stopped it. */
  wouldOvercharge: number;
}

/**
 * The stale-graph case: the invoice is for the NEW split's attendant amount, but
 * the payer's graph still holds the OLD rates.
 */
export function staleGraph(
  tariff: number,
  newSplit: Split,
  oldHops: Hop[],
  newHops: Hop[] = hopsFor(newSplit),
): StaleOutcome {
  const fresh = computeSplit(tariff, newSplit);
  const route = routeFees(fresh.attendant, oldHops);
  const feeTotal = route.total - fresh.attendant;
  const correct = routeFees(fresh.attendant, newHops);
  let feeInsufficient = false;
  // A hop whose stale fee is lower than its live fee refuses the TLC.
  let amount = fresh.attendant;
  for (let i = oldHops.length - 1; i >= 0; i--) {
    const stale = hopFee(amount, oldHops[i]!.rate);
    const live = hopFee(amount, newHops[i]!.rate);
    if (stale < live) feeInsufficient = true;
    amount += stale;
  }
  return {
    route,
    maxFeeAmount: fresh.maxFeeAmount,
    blockedByCap: feeTotal > fresh.maxFeeAmount,
    feeInsufficient,
    wouldOvercharge: Math.max(0, route.total - correct.total),
  };
}

/** The older route order, city before supervisor, kept to show why KARCIS does not use it. */
export function hopsCityFirst(split: Split): Hop[] {
  return [
    { party: 'hub', rate: 0 },
    { party: 'city', rate: Math.floor((split.city * MILLION) / (split.attendant + split.supervisor)) },
    { party: 'supervisor', rate: split.attendant ? Math.floor((split.supervisor * MILLION) / split.attendant) : 0 },
  ];
}

export interface QuotaPayment {
  /** Invoice amount for the attendant. */
  attendant: number;
  cityRate: number;
  fees: RouteFees['fees'];
  total: number;
  /** Deposit still owed after this payment. */
  remainingAfter: number;
  /** True once the day's deposit is covered and the city's fee is 0. */
  quotaMet: boolean;
}

/**
 * Quota mode: the city's fee stays on until the day's deposit is covered, then
 * the city's rate on that attendant's channel drops to 0 and the attendant's
 * invoice grows by the city's share. The supervisor's share is unchanged.
 */
export function quotaPayment(tariff: number, split: Split, depositRemaining: number): QuotaPayment {
  const normal = computeSplit(tariff, split);
  if (depositRemaining > 0) {
    return {
      attendant: normal.attendant,
      cityRate: normal.cityRate,
      fees: normal.fees,
      total: normal.total,
      remainingAfter: Math.max(0, depositRemaining - normal.fees.city),
      quotaMet: false,
    };
  }
  const attendant = tariff - normal.expected.supervisor;
  const route = routeFees(attendant, [
    { party: 'hub', rate: 0 },
    { party: 'supervisor', rate: normal.supervisorRate },
    { party: 'city', rate: 0 },
  ]);
  return {
    attendant,
    cityRate: 0,
    fees: route.fees,
    total: route.total,
    remainingAfter: 0,
    quotaMet: true,
  };
}

/** Simulate one day of quota mode. */
export function simulateQuotaDay(tariffs: number[], split: Split, deposit: number) {
  let remaining = deposit;
  const payments: QuotaPayment[] = [];
  for (const t of tariffs) {
    const p = quotaPayment(t, split, remaining);
    remaining = p.remainingAfter;
    payments.push(p);
  }
  const after = payments.filter((p) => p.quotaMet);
  return {
    payments,
    cityTotal: payments.reduce((s, p) => s + p.fees.city, 0),
    attendantTotal: payments.reduce((s, p) => s + p.attendant, 0),
    supervisorTotal: payments.reduce((s, p) => s + p.fees.supervisor, 0),
    paymentsAfterQuota: after.length,
    afterQuotaCityZero: after.every((p) => p.fees.city === 0),
    exactTotals: payments.every((p, i) => p.total === tariffs[i]),
  };
}

function ceilDiv(a: number, b: number): number {
  return Math.floor((a + b - 1) / b);
}

function assertInt(n: number, name: string): void {
  if (!Number.isSafeInteger(n)) throw new TypeError(`${name} must be a safe integer`);
}

/** Named splits used across the product. */
export const SPLITS = {
  launch2024: { city: 60, attendant: 35, supervisor: 5 },
  y2025: { city: 70, attendant: 20, supervisor: 10 },
  plan2026: { city: 50, attendant: 40, supervisor: 10 },
  demoChange: { city: 40, attendant: 50, supervisor: 10 },
  sidoarjo: { city: 60, attendant: 40, supervisor: 0 },
} as const satisfies Record<string, Split>;

export const TARIFFS = { motorbike: 2000, car: 5000 } as const;
export type VehicleClass = keyof typeof TARIFFS;

/**
 * Invoice amount for the attendant given the LIVE rates on the route, so the
 * motorist pays exactly the tariff. Returns undefined when no amount does.
 * total(A) = A + fees(A) is non-decreasing in A, so a binary search finds it.
 */
export function attendantAmountFor(tariff: number, hops: Hop[]): number | undefined {
  let lo = 1;
  let hi = tariff;
  while (lo < hi) {
    const mid = Math.floor((lo + hi + 1) / 2);
    if (routeFees(mid, hops).total <= tariff) lo = mid;
    else hi = mid - 1;
  }
  return routeFees(lo, hops).total === tariff ? lo : undefined;
}
