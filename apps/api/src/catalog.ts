/** Demo parking points, tariffs and personas. Street names are real Surabaya streets; people are fictional. */
import { TARIFFS, type VehicleClass } from '@karcis/fee-math';

export interface Point {
  id: string;
  street: string;
  area: string;
  attendant: 'attendant-a' | 'attendant-b' | 'attendant-c';
  attendantName: string;
  lat: number;
  lng: number;
}

export const POINTS: Point[] = [
  { id: 'SBY-TJN-01', street: 'Jl. Tunjungan', area: 'Genteng', attendant: 'attendant-a', attendantName: 'Pak Darto', lat: -7.2594, lng: 112.7383 },
  { id: 'SBY-BKL-02', street: 'Taman Bungkul', area: 'Darmo', attendant: 'attendant-b', attendantName: 'Bu Sri', lat: -7.2913, lng: 112.7398 },
  { id: 'SBY-DRM-03', street: 'Jl. Raya Darmo', area: 'Wonokromo', attendant: 'attendant-c', attendantName: 'Mas Yanto', lat: -7.2876, lng: 112.7377 },
];

export const MOTORIST_PERSONAS = [
  { id: 'motorist-1', name: 'Demo motorist 1' },
  { id: 'motorist-2', name: 'Demo motorist 2' },
] as const;

export function pointById(id: string): Point | undefined {
  return POINTS.find((p) => p.id === id);
}

export function tariffOf(vc: VehicleClass): number {
  return TARIFFS[vc];
}

/** What is live on testnet and what is mocked. Shown on the judge page, README and video. */
export const LIVE_VS_MOCKED = {
  live: [
    'Every payment: a real Fiber payment on CKB testnet (fnn v0.10.1) over 4 hops',
    "Each party's share: the routing fee its own node keeps, read back from list_channels",
    'Split changes: update_channel on the city node, spread by gossip',
    'Quota mode: the city fee set to 0 by update_channel once the deposit is covered',
    'Cash-out and redemption legs: real Fiber payments back towards the hub',
    'Receipts: payment hash, per-hop amounts, node pubkeys and channel outpoints',
  ],
  mocked: [
    'Rupiah: tIDR is a self-issued xUDT test token (1 unit = Rp1), not rupiah and not e-money',
    'Top-up: no bank or QRIS money comes in; demo wallets are pre-funded with tIDR',
    "Bank cash-out: the bank transfer to the attendant's account is simulated",
    'Hosted demo wallets: judge personas pay from motorist nodes run by KARCIS',
    'Hosted attendant nodes: each attendant has its own key, but the nodes run on our server',
  ],
};
