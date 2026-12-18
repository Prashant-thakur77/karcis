/**
 * M6 quota mode, M7 concurrent load, M8 soak, M9 liquidity loop, M10 cost of the rails.
 * Usage: tsx measure/m6789.ts m6|m7|m8|m9|m10 [args]
 */
import { ccc } from '@ckb-ccc/core';
import { SPLITS, simulateQuotaDay } from '@karcis/fee-math';
import { pay } from '../scripts/pay.js';
import { client, nodes } from '../scripts/lib.js';
import { NODE_ROLES, type NodeRole } from '../scripts/roles.js';
import { channelBetween, conditions, forwardBalances, median, pct, rebalance, saveRaw, setCityRate, sleep } from './common.js';

const which = process.argv[2];

/** M6: simulated day at Bogor's deposits with Surabaya tariffs, plus a short live run on testnet. */
async function m6() {
  // A busy point: 600 vehicles, one car for every two motorbikes (assumption, stated).
  const day = Array.from({ length: 600 }, (_, i) => (i % 3 === 2 ? 5000 : 2000));
  const simulated = [120_000, 480_000].map((deposit) => {
    const r = simulateQuotaDay(day, SPLITS.plan2026, deposit);
    const firstMet = r.payments.findIndex((p) => p.quotaMet);
    return {
      deposit,
      vehicles: day.length,
      cityTotal: r.cityTotal,
      attendantTotal: r.attendantTotal,
      supervisorTotal: r.supervisorTotal,
      depositCoveredAtVehicle: firstMet === -1 ? null : firstMet + 1,
      paymentsAfterDeposit: r.paymentsAfterQuota,
      shareAfterDepositWithCityZero: r.paymentsAfterQuota ? (r.afterQuotaCityZero ? 1 : 0) : null,
      everyPaymentExact: r.exactTotals,
    };
  });
  // Live: attendant-c with a small deposit of Rp3,000, so the switch happens within a few cars.
  const att: NodeRole = 'attendant-c';
  const deposit = 3000;
  let collected = 0;
  let switchedAt: number | null = null;
  const live = [];
  for (let i = 0; i < 8; i++) {
    const r = await pay({ payer: 'motorist-2', attendant: att, tariff: 2000 });
    collected += r.scan.fees.city;
    live.push({ i, ok: r.ok, exact: r.exact, attendant: r.scan.attendantAmount, city: r.scan.fees.city, supervisor: r.scan.fees.supervisor, deltas: r.deltas });
    if (switchedAt === null && collected >= deposit) {
      await setCityRate(att, 0);
      switchedAt = i;
      await sleep(200);
    }
  }
  await setCityRate(att, 1_250_000);
  const after = live.filter((x) => x.i > (switchedAt ?? 99));
  saveRaw('m6', {
    conditions: await conditions(),
    simulated,
    live: {
      attendant: att,
      deposit,
      switchedAfterPayment: switchedAt,
      payments: live,
      afterDeposit: after.length,
      afterDepositCityZero: after.filter((x) => x.city === 0 && x.ok && x.exact).length,
    },
  });
  console.log(JSON.stringify(simulated), 'live switched after', switchedAt, 'after', after.length);
}

/** M7: 10 and 20 motorists paying the same attendant at once, 5 rounds each. */
async function m7() {
  const out = [];
  for (const k of [10, 20]) {
    for (let round = 0; round < 5; round++) {
      const f = await forwardBalances();
      if (Object.values(f).some((v) => v < 200_000)) await rebalance();
      const t0 = Date.now();
      const results = await Promise.all(
        Array.from({ length: k }, (_, j) =>
          pay({ payer: j % 2 ? 'motorist-2' : 'motorist-1', attendant: 'attendant-b', tariff: 2000, skipDeltas: true }).catch((e) => ({ ok: false, error: (e as Error).message, scanToPaidMs: undefined })),
        ),
      );
      const lat = results.filter((r) => r.ok && r.scanToPaidMs !== undefined).map((r) => r.scanToPaidMs!);
      out.push({ concurrent: k, round, ok: lat.length, failed: k - lat.length, wallMs: Date.now() - t0, latencies: lat, errors: results.filter((r) => !r.ok).map((r) => r.error) });
      console.log('m7', k, round, `${lat.length}/${k}`, 'median', median(lat), 'p95', pct(lat, 95));
      await sleep(1500);
    }
  }
  saveRaw('m7', { conditions: await conditions(), rounds: out });
}

