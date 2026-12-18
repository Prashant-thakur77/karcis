import { describe, expect, it } from 'vitest';
import { FiberClient, FiberRpcError, decodeResult, encodeParams, toHex } from './index.js';

function mockFetch(handler: (body: { method: string; params: unknown[] }) => unknown, status = 200): typeof fetch {
  return (async (_url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string);
    const headers = init.headers as Record<string, string>;
    const result = handler({ ...body, auth: headers.authorization });
    return new Response(JSON.stringify(result), { status });
  }) as unknown as typeof fetch;
}

describe('hex conversion', () => {
  it('encodes integers as hex, leaves strings', () => {
    expect(encodeParams({ amount: 800, invoice: 'fibt1', dry_run: true, rate: 1_250_000n })).toEqual({
      amount: '0x320',
      invoice: 'fibt1',
      dry_run: true,
      rate: '0x1312d0',
    });
    expect(encodeParams({ a: undefined, b: 1 })).toEqual({ b: '0x1' });
    expect(() => toHex(-1)).toThrow();
  });
  it('decodes known hex fields only', () => {
    expect(
      decodeResult({ local_balance: '0x3e8', channel_id: '0xabc', nested: [{ fee: '0x10' }] }),
    ).toEqual({ local_balance: 1000n, channel_id: '0xabc', nested: [{ fee: 16n }] });
  });
});

describe('FiberClient', () => {
  it('sends JSON-RPC with bearer token and wraps params', async () => {
    let seen: unknown;
    const c = new FiberClient({
      url: 'http://x',
      token: 'tok',
      fetch: mockFetch((b) => {
        seen = b;
        return { jsonrpc: '2.0', id: 1, result: { payment_hash: '0x1', status: 'Success', fee: '0x4b0', created_at: '0x1', last_updated_at: '0x2', routers: [] } };
      }),
    });
    const r = await c.sendPayment({ invoice: 'fibt', max_fee_amount: 1200, max_fee_rate: 1500 });
    expect(r.fee).toBe(1200n);
    expect(seen).toMatchObject({
      method: 'send_payment',
      params: [{ invoice: 'fibt', max_fee_amount: '0x4b0', max_fee_rate: '0x5dc' }],
      auth: 'Bearer tok',
    });
  });
  it('raises typed errors', async () => {
    const c = new FiberClient({
      url: 'http://x',
      fetch: mockFetch(() => ({ jsonrpc: '2.0', id: 1, error: { code: -32000, message: 'max_fee_amount is too low for selected route' } })),
    });
    const err = await c.sendPayment({ invoice: 'x' }).catch((e) => e);
    expect(err).toBeInstanceOf(FiberRpcError);
    expect(err.isFeeBudget).toBe(true);
  });
  it('reports HTTP and network failures', async () => {
    const http = new FiberClient({ url: 'http://x', fetch: mockFetch(() => ({}), 500) });
    await expect(http.nodeInfo()).rejects.toMatchObject({ code: 'http' });
    const net = new FiberClient({
      url: 'http://x',
      fetch: (async () => {
        throw new Error('ECONNREFUSED');
      }) as unknown as typeof fetch,
    });
    await expect(net.nodeInfo()).rejects.toMatchObject({ code: 'network' });
  });
  it('times out', async () => {
    const c = new FiberClient({
      url: 'http://x',
      timeoutMs: 20,
      fetch: ((_u: string, init: RequestInit) =>
        new Promise((_r, rej) =>
          init.signal!.addEventListener('abort', () => rej(Object.assign(new Error('a'), { name: 'AbortError' }))),
        )) as unknown as typeof fetch,
    });
    await expect(c.nodeInfo()).rejects.toMatchObject({ code: 'timeout' });
  });
  it('polls a payment to a terminal state', async () => {
    let n = 0;
    const c = new FiberClient({
      url: 'http://x',
      fetch: mockFetch(() => ({
        result: { payment_hash: '0x1', status: ++n < 3 ? 'Inflight' : 'Success', fee: '0x0', created_at: '0x0', last_updated_at: '0x0', routers: [] },
      })),
    });
    const p = await c.waitPayment('0x1', { intervalMs: 1 });
    expect(p.status).toBe('Success');
    expect(n).toBe(3);
  });
});
