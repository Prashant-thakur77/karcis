/**
 * One KARCIS parking payment, end to end, on real testnet channels.
 *
 * scan():  read the LIVE fee rates on the route from our own nodes, work out the
 *          attendant amount that makes the motorist pay exactly the tariff, and
 *          have the attendant's node issue an invoice for it.
 * payInvoice(): the payer pays with send_payment (never send_payment_with_router),
 *          max_fee_amount = tariff - attendant amount, max_fee_rate high enough.
 *          Done only when get_payment says Success AND the invoice says Paid.
 *          Per-hop deltas come from list_channels on every node, before and after.
 */
import { attendantAmountFor, computeSplit, minMaxFeeRate, type Hop, type Split } from '@karcis/fee-math';
import type { Channel } from '@karcis/fiber-rpc';
import { nodes, sleep, tidrScriptJson } from './lib.js';
import { channelBetween, pubkeyOf } from './network.js';
import type { NodeRole } from './roles.js';

export const PARTIES: NodeRole[] = ['hub', 'supervisor', 'city'];

/** Sum of a node's local tIDR balance across its ready channels. */
export async function localTotal(role: NodeRole): Promise<{ total: bigint; channels: Channel[] }> {
  const { channels } = await nodes[role].listChannels();
  const ready = channels.filter((c) => c.state.state_name === 'ChannelReady');
  return { total: ready.reduce((s, c) => s + c.local_balance, 0n), channels: ready };
}

export async function snapshot(roles: NodeRole[]) {
  const out: Partial<Record<NodeRole, bigint>> = {};
  await Promise.all(roles.map(async (r) => (out[r] = (await localTotal(r)).total)));
  return out as Record<NodeRole, bigint>;
}

/** Live rates on hub -> supervisor -> city -> attendant, read from our own nodes. */
export async function liveHops(attendant: NodeRole): Promise<Hop[]> {
  const [h, s, c] = await Promise.all([
    channelBetween('hub', 'supervisor'),
    channelBetween('supervisor', 'city'),
    channelBetween('city', attendant),
  ]);
  if (!h || !s || !c) throw new Error(`route to ${attendant} is not open`);
  return [
    { party: 'hub', rate: Number(h.tlc_fee_proportional_millionths) },
    { party: 'supervisor', rate: Number(s.tlc_fee_proportional_millionths) },
    { party: 'city', rate: Number(c.tlc_fee_proportional_millionths) },
  ];
}

/** The payer's own (possibly stale) view of the city -> attendant fee. */
export async function payerViewOfCityFee(payer: NodeRole, attendant: NodeRole): Promise<{ rate: number; timestamp: number } | undefined> {
  const [city, att] = await Promise.all([pubkeyOf('city'), pubkeyOf(attendant)]);
  const chans = await nodes[payer].graphChannels();
  const ch = chans.find((c) => (c.node1 === city && c.node2 === att) || (c.node1 === att && c.node2 === city));
  if (!ch) return undefined;
  const info = ch.node1 === city ? ch.update_info_of_node1 : ch.update_info_of_node2;
  return info ? { rate: Number(info.fee_rate), timestamp: Number(info.timestamp) } : undefined;
}

export interface Scan {
  attendant: NodeRole;
  tariff: number;
  hops: Hop[];
  attendantAmount: number;
  fees: { hub: number; supervisor: number; city: number };
  maxFeeAmount: number;
  maxFeeRate: number;
  invoice: string;
  paymentHash: string;
  expiresAt: number;
}

export async function scan(attendant: NodeRole, tariff: number, description: string, expirySec = 600): Promise<Scan> {
  const hops = await liveHops(attendant);
  const amount = attendantAmountFor(tariff, hops);
  if (amount === undefined) throw new Error(`no exact attendant amount for Rp${tariff} at the live rates`);
  const udt = await tidrScriptJson();
  const inv = await nodes[attendant].newInvoice({ amount, currency: 'Fibt', udt_type_script: udt, description, expiry: expirySec });
  const fees = { hub: 0, supervisor: 0, city: 0 };
  let a = amount;
  for (let i = hops.length - 1; i >= 0; i--) {
    const f = Math.ceil((a * hops[i]!.rate) / 1_000_000);
    fees[hops[i]!.party] += f;
    a += f;
  }
  const maxFeeAmount = tariff - amount;
  return {
    attendant,
    tariff,
    hops,
    attendantAmount: amount,
    fees,
    maxFeeAmount,
    // Twice the minimum, so the fee cap (max_fee_amount) is always the binding limit.
    maxFeeRate: Math.max(minMaxFeeRate(amount, maxFeeAmount), 1) * 2,
    invoice: inv.invoice_address,
    paymentHash: inv.invoice.data.payment_hash,
    expiresAt: Date.now() + expirySec * 1000,
  };
}

