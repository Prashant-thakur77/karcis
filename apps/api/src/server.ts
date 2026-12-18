/**
 * KARCIS HTTP API. RPC tokens and node access stay on the server; the browser
 * only ever sees what these routes return.
 */
import Fastify from 'fastify';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { z } from 'zod';
import { openDb } from './db.js';
import { Karcis, KarcisError } from './service.js';
import { LIVE_VS_MOCKED, MOTORIST_PERSONAS, POINTS } from './catalog.js';
import { Agents } from './agents.js';
import { selfCheck } from './selfcheck.js';
import { OPENAPI } from './openapi.js';
import { TARIFFS, computeSplit, SPLITS } from '@karcis/fee-math';
import { planSplit, nearestExactPrices, parseParties } from 'fiber-split';
import { ATTENDANTS, type Attendant } from '../../../scripts/network.js';

const PORT = Number(process.env.PORT ?? 8787);
const DB_PATH = process.env.KARCIS_DB ?? resolve(process.cwd(), '.data/karcis.sqlite');
const WEB_DIST = process.env.KARCIS_WEB_DIST ?? resolve(process.cwd(), 'apps/web/dist');

const SPLIT_RESET_MS = 15 * 60_000;
let splitReset: ReturnType<typeof setTimeout> | undefined;

