/**
 * Failure states, on real testnet nodes. Run with: KARCIS_LIVE=1 pnpm vitest run apps/api/src/live.test.ts
 * Uses the running fnn nodes and a fresh in-memory database. Every case asserts that
 * the motorist was charged nothing (or exactly the tariff on success).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { openDb } from './db.js';
import { build } from './server.js';
import { Karcis } from './service.js';
import { localTotal } from '../../../scripts/pay.js';
import { channelBetween } from '../../../scripts/network.js';
import { nodes, sleep } from '../../../scripts/lib.js';

const live = process.env.KARCIS_LIVE === '1';
const d = live ? describe : describe.skip;

d('failure states on testnet', () => {
  let k: Karcis;
  let app: Awaited<ReturnType<typeof build>>['app'];
  const balance = async () => (await localTotal('motorist-2')).total;

  beforeAll(async () => {
    k = new Karcis(openDb(':memory:'));
    ({ app } = await build(k));
  });
  afterAll(async () => {
    await app.close();
  });

  const scan = async (pointId = 'SBY-TJN-01', vehicleClass = 'motorbike') => {
    const r = await app.inject({ method: 'POST', url: '/api/scan', payload: { pointId, vehicleClass } });
    expect(r.statusCode).toBe(200);
    return r.json() as { paymentHash: string; shares: { attendant: number } };
  };
  const pay = (paymentHash: string, extra: Record<string, unknown> = {}) =>
    app.inject({ method: 'POST', url: '/api/pay', payload: { paymentHash, persona: 'motorist-2', ...extra } });

  it('happy path: pays exactly the tariff and the receipt matches', async () => {
    const before = await balance();
    const s = await scan('SBY-BKL-02', 'car');
    const r = await pay(s.paymentHash);
    expect(r.json().ok).toBe(true);
    expect(r.json().receipt.exact).toBe(true);
    expect(before - (await balance())).toBe(5000n);
  }, 120_000);

  it('duplicate pay of the same ticket is refused, charged once', async () => {
    const s = await scan();
    expect((await pay(s.paymentHash)).json().ok).toBe(true);
    const before = await balance();
    const again = await pay(s.paymentHash);
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toBe('duplicate');
    expect(await balance()).toBe(before);
  }, 120_000);

  it('expired ticket is refused, nothing charged', async () => {
    const s = await scan();
    k.db.prepare('UPDATE scans SET expires_at = ? WHERE hash = ?').run(Date.now() - 1000, s.paymentHash);
    const before = await balance();
    const r = await pay(s.paymentHash);
    expect(r.statusCode).toBe(410);
    expect(r.json().error).toBe('invoice_expired');
    expect(await balance()).toBe(before);
  }, 60_000);

  it('unknown ticket is refused', async () => {
    const r = await pay('0x' + '1'.repeat(64));
    expect(r.statusCode).toBe(404);
  });

  it('a closed hop (channel disabled) fails cleanly with "needs refilling", nothing charged', async () => {
    const s = await scan('SBY-DRM-03');
    const ch = await channelBetween('city', 'attendant-c');
    await nodes.city.updateChannel({ channel_id: ch!.channel_id, enabled: false });
    try {
      await sleep(3000);
      const before = await balance();
      const r = await pay(s.paymentHash, { force: true });
      expect(r.json().ok).toBe(false);
      expect(r.json().humanError).toMatch(/Nothing was charged/);
      expect(await balance()).toBe(before);
    } finally {
      await nodes.city.updateChannel({ channel_id: ch!.channel_id, enabled: true });
      await sleep(3000);
    }
  }, 120_000);

  it('attendant node offline: payment fails cleanly, nothing charged', async () => {
    const s = await scan('SBY-DRM-03');
    execFileSync('scripts/nodes.sh', ['stop', 'attendant-c']);
    try {
      await sleep(2000);
      const before = await balance();
      const r = await pay(s.paymentHash, { force: true });
      expect(r.json().ok).toBe(false);
      expect(await balance()).toBe(before);
      // A new scan cannot even get an invoice: the wallet says the route is down.
      const again = await app.inject({ method: 'POST', url: '/api/scan', payload: { pointId: 'SBY-DRM-03', vehicleClass: 'motorbike' } });
      expect(again.statusCode).toBe(503);
    } finally {
      execFileSync('scripts/nodes.sh', ['start', 'attendant-c']);
      await sleep(8000);
    }
  }, 180_000);

  it('more than 10 fee updates per channel in the window are refused (gossip budget)', async () => {
    const ch = await channelBetween('city', 'attendant-a');
    for (let i = 0; i < 10; i++) k.db.prepare('INSERT INTO fee_updates (channel_id, rate, reason, at) VALUES (?, 0, ?, ?)').run(ch!.channel_id, 'test', Date.now());
    const r = await app.inject({ method: 'POST', url: '/api/city/split', payload: { city: 40, attendant: 50, supervisor: 10 } });
    expect(r.statusCode).toBe(429);
    expect(r.json().error).toBe('gossip_limit');
    k.db.prepare("DELETE FROM fee_updates WHERE reason = 'test'").run();
  });

  it('a split that cannot be paid exactly is refused', async () => {
    const r = await app.inject({ method: 'POST', url: '/api/city/split', payload: { city: 50, attendant: 45, supervisor: 10 } });
    expect(r.statusCode).toBe(400);
  });

  it('a payment left Pending (tab closed) is reconciled from get_payment', async () => {
    const s = await scan();
    const ok = (await pay(s.paymentHash)).json();
    expect(ok.ok).toBe(true);
    k.db.prepare("UPDATE payments SET status = 'Pending' WHERE hash = ?").run(s.paymentHash);
    const r = await app.inject({ method: 'GET', url: `/api/payments/${s.paymentHash}` });
    expect(r.json().status).toBe('Success');
  }, 120_000);
});