/** M8: one payment every 10 s for the given minutes, mixed tariffs; rebalances when low. */
async function m8() {
  const label = process.argv[3] ?? 'run1';
  const minutes = Number(process.argv[4] ?? 60);
  const end = Date.now() + minutes * 60_000;
  const rows = [];
  let i = 0;
  while (Date.now() < end) {
    const tick = Date.now();
    if (i % 30 === 0) {
      const f = await forwardBalances().catch(() => ({}) as Record<string, number>);
      if (Object.values(f).some((v) => v < 200_000)) await rebalance().catch(() => undefined);
    }
    const tariff = i % 3 === 2 ? 5000 : 2000;
    const att = (['attendant-a', 'attendant-b', 'attendant-c'] as NodeRole[])[i % 3]!;
    try {
      const r = await pay({ payer: i % 2 ? 'motorist-2' : 'motorist-1', attendant: att, tariff, skipDeltas: i % 5 !== 0 });
      rows.push({ i, at: tick, ok: r.ok, ms: r.scanToPaidMs ?? null, exact: r.exact ?? null, error: r.error ?? null });
    } catch (e) {
      rows.push({ i, at: tick, ok: false, ms: null, exact: null, error: (e as Error).message });
    }
    if (i % 30 === 0) {
      saveRaw(`m8-${label}`, { label, minutes, conditions: await conditions(), rows });
      console.log('m8', label, i, rows.filter((r) => r.ok).length);
    }
    i++;
    await sleep(Math.max(0, 10_000 - (Date.now() - tick)));
  }
  saveRaw(`m8-${label}`, { label, minutes, conditions: await conditions(), rows, done: true });
}

/** M9: balances before a simulated day of fares, after it, and after cash-out and redemption. */
async function m9() {
  const before = await forwardBalances();
  const fares = [];
  for (let i = 0; i < 30; i++) {
    const r = await pay({ payer: i % 2 ? 'motorist-2' : 'motorist-1', attendant: (['attendant-a', 'attendant-b', 'attendant-c'] as NodeRole[])[i % 3]!, tariff: i % 3 === 2 ? 5000 : 2000, skipDeltas: true });
    fares.push({ ok: r.ok, tariff: r.scan.tariff });
  }
  const afterDay = await forwardBalances();
  const loop = await rebalance();
  const afterLoop = await forwardBalances();
  saveRaw('m9', { conditions: await conditions(), before, afterDay, loop, afterLoop, fares: { n: fares.length, ok: fares.filter((f) => f.ok).length, takings: fares.reduce((s, f) => s + f.tariff, 0) } });
  console.log(JSON.stringify({ before, afterDay, afterLoop }));
}

/** M10: on-chain cost of every channel funding transaction: fees paid and CKB locked. */
async function m10() {
  const seen = new Set<string>();
  const rows = [];
  for (const role of NODE_ROLES) {
    const { channels } = await nodes[role].listChannels({ include_closed: true });
    for (const c of channels) {
      if (!c.channel_outpoint || seen.has(c.channel_outpoint)) continue;
      seen.add(c.channel_outpoint);
      const txHash = c.channel_outpoint.slice(0, 66);
      const index = Number(BigInt('0x' + c.channel_outpoint.slice(66).match(/../g)!.reverse().join('')));
      const tx = await client.getTransaction(txHash);
      if (!tx) continue;
      const out = tx.transaction.outputs[index]!;
      let inputs = 0n;
      for (const inp of tx.transaction.inputs) {
        const prev = await client.getTransaction(inp.previousOutput.txHash);
        inputs += prev!.transaction.outputs[Number(inp.previousOutput.index)]!.capacity;
      }
      const outputs = tx.transaction.outputs.reduce((s, o) => s + o.capacity, 0n);
      rows.push({ role, peer: c.pubkey.slice(0, 10), state: c.state.state_name, oneWay: c.is_one_way, txHash, lockedCkb: Number(out.capacity) / 1e8, feeCkb: Number(inputs - outputs) / 1e8 });
    }
  }
  const price = Number(process.env.CKB_USD ?? 0.00131);
  const open = rows.filter((r) => r.state !== 'Closed');
  saveRaw('m10', {
    conditions: await conditions(),
    ckbUsd: price,
    ckbUsdSource: 'CKB price on 17 Dec 2026 used in the plan; re-check on submission day',
    channels: rows,
    openChannels: open.length,
    lockedCkbOpen: open.reduce((s, r) => s + r.lockedCkb, 0),
    lockedCkbPerChannelMedian: median(open.map((r) => r.lockedCkb)),
    fundingFeesCkbTotal: rows.reduce((s, r) => s + r.feeCkb, 0),
  });
  console.log(open.length, 'open channels');
}

const run: Record<string, () => Promise<void>> = { m6, m7, m8, m9, m10 };
if (!which || !run[which]) {
  console.error('usage: m6|m7|m8|m9|m10');
  process.exit(1);
}
run[which]!()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
void ccc;
