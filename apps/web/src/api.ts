import { useEffect, useRef, useState } from 'react';

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(json.error ?? 'error', json.message ?? `HTTP ${res.status}`, res.status);
  return json as T;
}

export interface Shares {
  attendant: number;
  city: number;
  supervisor: number;
  hub: number;
}

export interface Point {
  id: string;
  street: string;
  area: string;
  attendant: 'attendant-a' | 'attendant-b' | 'attendant-c';
  attendantName: string;
}

export interface Receipt {
  paymentHash: string;
  pointId: string;
  attendant: string;
  vehicleClass: 'motorbike' | 'car';
  tariff: number;
  shares: Shares;
  rates: { party: string; rate: number }[];
  splitVersion: number;
  quotaMet: boolean;
  maxFeeAmount: number;
  payer: string | null;
  status: string;
  error: string | null;
  startedAt: number | null;
  paidAt: number | null;
  scanToPaidMs: number | null;
  deltas: Record<string, number> | null;
  exact: boolean | null;
  route: { pubkey: string; amount: string; channel_outpoint: string }[] | null;
  disputeStatus?: string | null;
  /** Paid, then refunded after a motorist's report: not counted as anyone's income. */
  refunded?: boolean;
}

export interface Split {
  city: number;
  attendant: number;
  supervisor: number;
  version?: number;
}

export interface Config {
  points: Point[];
  tariffs: { motorbike: number; car: number };
  split: Split & { version: number; appliedAt: number };
  pending: Record<string, number> | null;
  personas: { id: string; name: string }[];
  liveVsMocked: { live: string[]; mocked: string[] };
  nodes: { role: string; pubkey: string | null; online: boolean }[];
}

export type KarcisEvent =
  | { type: 'payment'; receipt: Receipt }
  | { type: 'payment_failed'; receipt: Receipt }
  | { type: 'payment_pending'; hash: string; attendant: string }
  | { type: 'agent'; entry: unknown }
  | { type: 'split_scheduled' | 'split_applied' | 'split_propagated' | 'quota' | 'quota_met' | 'cashout' | 'redeem' | 'split_updating'; [k: string]: unknown };

/** One shared EventSource for the whole app (browsers allow few connections per host). */
const listeners = new Set<(e: KarcisEvent) => void>();
let source: EventSource | null = null;
function ensureSource() {
  if (source || typeof EventSource === 'undefined') return;
  source = new EventSource('/api/events');
  source.onmessage = (m) => {
    let e: KarcisEvent;
    try {
      e = JSON.parse(m.data);
    } catch {
      return;
    }
    listeners.forEach((l) => l(e));
  };
}

/** Subscribe to the server's live events. */
export function useEvents(onEvent: (e: KarcisEvent) => void) {
  const ref = useRef(onEvent);
  ref.current = onEvent;
  useEffect(() => {
    ensureSource();
    const l = (e: KarcisEvent) => ref.current(e);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
}

/** The time of the oldest figures on screen that could not be refreshed, for the connection strip. */
const staleListeners = new Set<(at: number | null) => void>();
const staleBy = new Map<string, number>();
function markStale(path: string, at: number | null) {
  if (at === null) staleBy.delete(path);
  else staleBy.set(path, at);
  const oldest = staleBy.size ? Math.min(...staleBy.values()) : null;
  staleListeners.forEach((l) => l(oldest));
}
export function useStaleSince() {
  const [at, setAt] = useState<number | null>(staleBy.size ? Math.min(...staleBy.values()) : null);
  useEffect(() => {
    staleListeners.add(setAt);
    return () => {
      staleListeners.delete(setAt);
    };
  }, []);
  return at;
}

const SAVE_PREFIX = 'karcis-live:';
function readSaved<T>(path: string): { at: number; data: T } | null {
  try {
    const raw = localStorage.getItem(SAVE_PREFIX + path);
    return raw ? (JSON.parse(raw) as { at: number; data: T }) : null;
  } catch {
    return null;
  }
}
function save(path: string, data: unknown) {
  try {
    const raw = JSON.stringify({ at: Date.now(), data });
    // Keep the last good copy of small screens only, so a phone that loses signal still shows its figures.
    if (raw.length < 150_000) localStorage.setItem(SAVE_PREFIX + path, raw);
  } catch {
    /* storage full or blocked: carry on without it */
  }
}

/** Poll a GET endpoint, refreshing on every live event. Keeps the last good answer for when the connection drops. */
export function useLive<T>(path: string | null, intervalMs = 5000) {
  const [data, setData] = useState<T | null>(() => (path ? (readSaved<T>(path)?.data ?? null) : null));
  const [savedAt, setSavedAt] = useState<number | null>(() => (path ? (readSaved<T>(path)?.at ?? null) : null));
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEvents((e) => {
    if (e.type !== 'payment_pending' && e.type !== 'split_updating') setTick((t) => t + 1);
  });
  useEffect(() => {
    if (!path) return;
    let alive = true;
    const saved = readSaved<T>(path);
    if (saved) {
      setData(saved.data);
      setSavedAt(saved.at);
    }
    const load = () =>
      api<T>(path)
        .then((d) => {
          if (!alive) return;
          setData(d);
          setError(null);
          setSavedAt(null);
          markStale(path, null);
          save(path, d);
        })
        .catch((e) => {
          if (!alive) return;
          setError(e.message);
          const s = readSaved<T>(path);
          if (s) markStale(path, s.at);
        });
    load();
    const t = setInterval(load, intervalMs);
    return () => {
      alive = false;
      clearInterval(t);
      markStale(path, null);
    };
  }, [path, intervalMs, tick]);
  return { data, error, savedAt: error ? savedAt ?? readSaved(path ?? '')?.at ?? null : null, reload: () => setTick((t) => t + 1) };
}

export const rp = (n: number | null | undefined) => (n === null || n === undefined ? '–' : `Rp${Math.round(n).toLocaleString('id-ID')}`);
export const short = (s: string | null | undefined, n = 8) => (s ? `${s.slice(0, n + 2)}…${s.slice(-4)}` : '–');
export const ROLE_LABEL: Record<string, string> = {
  hub: 'Hub (operator / bank)',
  supervisor: 'Supervisor',
  city: 'City',
  'attendant-a': 'Attendant A',
  'attendant-b': 'Attendant B',
  'attendant-c': 'Attendant C',
  'motorist-1': 'Demo motorist 1',
  'motorist-2': 'Demo motorist 2',
};
export const EXPLORER_TX = 'https://testnet.explorer.nervos.org/transaction/';
export function outpointTx(outpoint: string | null | undefined) {
  return outpoint ? outpoint.slice(0, 66) : null;
}

/** A 4-character code both phones show for the same payment, so attendant and motorist can match it at the kerb. */
export const matchCode = (hash: string | null | undefined) => (hash ? hash.replace(/^0x/, '').slice(0, 4).toUpperCase() : '----');
/** A time in Surabaya's zone (WIB), hours and minutes. */
export const wib = (ms: number | null | undefined) =>
  ms ? `${new Date(ms).toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' })} WIB` : '';