export async function build(k = new Karcis(openDb(DB_PATH))) {
  const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? 'info' }, trustProxy: true });
  // Only the API is limited: pages, scripts, fonts and images must never be refused to a visitor clicking around.
  // Reads are generous (pages poll); writes carry their own tighter limits per route.
  await app.register(rateLimit, {
    timeWindow: '1 minute',
    max: (req) => (req.method === 'GET' ? 600 : 120),
    allowList: (req) => !req.url.startsWith('/api/'),
  });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof KarcisError) return reply.code(err.http).send({ error: err.code, message: err.message });
    if (err instanceof z.ZodError) return reply.code(400).send({ error: 'bad_request', message: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') });
    if ((err as { statusCode?: number }).statusCode === 429) return reply.code(429).send({ error: 'rate_limited', message: 'Too many requests. Wait a moment.' });
    app.log.error(err);
    return reply.code(500).send({ error: 'internal', message: 'Something went wrong on our side. Nothing was charged.' });
  });

  // Isolation headers are only needed by the browser Fiber node; harmless elsewhere.
  app.addHook('onSend', async (_req, reply) => {
    reply.header('x-content-type-options', 'nosniff');
  });

  app.get('/api/results', async () => {
    const f = resolve(process.cwd(), 'measure/results.json');
    return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {};
  });

  app.get('/api/health', async () => ({ ok: true, time: Date.now() }));

  // Live self-check: re-tests the main claims against the nodes and the chain. Cached 15 s.
  let lastCheck: { at: number; body: Awaited<ReturnType<typeof selfCheck>> } | null = null;
  app.get('/api/v1/selfcheck', { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }, async (req, reply) => {
    reply.header('access-control-allow-origin', '*');
    // fresh=1 skips the 15 s cache, but never more often than every 3 s.
    const fresh = (req.query as { fresh?: string }).fresh === '1' && (!lastCheck || Date.now() - lastCheck.at > 3_000);
    if (fresh || !lastCheck || Date.now() - lastCheck.at > 15_000) lastCheck = { at: Date.now(), body: await selfCheck(k) };
    return lastCheck.body;
  });

  app.get('/api/v1/openapi.json', async (_req, reply) => {
    reply.header('access-control-allow-origin', '*');
    return OPENAPI;
  });

  app.get('/api/config', async () => ({
    points: POINTS,
    tariffs: TARIFFS,
    split: k.currentSplit(),
    pending: k.pendingSplit(),
    personas: MOTORIST_PERSONAS,
    liveVsMocked: LIVE_VS_MOCKED,
    presets: SPLITS,
    nodes: await k.nodeDirectory(),
    network: 'CKB testnet',
    fiberVersion: 'fnn v0.10.1',
  }));

  app.get('/api/split/preview', async (req) => {
    const q = z.object({ city: z.coerce.number().int(), attendant: z.coerce.number().int(), supervisor: z.coerce.number().int() }).parse(req.query);
    return Object.fromEntries(Object.entries(TARIFFS).map(([vc, t]) => [vc, computeSplit(t, q)]));
  });

  // Public, read-only split planner for other developers (same maths as the live payments).
  app.get('/api/v1/split', { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }, async (req, reply) => {
    reply.header('access-control-allow-origin', '*');
    const q = z.object({ price: z.coerce.number().int().positive().max(1_000_000_000), parties: z.string().min(3).max(400) }).parse(req.query);
    try {
      const parties = parseParties(q.parties);
      const plan = planSplit(q.price, parties);
      return { ...plan, nearestExactPrices: plan.exact ? [] : nearestExactPrices(q.price, parties) };
    } catch (e) {
      return reply.code(400).send({ error: 'bad_split', message: (e as Error).message });
    }
  });

  app.post('/api/scan', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    const b = z.object({ pointId: z.string(), vehicleClass: z.enum(['motorbike', 'car']) }).parse(req.body);
    return k.scan(b.pointId, b.vehicleClass);
  });

  app.post('/api/pay', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req) => {
    const b = z
      .object({
        paymentHash: z.string().regex(/^0x[0-9a-f]{64}$/),
        persona: z.enum(['motorist-1', 'motorist-2']),
        // Used only by the guard demonstration: pay even if this wallet's graph is stale.
        force: z.boolean().optional(),
      })
      .parse(req.body);
    return k.payHosted(b.paymentHash, b.persona, { force: b.force });
  });

  app.get('/api/payments/:hash', async (req) => {
    const { hash } = z.object({ hash: z.string() }).parse(req.params);
    const r = await k.reconcile(hash);
    if (!r) throw new KarcisError('not_found', 'payment not found', 404);
    return r;
  });

  app.get('/api/receipts', async (req) => {
    const q = z.object({ limit: z.coerce.number().int().min(1).max(500).default(100), attendant: z.string().optional() }).parse(req.query);
    return { receipts: k.receipts(q.limit, { attendant: q.attendant }), count: k.paidCount(), nodes: await k.nodeDirectory() };
  });

  app.get('/api/receipts/:hash', async (req) => {
    const { hash } = z.object({ hash: z.string() }).parse(req.params);
    const r = k.receipt(hash);
    if (!r) throw new KarcisError('not_found', 'receipt not found', 404);
    return { receipt: r, nodes: await k.nodeDirectory(), dispute: k.dispute(hash) };
  });

  // ---- disputes: the motorist reports, the city decides ----
  const REASONS = ['not_recognised', 'charged_twice', 'wrong_point', 'attendant_asked_cash', 'other'] as const;
  app.post('/api/disputes', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const b = z.object({ paymentHash: z.string().min(10).max(80), reason: z.enum(REASONS), note: z.string().max(300).optional() }).parse(req.body);
    return k.openDispute(b.paymentHash, b.reason, b.note?.trim() || undefined);
  });
  app.get('/api/disputes', async () => ({ disputes: k.disputes(50) }));
  app.post('/api/disputes/:id/reply', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(req.params);
    const b = z.object({ attendant: z.enum(ATTENDANTS as unknown as [Attendant, ...Attendant[]]), reply: z.string().trim().min(2).max(300) }).parse(req.body);
    return k.replyDispute(id, b.attendant, b.reply);
  });
  app.post('/api/disputes/:id/resolve', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(req.params);
    const b = z.object({ action: z.enum(['refund', 'reject']) }).parse(req.body);
    return k.resolveDispute(id, b.action);
  });

  // ---- roles ----
  app.get('/api/attendant/:id', async (req) => {
    const { id } = z.object({ id: z.enum(ATTENDANTS as unknown as [Attendant, ...Attendant[]]) }).parse(req.params);
    return k.attendantView(id);
  });
  app.post('/api/attendant/:id/cashout', { config: { rateLimit: { max: 6, timeWindow: '1 minute' } } }, async (req) => {
    const { id } = z.object({ id: z.enum(ATTENDANTS as unknown as [Attendant, ...Attendant[]]) }).parse(req.params);
    const b = z.object({ amount: z.number().int().positive().max(1_000_000) }).parse(req.body);
    return k.sendToHub(id, b.amount, 'cashout');
  });
  app.get('/api/attendant/:id/statement', async (req) => {
    const { id } = z.object({ id: z.enum(ATTENDANTS as unknown as [Attendant, ...Attendant[]]) }).parse(req.params);
    const { days } = z.object({ days: z.coerce.number().int().min(1).max(366).default(30) }).parse(req.query);
    return k.statement(id, days);
  });
  app.get('/api/attendant/:id/statement.csv', async (req, reply) => {
    const { id } = z.object({ id: z.enum(ATTENDANTS as unknown as [Attendant, ...Attendant[]]) }).parse(req.params);
    const { days } = z.object({ days: z.coerce.number().int().min(1).max(366).default(30) }).parse(req.query);
    reply.header('cache-control', 'no-store').header('content-type', 'text/csv; charset=utf-8').header('content-disposition', `attachment; filename="karcis-statement-${id}.csv"`);
    return k.statementCsv(id, days);
  });
  app.get('/api/motorist/:id', async (req) => {
    const { id } = z.object({ id: z.enum(['motorist-1', 'motorist-2']) }).parse(req.params);
    return k.motoristView(id);
  });
  app.post('/api/motorist/:id/topup', { config: { rateLimit: { max: 6, timeWindow: '1 minute' } } }, async (req) => {
    const { id } = z.object({ id: z.enum(['motorist-1', 'motorist-2']) }).parse(req.params);
    const b = z.object({ amount: z.number().int() }).parse(req.body);
    return k.simulateTopUp(id, b.amount);
  });
  app.get('/api/supervisor', async (req) => {
    const { day } = z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).parse(req.query);
    return k.supervisorView(day);
  });
  app.get('/api/city', async () => k.cityView());
  app.post('/api/city/split', { config: { rateLimit: { max: 6, timeWindow: '1 minute' } } }, async (req) => {
    const b = z
      .object({ city: z.number().int().min(0).max(99), attendant: z.number().int().min(1).max(100), supervisor: z.number().int().min(0).max(99), effectiveInSec: z.number().int().min(0).max(3600).default(0) })
      .parse(req.body);
    const res = k.scheduleSplit({ city: b.city, attendant: b.attendant, supervisor: b.supervisor }, b.effectiveInSec);
    // The public demo is shared by every visitor: a changed split goes back to the 2026 regulation after a while.
    const plan = SPLITS.plan2026;
    const isPlan = b.city === plan.city && b.attendant === plan.attendant && b.supervisor === plan.supervisor;
    clearTimeout(splitReset);
    if (isPlan || process.env.KARCIS_SPLIT_RESET === 'off') return res;
    const resetsAt = res.effectiveAt + SPLIT_RESET_MS;
    const reset = () => {
      const c = k.currentSplit();
      if (c.city === plan.city && c.attendant === plan.attendant && c.supervisor === plan.supervisor) return;
      try {
        k.scheduleSplit({ city: plan.city, attendant: plan.attendant, supervisor: plan.supervisor }, 0);
      } catch {
        splitReset = setTimeout(reset, 60_000); // a change is pending or the gossip budget is spent: try again shortly
      }
    };
    splitReset = setTimeout(reset, resetsAt - Date.now());
    splitReset.unref?.();
    return { ...res, resetsAt };
  });
  app.post('/api/city/quota', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const b = z.object({ attendant: z.enum(ATTENDANTS as unknown as [Attendant, ...Attendant[]]), deposit: z.number().int().min(0), enabled: z.boolean() }).parse(req.body);
    return k.setQuota(b.attendant, b.deposit, b.enabled);
  });
  app.post('/api/city/redeem', { config: { rateLimit: { max: 6, timeWindow: '1 minute' } } }, async (req) => {
    const b = z.object({ from: z.enum(['city', 'supervisor']), amount: z.number().int().positive().max(2_000_000) }).parse(req.body);
    return k.sendToHub(b.from, b.amount, 'redeem');
  });
  const dayRange = z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });
  app.get('/api/city/audit.csv', async (req, reply) => {
    const q = dayRange.parse(req.query);
    reply.header('cache-control', 'no-store').header('content-type', 'text/csv; charset=utf-8').header('content-disposition', `attachment; filename="karcis-audit${q.from ? '-' + q.from : ''}${q.to ? '-to-' + q.to : ''}.csv"`);
    return k.auditCsv(q.from, q.to);
  });
  app.get('/api/city/daily.csv', async (req, reply) => {
    const q = dayRange.parse(req.query);
    reply.header('cache-control', 'no-store').header('content-type', 'text/csv; charset=utf-8').header('content-disposition', `attachment; filename="karcis-daily${q.from ? '-' + q.from : ''}${q.to ? '-to-' + q.to : ''}.csv"`);
    return k.dailySummaryCsv(q.from, q.to);
  });
  app.get('/api/operator', async () => k.operatorView());
  app.post('/api/operator/advance', { config: { rateLimit: { max: 3, timeWindow: '1 minute' } } }, async (req) => {
    const b = z.object({ amount: z.number().int().positive().max(500_000) }).parse(req.body);
    return k.advanceFloat(b.amount);
  });
  app.get('/api/liquidity', async () => k.liquidity());

  // ---- agents: a fleet bike that pays by itself, and a liquidity keeper ----
  const agents = new Agents(k);
  app.addHook('onClose', async () => agents.stop());
  app.get('/api/agents', async () => agents.status());
  app.post('/api/agents/fleet/ride', { config: { rateLimit: { max: 3, timeWindow: '1 minute' } } }, async (req) => {
    const b = z
      .object({
        stops: z.array(z.enum(POINTS.map((p) => p.id) as [string, ...string[]])).min(1).max(6).optional(),
        shiftBudget: z.number().int().min(0).max(50_000).optional(),
      })
      .parse(req.body ?? {});
    const stops = b.stops ?? ['SBY-TJN-01', 'SBY-BKL-02', 'SBY-DRM-03', 'SBY-TJN-01'];
    return agents.fleetRide(stops, b.shiftBudget === undefined ? {} : { shiftBudget: b.shiftBudget });
  });
  app.post('/api/agents/keeper/run', { config: { rateLimit: { max: 3, timeWindow: '1 minute' } } }, async () => agents.keeperRun());
  app.post('/api/agents/keeper/auto', { config: { rateLimit: { max: 6, timeWindow: '1 minute' } } }, async (req) => {
    const b = z.object({ enabled: z.boolean() }).parse(req.body);
    return agents.setKeeperAuto(b.enabled);
  });

  // ---- live events (server-sent events) ----
  app.get('/api/events', (req, reply) => {
    reply.raw.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });
    reply.raw.write(`retry: 2000\n\n`);
    const send = (e: unknown) => reply.raw.write(`data: ${JSON.stringify(e)}\n\n`);
    const ping = setInterval(() => reply.raw.write(': ping\n\n'), 15_000);
    k.on('event', send);
    req.raw.on('close', () => {
      clearInterval(ping);
      k.off('event', send);
    });
  });

  if (existsSync(WEB_DIST)) {
    await app.register(fastifyStatic, {
      root: WEB_DIST,
      preCompressed: true,
      setHeaders: (reply, path) => {
        // The wallet page may run a browser Fiber node, which needs cross-origin isolation.
        reply.header('cross-origin-opener-policy', 'same-origin');
        reply.header('cross-origin-embedder-policy', 'require-corp');
        if (path.includes('/assets/')) reply.header('cache-control', 'public, max-age=31536000, immutable');
      },
    });
  }
  const hasWeb = existsSync(WEB_DIST);
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/') || !hasWeb) return reply.code(404).send({ error: 'not_found' });
    return reply.sendFile('index.html');
  });

  return { app, k };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { app, k } = await build();
  const timer = setInterval(() => void k.tick(), 500);
  app.addHook('onClose', async () => clearInterval(timer));
  await app.listen({ port: PORT, host: process.env.HOST ?? '127.0.0.1' });
  app.log.info({ db: DB_PATH, web: existsSync(join(WEB_DIST, 'index.html')) ? WEB_DIST : null }, 'KARCIS API ready');
}
