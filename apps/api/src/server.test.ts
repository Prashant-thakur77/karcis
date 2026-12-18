/**
 * HTTP contract tests: every input check, error shape and limit, with no Fiber node running.
 * Bad input must be refused with 400 before any node is called, and nothing internal may leak.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { build } from './server.js';
import { Karcis } from './service.js';
import { openDb } from './db.js';

process.env.LOG_LEVEL = 'silent';
process.env.KARCIS_WEB_DIST = '/nonexistent';

let app: Awaited<ReturnType<typeof build>>['app'];
beforeAll(async () => {
  ({ app } = await build(new Karcis(openDb(':memory:'))));
}, 30_000);
afterAll(async () => {
  await app.close();
});

const post = (url: string, payload: unknown) => app.inject({ method: 'POST', url, payload: payload as object });
const HASH = '0x' + 'ab'.repeat(32);

describe('reads', () => {
  it('health answers with nosniff set', async () => {
    const r = await app.inject('/api/health');
    expect(r.statusCode).toBe(200);
    expect(r.json().ok).toBe(true);
    expect(r.headers['x-content-type-options']).toBe('nosniff');
  });
  it('split preview gives exact motorbike and car shares', async () => {
    const r = await app.inject('/api/split/preview?city=50&attendant=40&supervisor=10');
    expect(r.statusCode).toBe(200);
    const b = r.json();
    expect(b.motorbike.attendant).toBe(800);
    expect(b.car.attendant).toBe(2000);
    expect(b.motorbike.maxFeeAmount).toBe(1200);
  });
  it('public split planner returns exact Fiber settings with CORS open', async () => {
    const r = await app.inject('/api/v1/split?price=2000&parties=supervisor:10,city:50,attendant:40');
    expect(r.statusCode).toBe(200);
    expect(r.headers['access-control-allow-origin']).toBe('*');
    const b = r.json();
    expect(b.exact).toBe(true);
    expect(b.recipient.amount).toBe(800);
    expect(b.forwarders.map((f: { rate: number }) => f.rate)).toEqual([111_111, 1_250_000]);
    expect(b.rpc.sendPayment.max_fee_amount).toBe('0x4b0');
  });

  it('public split planner suggests exact prices and refuses bad splits', async () => {
    const near = (await app.inject('/api/v1/split?price=2005&parties=supervisor:10,city:50,attendant:40')).json();
    expect(near.exact).toBe(false);
    expect(near.nearestExactPrices).toHaveLength(4);
    const bad = await app.inject('/api/v1/split?price=2000&parties=a:60,b:60');
    expect(bad.statusCode).toBe(400);
    expect(bad.json().message).toMatch(/add up to 100/);
    expect((await app.inject('/api/v1/split?price=-1&parties=a:50,b:50')).statusCode).toBe(400);
  });

  it('OpenAPI describes the public routes, open to any origin', async () => {
    const r = await app.inject('/api/v1/openapi.json');
    expect(r.statusCode).toBe(200);
    expect(r.headers['access-control-allow-origin']).toBe('*');
    const doc = r.json();
    expect(doc.openapi).toBe('3.1.0');
    for (const path of ['/api/v1/split', '/api/v1/selfcheck', '/api/receipts/{hash}', '/api/pay']) expect(doc.paths[path]).toBeDefined();
  });

  it('self-check always answers, and reports failures instead of hiding them when nodes are down', async () => {
    const r = await app.inject('/api/v1/selfcheck?fresh=1');
    expect(r.statusCode).toBe(200);
    expect(r.headers['access-control-allow-origin']).toBe('*');
    const rep = r.json();
    expect(rep.total).toBe(rep.checks.length);
    expect(rep.checks.map((c: { id: string }) => c.id)).toEqual(['nodes', 'route', 'rates', 'package', 'chain', 'exact', 'speed', 'private']);
    for (const c of rep.checks) {
      expect(['pass', 'warn', 'fail']).toContain(c.status);
      expect(c.claim.length).toBeGreaterThan(10);
      expect(c.how.length).toBeGreaterThan(10);
    }
    expect(rep.passed).toBe(rep.checks.filter((c: { status: string }) => c.status === 'pass').length);
  });

  it('split preview refuses non-numbers', async () => {
    const r = await app.inject('/api/split/preview?city=x&attendant=40&supervisor=10');
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toBe('bad_request');
  });
  it('an empty database has no receipts', async () => {
    const r = await app.inject('/api/receipts/' + HASH);
    expect(r.statusCode).toBe(404);
    expect(r.json().error).toBe('not_found');
  });
  it('receipts limit is bounded', async () => {
    expect((await app.inject('/api/receipts?limit=0')).statusCode).toBe(400);
    expect((await app.inject('/api/receipts?limit=501')).statusCode).toBe(400);
  });
  it('an unknown API path is a JSON 404, not the web page', async () => {
    const r = await app.inject('/api/nope');
    expect(r.statusCode).toBe(404);
    expect(r.json()).toEqual({ error: 'not_found' });
  });
  it('unknown attendant and motorist ids are refused', async () => {
    expect((await app.inject('/api/attendant/attendant-z')).statusCode).toBe(400);
    expect((await app.inject('/api/motorist/motorist-9')).statusCode).toBe(400);
  });
});

describe('writes refuse bad input before touching a node', () => {
  it('scan needs a known vehicle class', async () => {
    const r = await post('/api/scan', { pointId: 'SBY-TJN-01', vehicleClass: 'truck' });
    expect(r.statusCode).toBe(400);
    expect(r.json().message).toContain('vehicleClass');
  });
  it('pay needs a 32-byte hex hash and a known wallet', async () => {
    expect((await post('/api/pay', { paymentHash: '0x1234', persona: 'motorist-1' })).statusCode).toBe(400);
    expect((await post('/api/pay', { paymentHash: HASH.toUpperCase(), persona: 'motorist-1' })).statusCode).toBe(400);
    expect((await post('/api/pay', { paymentHash: HASH, persona: 'someone-else' })).statusCode).toBe(400);
  });
  it('cash-out amounts must be positive whole rupiah under the cap', async () => {
    for (const amount of [0, -5, 1.5, 1_000_001, '100']) {
      expect((await post('/api/attendant/attendant-a/cashout', { amount })).statusCode).toBe(400);
    }
  });
  it('a split that does not add up to 100 is refused with split_bad', async () => {
    const r = await post('/api/city/split', { city: 50, attendant: 40, supervisor: 20 });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toBe('split_bad');
  });
  it('split percentages and delay are bounded', async () => {
    expect((await post('/api/city/split', { city: 100, attendant: 0, supervisor: 0 })).statusCode).toBe(400);
    expect((await post('/api/city/split', { city: 50, attendant: 40, supervisor: 10, effectiveInSec: 3601 })).statusCode).toBe(400);
  });
  it('redeem only from the city or supervisor', async () => {
    expect((await post('/api/city/redeem', { from: 'hub', amount: 100 })).statusCode).toBe(400);
  });
  it('fleet ride stops must be known points, 1 to 6 of them, within a bounded budget', async () => {
    expect((await post('/api/agents/fleet/ride', { stops: ['SBY-XXX-99'] })).statusCode).toBe(400);
    expect((await post('/api/agents/fleet/ride', { stops: [] })).statusCode).toBe(400);
    expect((await post('/api/agents/fleet/ride', { shiftBudget: 50_001 })).statusCode).toBe(400);
  });
  it('keeper auto needs a boolean', async () => {
    expect((await post('/api/agents/keeper/auto', { enabled: 'yes' })).statusCode).toBe(400);
  });
});

describe('agents', () => {
  it('status lists both agents and their rules', async () => {
    const r = await app.inject('/api/agents');
    expect(r.statusCode).toBe(200);
    const b = r.json();
    expect(JSON.stringify(b)).toContain('shiftBudget');
    expect(JSON.stringify(b)).toContain('minCashout');
  });
});

describe('limits', () => {
  it('fleet rides are limited to 3 a minute, bad requests included', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 5; i++) codes.push((await post('/api/agents/fleet/ride', { stops: ['nope'] })).statusCode);
    // three rides were already refused for bad input above; those still count against the limit
    expect(codes.every((c) => c === 400 || c === 429)).toBe(true);
    expect(codes.at(-1)).toBe(429);
  });
  it('a 429 says to wait, in JSON', async () => {
    const r = await post('/api/agents/fleet/ride', { stops: ['nope'] });
    expect(r.statusCode).toBe(429);
    expect(r.json().error).toBe('rate_limited');
  });
});

describe('income statement', () => {
  it('an attendant with no payments gets an empty statement with the digest of nothing', async () => {
    const r = await app.inject('/api/attendant/attendant-a/statement?days=7');
    expect(r.statusCode).toBe(200);
    const b = r.json();
    expect(b.name).toBe('Pak Darto');
    expect(b.total).toEqual({ payments: 0, earned: 0, activeDays: 0 });
    expect(b.digest).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });
  it('the CSV downloads with its header lines', async () => {
    const r = await app.inject('/api/attendant/attendant-b/statement.csv');
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-disposition']).toContain('karcis-statement-attendant-b.csv');
    expect(r.body.split('\n')[2]).toBe('time_utc,payment_hash,vehicle,attendant_share');
  });
  it('the window is 1 to 366 days', async () => {
    expect((await app.inject('/api/attendant/attendant-a/statement?days=0')).statusCode).toBe(400);
    expect((await app.inject('/api/attendant/attendant-a/statement?days=367')).statusCode).toBe(400);
  });
});

describe('city audit', () => {
  it('the ledger has WIB and UTC times and takes a WIB date range', async () => {
    const r = await app.inject('/api/city/audit.csv?from=2026-12-01&to=2026-12-18');
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-disposition']).toContain('karcis-audit-2026-12-01-to-2026-12-18.csv');
    expect(r.body.split('\n')[0]).toBe('time_wib,time_utc,record,ref,point,attendant,vehicle,amount,attendant_share,city_share,supervisor_share,split,status,quota_met,scan_to_paid_ms,exact,note');
  });
  it('a regulation change appears in the ledger', async () => {
    const body = (await app.inject('/api/city/audit.csv')).body;
    expect(body).toMatch(/,split_change,v\d+,/);
  });
  it('the daily summary has one header line and refuses a malformed date', async () => {
    const r = await app.inject('/api/city/daily.csv');
    expect(r.statusCode).toBe(200);
    expect(r.body.split('\n')[0]).toBe('day_wib,point,payments,motorbikes,cars,takings,attendant_share,city_share,supervisor_share,failed_attempts');
    expect((await app.inject('/api/city/daily.csv?from=18-12-2026')).statusCode).toBe(400);
  });
});

describe('disputes', () => {
  it('a report on an unknown payment is a 404, a made-up reason a 400', async () => {
    expect((await post('/api/disputes', { paymentHash: '0x' + '0'.repeat(64), reason: 'other' })).statusCode).toBe(404);
    expect((await post('/api/disputes', { paymentHash: '0x' + '0'.repeat(64), reason: 'because' })).statusCode).toBe(400);
  });
  it('the queue lists disputes and resolving an unknown one is a 404', async () => {
    const r = await app.inject('/api/disputes');
    expect(r.statusCode).toBe(200);
    expect(Array.isArray(r.json().disputes)).toBe(true);
    expect((await post('/api/disputes/999999/resolve', { action: 'reject' })).statusCode).toBe(404);
  });
});

describe('shared demo', () => {
  it('a valid split change is scheduled with a reset time 15 minutes after it takes effect', async () => {
    const r = await post('/api/city/split', { city: 40, attendant: 50, supervisor: 10, effectiveInSec: 0 });
    // with no Fiber node running the change is only recorded; the city node applies it in the tick loop
    expect(r.statusCode).toBe(200);
    const b = r.json();
    expect(b.resetsAt - b.effectiveAt).toBe(15 * 60_000);
  });
});