export interface PayOutcome {
  ok: boolean;
  paymentHash: string;
  status: string;
  error?: string;
  /** ms from the Pay call to the attendant's invoice reading Paid. */
  scanToPaidMs?: number;
  /** ms from the Pay call to get_payment Success, by the payer's clock. */
  payToSuccessMs?: number;
  startedAt: number;
  paidAt?: number;
  fee?: string;
  deltas?: Record<string, number>;
  exact?: boolean;
  route?: { pubkey: string; amount: string; channel_outpoint: string }[];
}

export async function payInvoice(
  payer: NodeRole,
  s: Scan,
  opts: { maxFeeAmount?: number; skipDeltas?: boolean; onSent?: () => void } = {},
): Promise<PayOutcome> {
  const udt = await tidrScriptJson();
  const roles: NodeRole[] = [payer, ...PARTIES, s.attendant];
  // A node that does not answer (say the attendant's phone is off) must not crash the payment: it then
  // fails at the route, and nothing is charged. Deltas are skipped when the snapshot cannot be taken.
  const before = opts.skipDeltas ? undefined : await snapshot(roles).catch(() => undefined);
  const startedAt = Date.now();
  const base = { ok: false, paymentHash: s.paymentHash, startedAt };
  try {
    await nodes[payer].sendPayment({
      invoice: s.invoice,
      udt_type_script: udt,
      max_fee_amount: opts.maxFeeAmount ?? s.maxFeeAmount,
      max_fee_rate: s.maxFeeRate,
      timeout: 60,
    });
  } catch (e) {
    return { ...base, status: 'Refused', error: (e as Error).message };
  }
  opts.onSent?.();
  // Wait for the payment to settle; stop waiting for the invoice as soon as the payment fails.
  let failed = false;
  const paymentP = nodes[payer].waitPayment(s.paymentHash, { timeoutMs: 90_000, intervalMs: 100 }).then((p) => {
    if (p.status === 'Failed') failed = true;
    return p;
  });
  const invoiceP = (async () => {
    const end = Date.now() + 90_000;
    for (;;) {
      // The attendant's node may be unreachable; keep polling until the payment settles either way.
      const r = await nodes[s.attendant].getInvoice(s.paymentHash).catch(() => ({ status: 'Unreachable' as const }));
      if (r.status === 'Paid' || failed || Date.now() > end) return { ...r, at: Date.now() };
      await sleep(100);
    }
  })();
  const [paid, payment] = await Promise.all([invoiceP, paymentP]);
  const out: PayOutcome = {
    ...base,
    status: payment.status,
    fee: payment.fee.toString(),
    payToSuccessMs: Number(payment.last_updated_at) - startedAt,
    route: payment.routers?.[0]?.nodes.map((n) => ({ pubkey: n.pubkey, amount: n.amount.toString(), channel_outpoint: n.channel_outpoint })),
  };
  if (paid.status === 'Paid') {
    out.paidAt = paid.at;
    out.scanToPaidMs = paid.at - startedAt;
  }
  if (payment.status !== 'Success' || paid.status !== 'Paid') {
    return { ...out, ok: false, error: payment.failed_error ?? `invoice ${paid.status}` };
  }
  out.ok = true;
  if (before) {
    const want: Record<string, number> = {
      [payer]: -s.tariff,
      hub: s.fees.hub,
      supervisor: s.fees.supervisor,
      city: s.fees.city,
      [s.attendant]: s.attendantAmount,
    };
    let deltas: Record<string, number> = {};
    for (let i = 0; i < 50; i++) {
      const after = await snapshot(roles);
      deltas = Object.fromEntries(roles.map((r) => [r, Number(after[r] - before[r])]));
      if (roles.every((r) => deltas[r] === want[r])) break;
      await sleep(200);
    }
    out.deltas = deltas;
    out.exact = roles.every((r) => deltas[r] === want[r]);
  }
  return out;
}

/** Convenience for scripts: scan and pay in one call. */
export async function pay(input: { payer: NodeRole; attendant: NodeRole; tariff: number; split?: Split; skipDeltas?: boolean; maxFeeAmount?: number }) {
  const s = await scan(input.attendant, input.tariff, `KARCIS ${input.attendant} Rp${input.tariff} ${new Date().toISOString()}`);
  const r = await payInvoice(input.payer, s, { skipDeltas: input.skipDeltas, maxFeeAmount: input.maxFeeAmount });
  const expected = input.split ? computeSplit(input.tariff, input.split) : undefined;
  return { scan: s, ...r, expected };
}
