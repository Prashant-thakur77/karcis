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
    expect(r.body.split('\n')[0]).toBe('day_wib,point,payments,motorbikes,cars,takings,attendant_share,city_share,supervisor_share,failed_attempts,refunded');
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

describe('refunds and the attendant\'s answer', () => {
  // A second service on its own database, seeded with two paid motorbike payments, one of them refunded.
  const db = openDb(':memory:');
  const k = new Karcis(db);
  const now = Date.now();
  const seed = (hash: string, at: number) => {
    db.prepare(
      "INSERT INTO scans (hash, point_id, attendant, vehicle_class, tariff, attendant_amount, fees_json, hops_json, split_version, invoice, max_fee_amount, max_fee_rate, quota_met, created_at, expires_at) VALUES (?, 'SBY-TJN-01', 'attendant-a', 'motorbike', 2000, 800, '{\"hub\":0,\"supervisor\":200,\"city\":1000}', '{}', 1, 'inv', 1200, 0, 0, ?, ?)",
    ).run(hash, at, at + 600_000);
    db.prepare("INSERT INTO payments (hash, payer, status, started_at, paid_at, updated_at) VALUES (?, 'motorist-1', 'Success', ?, ?, ?)").run(hash, at, at, at);
  };
  const kept = '0x' + '11'.repeat(32);
  const gone = '0x' + '22'.repeat(32);
  seed(kept, now - 60_000);
  seed(gone, now - 30_000);
  db.prepare("INSERT INTO disputes (payment_hash, reason, status, created_at, resolved_at) VALUES (?, 'not_recognised', 'refunded', ?, ?)").run(gone, now, now);

  it('a refunded payment leaves the statement, its digest and the daily totals', () => {
    const st = k.statement('attendant-a', 7);
    expect(st.total.payments).toBe(1);
    expect(st.total.earned).toBe(800);
    expect(st.refunded.map((r) => r.paymentHash)).toEqual([gone]);
    expect(k.statementCsv('attendant-a', 7)).toContain(`# refunded, not counted:`);
    const day = k.dailySummaryCsv().split('\n')[1]!.split(',');
    expect(day.slice(2, 3).concat(day.slice(-1))).toEqual(['1', '1']);
    expect(k.receipt(gone)!.refunded).toBe(true);
  });
  it('the attendant answers an open report once, and only about their own payment', async () => {
    const d = (await k.openDispute(kept, 'attendant_asked_cash')) as { id: number };
    expect(() => k.replyDispute(d.id, 'attendant-b', 'not mine')).toThrow(/another attendant/);
    expect(k.replyDispute(d.id, 'attendant-a', 'I gave the change in cash').attendantReply).toBe('I gave the change in cash');
    expect(() => k.replyDispute(d.id, 'attendant-a', 'again')).toThrow(/already answered/);
    expect(k.disputesFor('attendant-a')[0]!.attendantReply).toBe('I gave the change in cash');
  });
  it('a refund whose legs fail is partial, still counts as income, and can be retried but not rejected', async () => {
    const d = k.disputesFor('attendant-a').find((x) => x.paymentHash === kept)!;
    // No Fiber node runs in tests, so every refund leg fails.
    const [a, b] = await Promise.all([k.resolveDispute(d.id, 'refund'), k.resolveDispute(d.id, 'refund')]);
    // Whichever call claimed the report ran the legs; the other saw it claimed and sent nothing.
    expect(['refund_partial', 'refunding']).toContain(a.status);
    expect(['refund_partial', 'refunding']).toContain(b.status);
    expect([a.status, b.status]).toContain('refund_partial');
    const after = k.dispute(kept)!;
    expect(after.status).toBe('refund_partial');
    expect(k.receipt(kept)!.refunded).toBe(false);
    expect(k.statement('attendant-a', 7).total.payments).toBe(1);
    expect((await k.resolveDispute(d.id, 'reject')).status).toBe('refund_partial');
    expect((await k.resolveDispute(d.id, 'refund')).status).toBe('refund_partial');
  });
  it('a refund cut off by a restart comes back retryable, never stuck', () => {
    db.prepare("UPDATE disputes SET status = 'refunding' WHERE payment_hash = ?").run(kept);
    new Karcis(db);
    expect(k.dispute(kept)!.status).toBe('refund_partial');
  });
  it('the reply route checks its input', async () => {
    expect((await post('/api/disputes/1/reply', { attendant: 'attendant-z', reply: 'hello' })).statusCode).toBe(400);
    expect((await post('/api/disputes/999999/reply', { attendant: 'attendant-a', reply: 'hello' })).statusCode).toBe(404);
  });
});

describe('supervisor day', () => {
  it('looks back at an earlier WIB day and refuses a malformed one', async () => {
    const r = await app.inject('/api/supervisor?day=2026-12-01');
    expect(r.statusCode).toBe(200);
    expect(r.json().day).toBe('2026-12-01');
    expect(r.json().isToday).toBe(false);
    expect(r.json().total).toBe(0);
    expect((await app.inject('/api/supervisor?day=01-12-2026')).statusCode).toBe(400);
  });
});

describe('simulated top-up', () => {
  it('records a top-up of a listed amount and puts it in the audit ledger, moving no money', async () => {
    const r = await post('/api/motorist/motorist-1/topup', { amount: 50_000 });
    expect(r.statusCode).toBe(200);
    expect(r.json().status).toBe('simulated');
    expect((await app.inject('/api/city/audit.csv')).body).toMatch(/,topup_simulated,topup:\d+,,motorist-1,,50000,/);
  });
  it('refuses other amounts and unknown wallets', async () => {
    expect((await post('/api/motorist/motorist-1/topup', { amount: 12_345 })).statusCode).toBe(400);
    expect((await post('/api/motorist/motorist-9/topup', { amount: 50_000 })).statusCode).toBe(400);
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
