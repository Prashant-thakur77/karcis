/** Topology of the KARCIS route and helpers to find each channel. */
import type { Channel, FiberClient } from '@karcis/fiber-rpc';
import { computeSplit, SPLITS, type Split } from '@karcis/fee-math';
import { NODE_ROLES, ports, type NodeRole } from './roles.js';
import { nodes, sleep } from './lib.js';

export const ATTENDANTS = ['attendant-a', 'attendant-b', 'attendant-c'] as const;
export type Attendant = (typeof ATTENDANTS)[number];
export const MOTORISTS = ['motorist-1', 'motorist-2'] as const;

/** Public token channels, funded on the sending side for one busy day. */
export const CHANNELS: { from: NodeRole; to: NodeRole; amount: bigint; fee: (s: Split) => number }[] = [
  { from: 'hub', to: 'supervisor', amount: 1_500_000n, fee: () => 0 },
  { from: 'supervisor', to: 'city', amount: 1_500_000n, fee: (s) => computeSplit(2000, s).supervisorRate },
  ...ATTENDANTS.map((a) => ({ from: 'city' as NodeRole, to: a as NodeRole, amount: 800_000n, fee: (s: Split) => computeSplit(2000, s).cityRate })),
];

/** One-way prepaid channels from the hosted demo motorists to the hub. */
export const PREPAID = MOTORISTS.map((m) => ({ from: m as NodeRole, to: 'hub' as NodeRole, amount: 300_000n }));

export const DEFAULT_SPLIT: Split = SPLITS.plan2026;

const pubkeys = new Map<NodeRole, string>();
export async function pubkeyOf(role: NodeRole): Promise<string> {
  if (!pubkeys.has(role)) pubkeys.set(role, (await nodes[role].nodeInfo()).pubkey);
  return pubkeys.get(role)!;
}

export async function roleOfPubkey(pubkey: string): Promise<NodeRole | undefined> {
  for (const r of NODE_ROLES) if ((await pubkeyOf(r)) === pubkey) return r;
  return undefined;
}

/** Multiaddr to reach a role's node from this machine. */
export async function localAddr(role: NodeRole): Promise<string> {
  const info = await nodes[role].nodeInfo();
  const peerId = info.addresses.map((a) => a.match(/\/p2p\/(\w+)/)?.[1]).find(Boolean);
  if (!peerId) throw new Error(`${role} announces no p2p id`);
  return `/ip4/127.0.0.1/tcp/${ports(role).p2p}/p2p/${peerId}`;
}

export async function connect(a: NodeRole, b: NodeRole) {
  const { peers } = await nodes[a].listPeers();
  const pk = await pubkeyOf(b);
  if (peers.some((p) => p.pubkey === pk)) return;
  await nodes[a].connectPeer({ address: await localAddr(b) });
  for (let i = 0; i < 50; i++) {
    const { peers: now } = await nodes[a].listPeers();
    if (now.some((p) => p.pubkey === pk)) return;
    await sleep(200);
  }
  throw new Error(`${a} could not connect to ${b}`);
}

/** The ready (or pending) channel between two roles, seen from `from`. */
export async function channelBetween(from: NodeRole, to: NodeRole, opts: { pending?: boolean } = {}): Promise<Channel | undefined> {
  const pk = await pubkeyOf(to);
  const { channels } = await nodes[from].listChannels(opts.pending ? { pubkey: pk, only_pending: true } : { pubkey: pk });
  return channels.find((c) => (opts.pending ? c.state.state_name !== 'Closed' && !c.failure_detail : c.state.state_name === 'ChannelReady'));
}

export function client(role: NodeRole): FiberClient {
  return nodes[role];
}
