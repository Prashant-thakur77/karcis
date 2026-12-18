/** Shared helpers for the measurement harness. Every number KARCIS publishes comes from these runs. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { nodes, sleep, tidrScriptJson, json } from '../scripts/lib.js';
import { channelBetween, pubkeyOf, ATTENDANTS } from '../scripts/network.js';
import type { NodeRole } from '../scripts/roles.js';

export const RAW = join(process.cwd(), 'measure', 'raw');
export const RESULTS = join(process.cwd(), 'measure', 'results.json');
mkdirSync(RAW, { recursive: true });

export function saveRaw(name: string, data: unknown) {
  writeFileSync(join(RAW, `${name}.json`), json(data));
}
export function loadRaw<T>(name: string): T | undefined {
  const p = join(RAW, `${name}.json`);
  return existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')) as T) : undefined;
}

export function pct(xs: number[], p: number): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const i = Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1));
  return s[i]!;
}
export const median = (xs: number[]) => pct(xs, 50);

/** Payers used by the runs; KARCIS_PAYERS=motorist-2 runs with one payer (written into the conditions). */
export const PAYERS = (process.env.KARCIS_PAYERS ?? 'motorist-1,motorist-2').split(',') as NodeRole[];
export const payerAt = (i: number) => PAYERS[i % PAYERS.length]!;

/** Conditions written next to every run. */
export async function conditions() {
  const info = await nodes.hub.nodeInfo();
  const { cpus, totalmem, hostname: _h } = await import('node:os');
  return {
    at: new Date().toISOString(),
    fnn: `${info.version} (${info.commit_hash})`,
    network: 'CKB testnet (Pudge)',
    machine: `${cpus().length} vCPU, ${Math.round(totalmem() / 2 ** 30)} GB RAM`,
    topology: 'all 8 fnn nodes on one machine, P2P over localhost; chain via public testnet RPC',
    gossipIntervalMs: Number(process.env.KARCIS_GOSSIP_MS ?? 1000),
    payers: PAYERS,
  };
}

/** Move tIDR back towards the hub so the forward channels can carry another batch. */
export async function rebalance(log = console.log) {
  const udt = await tidrScriptJson();
  const moves: { from: NodeRole; amount: bigint }[] = [];
  // Attendants first: their cash-out is forwarded by the city and the supervisor,
  // so those hops must still hold the balance. Then the city's own redemption.
  // Each cash-out is capped by what the city -> supervisor and supervisor -> hub hops can still forward.
  const supRoom = (await channelBetween('supervisor', 'hub'))?.local_balance ?? 0n;
  const cityLocal = (await channelBetween('city', 'supervisor'))?.local_balance ?? 0n;
  let cityRoom = cityLocal < supRoom ? cityLocal : supRoom;
  for (const a of ATTENDANTS) {
    const ch = await channelBetween(a, 'city');
    const amount = ch ? (ch.local_balance < cityRoom ? ch.local_balance : cityRoom) : 0n;
    if (amount > 0n) {
      moves.push({ from: a, amount });
      cityRoom -= amount;
    }
  }
  const out = [];
  for (const m of [...moves, { from: 'city' as NodeRole, amount: -1n }]) {
    if (m.amount === -1n) {
      const cityUp = await channelBetween('city', 'supervisor');
      const supUp = (await channelBetween('supervisor', 'hub'))?.local_balance ?? 0n;
      if (!cityUp || cityUp.local_balance === 0n || supUp === 0n) continue;
      m.amount = cityUp.local_balance < supUp ? cityUp.local_balance : supUp;
    }
    const inv = await nodes.hub.newInvoice({ amount: m.amount, currency: 'Fibt', udt_type_script: udt, description: `KARCIS rebalance ${m.from}`, expiry: 600 });
    try {
      await nodes[m.from].sendPayment({ invoice: inv.invoice_address, udt_type_script: udt, max_fee_amount: 0, max_fee_rate: 0, timeout: 60 });
      const p = await nodes[m.from].waitPayment(inv.invoice.data.payment_hash, { timeoutMs: 60_000 });
      out.push({ from: m.from, amount: Number(m.amount), status: p.status, error: p.failed_error ?? null });
    } catch (e) {
      out.push({ from: m.from, amount: Number(m.amount), status: 'Refused', error: (e as Error).message });
    }
  }
  // Supervisor sends its accumulated balance on the hub channel back too.
  const supUp = await channelBetween('supervisor', 'hub');
  if (supUp && supUp.local_balance > 0n) {
    const inv = await nodes.hub.newInvoice({ amount: supUp.local_balance, currency: 'Fibt', udt_type_script: udt, description: 'KARCIS rebalance supervisor', expiry: 600 });
    try {
      await nodes.supervisor.sendPayment({ invoice: inv.invoice_address, udt_type_script: udt, max_fee_amount: 0, max_fee_rate: 0, timeout: 60 });
      const p = await nodes.supervisor.waitPayment(inv.invoice.data.payment_hash, { timeoutMs: 60_000 });
      out.push({ from: 'supervisor', amount: Number(supUp.local_balance), status: p.status, error: p.failed_error ?? null });
    } catch (e) {
      out.push({ from: 'supervisor', amount: Number(supUp.local_balance), status: 'Refused', error: (e as Error).message });
    }
  }
  log('rebalance', JSON.stringify(out));
  return out;
}

/** Forward-direction balances on the route. */
export async function forwardBalances() {
  const pairs: [NodeRole, NodeRole][] = [
    ['hub', 'supervisor'],
    ['supervisor', 'city'],
    ['city', 'attendant-a'],
    ['city', 'attendant-b'],
    ['city', 'attendant-c'],
  ];
  const out: Record<string, number> = {};
  for (const [a, b] of pairs) out[`${a}>${b}`] = Number((await channelBetween(a, b))?.local_balance ?? 0n);
  return out;
}

export async function setCityRate(att: NodeRole, rate: number) {
  const ch = await channelBetween('city', att);
  if (!ch) throw new Error(`no city channel to ${att}`);
  await nodes.city.updateChannel({ channel_id: ch.channel_id, tlc_fee_proportional_millionths: rate });
  return Date.now();
}

export { nodes, sleep, pubkeyOf, channelBetween };
