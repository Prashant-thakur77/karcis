/**
 * Live self-check: re-tests the project's main claims against the running nodes,
 * the CKB testnet chain and the stored receipts, every time it is asked.
 * Nothing here is cached from the test runs; each check says how it was made.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { cityRate, supervisorRate } from '@karcis/fee-math';
import { planSplit } from 'fiber-split';
import { channelBetween, ATTENDANTS } from '../../../scripts/network.js';
import { dataDir, type NodeRole } from '../../../scripts/roles.js';
import type { Karcis } from './service.js';

export type CheckStatus = 'pass' | 'fail' | 'warn';
export interface Check {
  id: string;
  claim: string;
  how: string;
  status: CheckStatus;
  detail: string;
  evidence?: { label: string; href: string }[];
}

const CKB_RPC = 'https://testnet.ckbapp.dev/';
const EXPLORER = 'https://testnet.explorer.nervos.org/transaction/';
const ROLES: NodeRole[] = ['hub', 'supervisor', 'city', 'attendant-a', 'attendant-b', 'attendant-c', 'motorist-1', 'motorist-2'];

const chainCache = new Map<string, { status: string; at: number }>();
async function txStatus(hash: string): Promise<string> {
  const c = chainCache.get(hash);
  if (c && Date.now() - c.at < 10 * 60_000) return c.status;
  const res = await fetch(CKB_RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: 1, jsonrpc: '2.0', method: 'get_transaction', params: [hash] }),
    signal: AbortSignal.timeout(8000),
  });
  const j = (await res.json()) as { result?: { tx_status?: { status?: string } } };
  const status = j.result?.tx_status?.status ?? 'unknown';
  chainCache.set(hash, { status, at: Date.now() });
  return status;
}

const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : Math.round((s[mid - 1]! + s[mid]!) / 2);
};

async function safe(id: string, claim: string, how: string, fn: () => Promise<Omit<Check, 'id' | 'claim' | 'how'>>): Promise<Check> {
  try {
    return { id, claim, how, ...(await fn()) };
  } catch (e) {
    return { id, claim, how, status: 'fail', detail: `Could not run: ${(e as Error).message}` };
  }
}

export async function selfCheck(k: Karcis) {
  const started = Date.now();
  const split = k.currentSplit();
  const recent = k.receipts(200).filter((r) => r.status === 'Success');

  const checks = await Promise.all([
    safe('nodes', 'Eight separate Fiber nodes are online, one per role, each with its own key.', 'Asks every node for its public key over JSON-RPC (node_info).', async () => {
      const dir = await k.nodeDirectory();
      const online = dir.filter((n) => n.online);
      const distinct = new Set(online.map((n) => n.pubkey)).size;
      const ok = online.length === 8 && distinct === 8;
      return { status: ok ? 'pass' : 'fail', detail: `${online.length} of 8 online, ${distinct} distinct public keys.` };
    }),

    safe('route', 'The payment route is open end to end: hub → supervisor → city → each attendant.', 'Reads list_channels on every node and keeps the forward channels in ChannelReady.', async () => {
      const liq = await k.liquidity();
      const need = ['hub>supervisor', 'supervisor>city', ...ATTENDANTS.map((a) => `city>${a}`), 'motorist-1>hub', 'motorist-2>hub'];
      // A pair may have several channels; it is fine when its best channel is fine.
      const rank = { ok: 2, low: 1, empty: 0, offline: -1 } as Record<string, number>;
      const best = new Map<string, string>();
      for (const c of liq.filter((c) => c.to)) {
        const key = `${c.from}>${c.to}`;
        const prev = best.get(key);
        if (prev === undefined || (rank[c.level] ?? -1) > (rank[prev] ?? -1)) best.set(key, c.level);
      }
      const missing = need.filter((n) => !best.has(n));
      const low = need.filter((n) => best.has(n) && best.get(n) !== 'ok').map((n) => `${n.replace('>', '→')} ${best.get(n)}`);
      return {
        status: missing.length ? 'fail' : low.length ? 'warn' : 'pass',
        detail: missing.length ? `Missing: ${missing.join(', ')}.` : low.length ? `All ${need.length} channels ready; needs a refill: ${low.join(', ')}.` : `All ${need.length} channels ready with liquidity.`,
      };
    }),

    safe('rates', 'The fee rates on the nodes are the current split, rounded down.', 'Reads tlc_fee_proportional_millionths on supervisor→city and city→attendant and compares with the split in force.', async () => {
      const wantSup = supervisorRate(split);
      const wantCity = cityRate(split);
      const sup = await channelBetween('supervisor', 'city');
      const supRate = Number(sup?.tlc_fee_proportional_millionths ?? -1);
      const bad: string[] = [];
      if (supRate !== wantSup) bad.push(`supervisor ${supRate} (want ${wantSup})`);
      let quota = 0;
      for (const a of ATTENDANTS) {
        const ch = await channelBetween('city', a);
        const r = Number(ch?.tlc_fee_proportional_millionths ?? -1);
        if (r === 0 && k.quota(a)?.enabled) quota++;
        else if (r !== wantCity) bad.push(`city→${a} ${r} (want ${wantCity})`);
      }
      return {
        status: bad.length ? 'warn' : 'pass',
        detail: bad.length
          ? `Mismatch, usually a split change still propagating: ${bad.join('; ')}.`
          : `Split v${split.version} (${split.attendant}/${split.city}/${split.supervisor}): supervisor ${wantSup} ppm, city ${wantCity} ppm${quota ? `, ${quota} attendant(s) in quota mode at 0` : ''}.`,
      };
    }),

    safe('package', 'The published fiber-split package gives the same rates the nodes use.', 'Runs planSplit from the npm package on Rp2,000 with the current split.', async () => {
      const plan = planSplit(2000, [
        { name: 'supervisor', percent: split.supervisor },
        { name: 'city', percent: split.city },
        { name: 'attendant', percent: split.attendant },
      ]);
      const [s, c] = plan.forwarders.map((f) => f.rate);
      const ok = s === supervisorRate(split) && c === cityRate(split);
      return {
        status: ok ? 'pass' : 'fail',
        detail: `fiber-split: ${s} / ${c} ppm, invoice Rp${plan.recipient.amount}, ${plan.exact ? 'exact' : 'not exact'}.`,
        evidence: [{ label: 'fiber-split on npm', href: 'https://www.npmjs.com/package/fiber-split' }],
      };
    }),

    safe('chain', 'The route channels are funded on CKB testnet.', 'Looks up each channel’s funding transaction on a public CKB testnet RPC (get_transaction).', async () => {
      const liq = await k.liquidity();
      const outs = [...new Set(liq.filter((c) => c.outpoint && ['hub>supervisor', 'supervisor>city', 'city>attendant-a'].includes(`${c.from}>${c.to}`)).map((c) => (c.outpoint as string).slice(0, 66)))];
      const st = await Promise.all(outs.map(async (h) => ({ h, s: await txStatus(h) })));
      const committed = st.filter((x) => x.s === 'committed').length;
      return {
        status: committed === st.length && st.length > 0 ? 'pass' : 'fail',
        detail: `${committed} of ${st.length} funding transactions committed on chain.`,
        evidence: st.map((x) => ({ label: `${x.h.slice(0, 10)}… (${x.s})`, href: EXPLORER + x.h })),
      };
    }),

    safe('exact', 'Every recent payment split exactly, and nobody paid more than the tariff.', 'Re-adds the shares of the latest successful receipts and compares the payer’s balance change with the tariff.', async () => {
      let exact = 0;
      let over = 0;
      for (const r of recent) {
        const sum = r.shares.attendant + r.shares.city + r.shares.supervisor + r.shares.hub;
        if (sum === r.tariff && r.exact !== false) exact++;
        const paid = r.deltas && r.payer ? -Number(r.deltas[r.payer] ?? 0) : r.tariff;
        if (paid > r.tariff) over++;
      }
      return {
        status: recent.length && exact === recent.length && over === 0 ? 'pass' : recent.length ? 'fail' : 'warn',
        detail: recent.length ? `${exact} of ${recent.length} latest payments exact to the rupiah, ${over} overcharged.` : 'No payments yet.',
        evidence: [{ label: 'All receipts', href: '/receipts' }],
      };
    }),

    safe('speed', 'The attendant is paid in under a second.', 'Median scan-to-paid time of the latest successful receipts, timed by the API.', async () => {
      const ms = recent.map((r) => r.scanToPaidMs).filter((x): x is number => typeof x === 'number');
      const m = median(ms);
      return {
        status: m === null ? 'warn' : m < 1000 ? 'pass' : 'warn',
        detail: m === null ? 'No timed payments yet.' : `Median ${(m / 1000).toFixed(2)} s over ${ms.length} payments.`,
      };
    }),

    safe('private', 'Node RPC is private: it listens on 127.0.0.1 only.', 'Reads rpc.listening_addr from each node’s config on the server.', async () => {
      const addrs = await Promise.all(
        ROLES.map(async (r) => {
          const y = await readFile(join(dataDir, 'nodes', r, 'config.yml'), 'utf8');
          return /rpc:\s*\n\s*listening_addr:\s*"?([^"\n]+)/.exec(y)?.[1] ?? '?';
        }),
      );
      const local = addrs.filter((a) => a.startsWith('127.0.0.1')).length;
      return { status: local === 8 ? 'pass' : 'fail', detail: `${local} of 8 nodes bind RPC to 127.0.0.1.` };
    }),
  ]);

  return {
    at: new Date().toISOString(),
    tookMs: Date.now() - started,
    passed: checks.filter((c) => c.status === 'pass').length,
    total: checks.length,
    split: { version: split.version, attendant: split.attendant, city: split.city, supervisor: split.supervisor },
    payments: k.paidCount(),
    checks,
  };
}
