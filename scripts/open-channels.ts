/**
 * Phase 2: connect the nodes and open the KARCIS channels.
 *   hub -> supervisor -> city -> attendant-a/b/c (public tIDR channels)
 *   motorist-1/2 -> hub (one-way prepaid tIDR channels, private)
 * Fees: hub 0, supervisor 111,111, city 1,250,000 (50/40/10); every reverse direction 0.
 * Attendants do not auto-accept: this script accepts only the city's channel.
 * Idempotent: channels that already exist are left alone.
 */
import { CHANNELS, PREPAID, DEFAULT_SPLIT, channelBetween, connect, pubkeyOf } from './network.js';
import { nodes, sleep, tidrScriptJson } from './lib.js';
import type { NodeRole } from './roles.js';

async function waitReady(from: NodeRole, to: NodeRole, timeoutMs = 600_000) {
  const end = Date.now() + timeoutMs;
  let last = '';
  while (Date.now() < end) {
    const ready = await channelBetween(from, to);
    if (ready) return ready;
    const pending = await channelBetween(from, to, { pending: true });
    const state = pending ? `${pending.state.state_name}${pending.failure_detail ? ` (${pending.failure_detail})` : ''}` : 'none';
    if (state !== last) console.log(`  ${from} -> ${to}: ${state}`);
    last = state;
    if (pending?.failure_detail) throw new Error(`${from} -> ${to} failed: ${pending.failure_detail}`);
    await sleep(3000);
  }
  throw new Error(`${from} -> ${to} not ready in time`);
}

export async function openOne(from: NodeRole, to: NodeRole, amount: bigint, fee: number, opts: { oneWay?: boolean } = {}) {
  if (await channelBetween(from, to)) {
    console.log(`${from} -> ${to}: already open`);
    return;
  }
  const pendingAlready = await channelBetween(from, to, { pending: true });
  if (!pendingAlready) {
    await connect(from, to);
    const udt = await tidrScriptJson();
    const { temporary_channel_id } = await nodes[from].openChannel({
      pubkey: await pubkeyOf(to),
      funding_amount: amount,
      public: !opts.oneWay,
      ...(opts.oneWay ? { one_way: true } : {}),
      funding_udt_type_script: udt,
      tlc_fee_proportional_millionths: fee,
    });
    console.log(`${from} -> ${to}: open requested ${temporary_channel_id}`);
    if (to.startsWith('attendant-')) {
      // Attendant nodes have auto-accept off; accept only the city's channel.
      if (from !== 'city') throw new Error('attendants accept only the city');
      await sleep(1500);
      const r = await nodes[to].acceptChannel({ temporary_channel_id, funding_amount: 0, tlc_fee_proportional_millionths: 0 });
      console.log(`  ${to} accepted ${r.channel_id}`);
    }
  }
  await waitReady(from, to);
  console.log(`${from} -> ${to}: ready`);
}

async function main() {
  const opens = [
    ...CHANNELS.map((c) => () => openOne(c.from, c.to, c.amount, c.fee(DEFAULT_SPLIT))),
    ...PREPAID.map((p) => () => openOne(p.from, p.to, p.amount, 0, { oneWay: true })),
  ];
  // One at a time: a node's funding cells (and its tIDR cell) can back only one
  // funding transaction until that transaction commits.
  const results: PromiseSettledResult<void>[] = [];
  for (const f of opens) {
    try {
      await f();
      results.push({ status: 'fulfilled', value: undefined });
    } catch (e) {
      results.push({ status: 'rejected', reason: e });
    }
  }
  results.forEach((r) => r.status === 'rejected' && console.error('FAILED', r.reason));

  // Reverse directions: 0 fee, so cash-out and redemption are free.
  for (const c of CHANNELS) {
    const back = await channelBetween(c.to, c.from);
    if (back) await nodes[c.to].updateChannel({ channel_id: back.channel_id, tlc_fee_proportional_millionths: 0 });
  }
  console.log('reverse-direction fees set to 0');
  if (results.some((r) => r.status === 'rejected')) process.exit(1);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main()
    .then(() => process.exit(0))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
