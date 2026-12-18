/** Shared helpers for scripts: node clients, balances, tIDR transfers. */
import { ccc } from '@ckb-ccc/core';
import { FiberClient } from '@karcis/fiber-rpc';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NODE_ROLES, dataDir, ports, type NodeRole } from './roles.js';
import { client, signerFor, tidrScriptJson, tidrTypeScript } from './token.js';

export { client, signerFor, tidrScriptJson, tidrTypeScript };

export function rpcToken(role: NodeRole): string | undefined {
  try {
    return readFileSync(join(dataDir, 'tokens', `${role}.token`), 'utf8').trim();
  } catch {
    return undefined;
  }
}

export function fiber(role: NodeRole): FiberClient {
  const host = process.env.KARCIS_RPC_HOST ?? '127.0.0.1';
  return new FiberClient({ url: `http://${host}:${ports(role).rpc}`, token: rpcToken(role) });
}

export const nodes = Object.fromEntries(NODE_ROLES.map((r) => [r, fiber(r)])) as Record<NodeRole, FiberClient>;

export async function lockOf(role: string) {
  return (await signerFor(role).getRecommendedAddressObj()).script;
}

export async function ckbBalance(role: string): Promise<bigint> {
  return client.getBalance([await lockOf(role)]);
}

export async function tidrBalance(role: string): Promise<bigint> {
  const lock = await lockOf(role);
  const type = await tidrTypeScript();
  let total = 0n;
  for await (const cell of client.findCells({ script: lock, scriptType: 'lock', scriptSearchMode: 'exact', filter: { script: type } })) {
    total += ccc.udtBalanceFrom(cell.outputData);
  }
  return total;
}

export function fmtCkb(shannons: bigint): string {
  return `${(Number(shannons) / 1e8).toFixed(2)} CKB`;
}

export async function waitTx(txHash: string, label = 'tx', timeoutMs = 300_000) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const tx = await client.getTransaction(txHash);
    if (tx?.status === 'committed') return tx;
    if (tx?.status === 'rejected') throw new Error(`${label} rejected: ${txHash}`);
    if (Date.now() > end) throw new Error(`${label} not committed in time: ${txHash}`);
    await new Promise((r) => setTimeout(r, 3000));
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function json(v: unknown) {
  return JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x), 2);
}
