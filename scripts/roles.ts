import { join } from 'node:path';

/** fnn nodes, one process each, each with its own key. */
export const NODE_ROLES = [
  'hub',
  'supervisor',
  'city',
  'attendant-a',
  'attendant-b',
  'attendant-c',
  'motorist-1',
  'motorist-2',
] as const;

/** Keys that are not fnn nodes. */
export const WALLET_ROLES = ['funder', 'token-issuer'] as const;

export const ROLES = [...WALLET_ROLES, ...NODE_ROLES] as const;
export type NodeRole = (typeof NODE_ROLES)[number];

export const dataDir = process.env.KARCIS_DATA ?? join(process.cwd(), '.secrets');

/** Port layout: node i gets RPC 8300+i, P2P 8400+i. */
export function ports(role: NodeRole) {
  const i = NODE_ROLES.indexOf(role);
  return { rpc: 8300 + i, p2p: 8400 + i };
}
