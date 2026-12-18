/** Typed, defensive view of /api/results (measure/results.json). Every number on the site comes from here. */
import { useLive } from './api';

export interface Lat {
  n: number;
  median_ms: number;
  p95_ms: number;
  max_ms?: number;
}
export interface Results {
  generatedAt?: string;
  conditions?: { at: string; fnn: string; network: string; machine: string; topology: string; gossipIntervalMs: number; payers?: string[] };
  headline?: { median_s: number; p95_s: number; n: number; success_rate: number; baseline_hours: number; speedup_vs_24h: number };
  m1?: { baseline?: string; tuning?: Run; runs?: Run[] };
  m2?: { checked: number; exact: number; exact_rate: number; overcharges: number };
  m3?: { definition: string; n: number; rate: number; baseline: string };
  m4?: { gossip1s?: M4 | null; gossip20s?: M4 | null };
  m5?: { gossip1s?: M5 | null; gossip20s?: M5 | null };
  m6?: { simulated?: { deposit: number; vehicles: number; depositCoveredAtVehicle: number; everyPaymentExact: boolean }[]; live?: Record<string, unknown> };
  m7?: { by_load?: { concurrent: number; payments: number; succeeded: number; median_ms: number; p95_ms: number; max_ms: number }[]; levels?: { concurrency: number; n: number; ok: number; median_ms: number }[] };
  m8?: { label: string; planned_minutes: number; complete: boolean; payments: number; succeeded: number; success_rate: number; median_ms: number; p95_ms: number }[];
  m9?: Record<string, unknown>;
  m10?: { open_channels: number; locked_ckb_total: number; locked_ckb_per_channel_median: number; locked_usd_total: number; funding_fees_ckb_total: number; funding_fees_usd_total: number; ckb_usd: number; ckb_usd_source: string };
  negatives?: { metric: string; finding: string; cause: string; mitigation: string }[];
  negative?: { metric: string; finding: string; cause: string; mitigation: string };
}
export interface Run {
  label: string;
  at: string;
  n: number;
  succeeded: number;
  success_rate: number;
  median_ms: number;
  p95_ms: number;
  p99_ms: number;
  min_ms: number;
  max_ms: number;
  exact: number;
  checked: number;
  overcharges: number;
}
export interface M4 {
  label: string;
  gossip_interval_ms: number;
  trials: number;
  propagation: Lat;
  first_correct_payment?: Lat & { via_fee_retry: number };
  wallet_payment_after_propagation_exact: number;
}
export interface M5Side {
  trials: number;
  truly_stale: number;
  refused_nothing_charged: number;
  paid_after_fee_retry: number;
  overcharges: number;
  max_charged: number;
}
export interface M5 {
  drop: M5Side;
  rise: M5Side;
}

export function useResults(): Results | null {
  return useLive<Results>('/results', 60_000).data;
}

export const secs = (ms: number | null | undefined, d = 2) => (ms === null || ms === undefined || !Number.isFinite(ms) ? '–' : `${(ms / 1000).toFixed(d)} s`);
