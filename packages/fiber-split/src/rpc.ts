/**
 * A small fnn JSON-RPC helper for applying a split plan. It sets each
 * forwarder's fee rate with update_channel, and pays an invoice with
 * send_payment and the plan's fee budget, so a stale or wrong fee makes the
 * payment fail instead of overcharging the payer.
 */
import type { SplitPlan } from './index.js';

export interface Script { code_hash: string; hash_type: string; args: string }

export class FiberRpcError extends Error {
  constructor(message: string, readonly code?: number) { super(message); this.name = 'FiberRpcError'; }
}

export class FiberNode {
  private id = 0;
  constructor(readonly url: string, private readonly headers: Record<string, string> = {}) {}

  async call<T>(method: string, params: Record<string, unknown>): Promise<T> {
    const res = await fetch(this.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...this.headers },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++this.id, method, params: [params] }),
    });
    if (!res.ok) throw new FiberRpcError(`${method}: HTTP ${res.status}`);
    const body = (await res.json()) as { result?: T; error?: { code: number; message: string } };
    if (body.error) throw new FiberRpcError(`${method}: ${body.error.message}`, body.error.code);
    return body.result as T;
  }

  /** Set this node's fee rate on one outbound channel. */
  setRate(channelId: string, rate: number) {
    return this.call<null>('update_channel', { channel_id: channelId, tlc_fee_proportional_millionths: '0x' + rate.toString(16) });
  }

  /** Recipient side: an invoice for the recipient's share. */
  invoice(plan: SplitPlan, opts: { currency: string; description?: string; udtTypeScript?: Script; expirySeconds?: number }) {
    return this.call<{ invoice_address: string; invoice: unknown }>('new_invoice', {
      ...plan.rpc.newInvoice,
      currency: opts.currency,
      description: opts.description,
      expiry: '0x' + (opts.expirySeconds ?? 600).toString(16),
      ...(opts.udtTypeScript ? { udt_type_script: opts.udtTypeScript } : {}),
    });
  }

  /** Payer side: pay with the plan's fee budget. Throws if the route would charge more. */
  pay(invoice: string, plan: SplitPlan, opts: { udtTypeScript?: Script } = {}) {
    if (!plan.exact) throw new RangeError(`plan is not exact: ${plan.reason}`);
    return this.call<{ payment_hash: string; status: string; fee: string }>('send_payment', {
      invoice,
      ...plan.rpc.sendPayment,
      ...(opts.udtTypeScript ? { udt_type_script: opts.udtTypeScript } : {}),
    });
  }
}
