/**
 * Typed JSON-RPC client for fnn v0.10.1.
 *
 * fnn serializes integers as 0x-prefixed hex strings. This client converts
 * numeric parameters to hex on the way out and the fields listed in HEX_FIELDS
 * back to bigint on the way in.
 */

export interface Script {
  code_hash: string;
  hash_type: 'type' | 'data' | 'data1' | 'data2';
  args: string;
}

export interface OutPoint {
  tx_hash: string;
  index: string;
}

export type PaymentStatus = 'Created' | 'Inflight' | 'Success' | 'Failed';
export type InvoiceStatus = 'Open' | 'Cancelled' | 'Expired' | 'Received' | 'Paid';

export interface NodeInfo {
  version: string;
  commit_hash: string;
  pubkey: string;
  node_name?: string | null;
  addresses: string[];
  chain_hash: string;
  default_funding_lock_script: Script;
  tlc_fee_proportional_millionths: bigint;
  channel_count: bigint;
  pending_channel_count: bigint;
  peers_count: bigint;
  auto_accept_channel_ckb_funding_amount: bigint;
}

export interface Channel {
  channel_id: string;
  is_public: boolean;
  is_acceptor: boolean;
  is_one_way: boolean;
  channel_outpoint: string | null;
  pubkey: string;
  funding_udt_type_script: Script | null;
  state: { state_name: string; state_flags?: unknown };
  local_balance: bigint;
  offered_tlc_balance: bigint;
  remote_balance: bigint;
  received_tlc_balance: bigint;
  pending_tlcs: unknown[];
  created_at: bigint;
  enabled: boolean;
  tlc_fee_proportional_millionths: bigint;
  tlc_expiry_delta: bigint;
  failure_detail?: string | null;
}

export interface ChannelUpdateInfo {
  timestamp: bigint;
  enabled: boolean;
  outbound_liquidity?: bigint | null;
  tlc_expiry_delta: bigint;
  tlc_minimum_value: bigint;
  fee_rate: bigint;
}

export interface GraphChannel {
  channel_outpoint: string;
  node1: string;
  node2: string;
  created_timestamp: bigint;
  update_info_of_node1: ChannelUpdateInfo | null;
  update_info_of_node2: ChannelUpdateInfo | null;
  capacity: bigint;
  chain_hash: string;
  udt_type_script: Script | null;
}

export interface SessionRouteNode {
  pubkey: string;
  amount: bigint;
  channel_outpoint: string;
}

export interface PaymentResult {
  payment_hash: string;
  payment_preimage?: string | null;
  status: PaymentStatus;
  created_at: bigint;
  last_updated_at: bigint;
  failed_error?: string | null;
  fee: bigint;
  routers?: { nodes: SessionRouteNode[] }[];
}

export interface InvoiceResult {
  invoice_address: string;
  invoice: {
    currency: string;
    amount?: bigint | null;
    data: { timestamp: bigint; payment_hash: string; attrs: unknown[] };
  };
  status?: InvoiceStatus;
}

export interface Peer {
  pubkey: string;
  address: string;
}

export class FiberRpcError extends Error {
  constructor(
    public readonly method: string,
    public readonly code: number | 'timeout' | 'network' | 'http',
    message: string,
    public readonly data?: unknown,
  ) {
    super(`${method}: ${message}`);
    this.name = 'FiberRpcError';
  }
  /** fnn's own wording for the fee-budget failure (see send_payment_with_router). */
  get isFeeBudget(): boolean {
    return /max_fee_amount is too low|fee.*exceed|too low for selected route/i.test(this.message);
  }
  get isNoPath(): boolean {
    return /no path found|Failed to build route|PathFind/i.test(this.message);
  }
}

/** Fields fnn returns as hex-encoded integers. */
const HEX_FIELDS = new Set([
  'local_balance',
  'remote_balance',
  'offered_tlc_balance',
  'received_tlc_balance',
  'created_at',
  'last_updated_at',
  'fee',
  'amount',
  'capacity',
  'timestamp',
  'created_timestamp',
  'fee_rate',
  'tlc_expiry_delta',
  'tlc_minimum_value',
  'outbound_liquidity',
  'tlc_fee_proportional_millionths',
  'channel_count',
  'pending_channel_count',
  'peers_count',
  'auto_accept_channel_ckb_funding_amount',
  'open_channel_auto_accept_min_ckb_funding_amount',
  'tlc_min_value',
  'expiry',
  'amount_received',
  'incoming_tlc_expiry',
]);

export function toHex(n: bigint | number): string {
  const b = BigInt(n);
  if (b < 0n) throw new RangeError('negative');
  return `0x${b.toString(16)}`;
}

/** Convert numeric params to hex, leave everything else as is. */
export function encodeParams(v: unknown): unknown {
  if (typeof v === 'bigint') return toHex(v);
  if (typeof v === 'number') return Number.isInteger(v) ? toHex(v) : v;
  if (Array.isArray(v)) return v.map(encodeParams);
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) if (x !== undefined) out[k] = encodeParams(x);
    return out;
  }
  return v;
}

export function decodeResult(v: unknown, key?: string): unknown {
  if (typeof v === 'string' && key && HEX_FIELDS.has(key) && /^0x[0-9a-f]+$/i.test(v)) return BigInt(v);
  if (Array.isArray(v)) return v.map((x) => decodeResult(x, undefined));
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) out[k] = decodeResult(x, k);
    return out;
  }
  return v;
}

export interface FiberClientOptions {
  url: string;
  /** Biscuit bearer token, if the node requires one. */
  token?: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

let nextId = 1;

export class FiberClient {
  readonly url: string;
  private readonly token?: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(opts: FiberClientOptions) {
    this.url = opts.url;
    this.token = opts.token;
    this.timeoutMs = opts.timeoutMs ?? 30_000;
    this.fetchImpl = opts.fetch ?? fetch;
  }

  async call<T>(method: string, params: Record<string, unknown> | [] = {}, timeoutMs?: number): Promise<T> {
    const body = JSON.stringify({
      jsonrpc: '2.0',
      id: nextId++,
      method,
      params: Array.isArray(params) ? params : [encodeParams(params)],
    });
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs ?? this.timeoutMs);
    let res: Response;
    try {
      res = await this.fetchImpl(this.url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(this.token ? { authorization: `Bearer ${this.token}` } : {}),
        },
        body,
        signal: ctrl.signal,
      });
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw new FiberRpcError(method, 'timeout', 'request timed out');
      throw new FiberRpcError(method, 'network', (e as Error).message);
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) throw new FiberRpcError(method, 'http', `HTTP ${res.status}`);
    const json = (await res.json()) as { result?: unknown; error?: { code: number; message: string; data?: unknown } };
    if (json.error) {
      const detail = typeof json.error.data === 'string' ? `${json.error.message}: ${json.error.data}` : json.error.message;
      throw new FiberRpcError(method, json.error.code, detail, json.error.data);
    }
    return decodeResult(json.result) as T;
  }

  nodeInfo() {
    return this.call<NodeInfo>('node_info', []);
  }
  connectPeer(p: { address?: string; pubkey?: string; save?: boolean }) {
    return this.call<null>('connect_peer', p);
  }
  listPeers() {
    return this.call<{ peers: Peer[] }>('list_peers', []);
  }
  openChannel(p: {
    pubkey: string;
    funding_amount: bigint | number;
    public?: boolean;
    one_way?: boolean;
    funding_udt_type_script?: Script;
    tlc_fee_proportional_millionths?: bigint | number;
    funding_fee_rate?: number;
  }) {
    return this.call<{ temporary_channel_id: string }>('open_channel', p);
  }
  acceptChannel(p: {
    temporary_channel_id: string;
    funding_amount: bigint | number;
    tlc_fee_proportional_millionths?: bigint | number;
  }) {
    return this.call<{ channel_id: string }>('accept_channel', p);
  }
  listChannels(p: { pubkey?: string; include_closed?: boolean; only_pending?: boolean } = {}) {
    return this.call<{ channels: Channel[] }>('list_channels', p);
  }
  updateChannel(p: { channel_id: string; enabled?: boolean; tlc_fee_proportional_millionths?: bigint | number }) {
    return this.call<null>('update_channel', p);
  }
  shutdownChannel(p: { channel_id: string; close_script?: Script; fee_rate?: number; force?: boolean }) {
    return this.call<null>('shutdown_channel', p);
  }
  abandonChannel(channel_id: string) {
    return this.call<null>('abandon_channel', { channel_id });
  }
  async graphChannels(limit = 500): Promise<GraphChannel[]> {
    const out: GraphChannel[] = [];
    let after: string | undefined;
    for (let page = 0; page < 50; page++) {
      const r = await this.call<{ channels: GraphChannel[]; last_cursor: string }>('graph_channels', {
        limit,
        ...(after ? { after } : {}),
      });
      out.push(...r.channels);
      if (r.channels.length < limit) break;
      after = r.last_cursor;
    }
    return out;
  }
  graphNodes(limit = 500) {
    return this.call<{ nodes: { pubkey: string; node_name: string; addresses: string[] }[] }>('graph_nodes', { limit });
  }
  newInvoice(p: {
    amount: bigint | number;
    currency: 'Fibt' | 'Fibb' | 'Fibd';
    description?: string;
    expiry?: number;
    udt_type_script?: Script;
    payment_preimage?: string;
    hash_algorithm?: 'ckb_hash' | 'sha256';
  }) {
    return this.call<InvoiceResult>('new_invoice', p);
  }
  getInvoice(payment_hash: string) {
    return this.call<InvoiceResult & { status: InvoiceStatus }>('get_invoice', { payment_hash });
  }
  cancelInvoice(payment_hash: string) {
    return this.call<InvoiceResult>('cancel_invoice', { payment_hash });
  }
  parseInvoice(invoice: string) {
    return this.call<{ invoice: InvoiceResult['invoice'] }>('parse_invoice', { invoice });
  }
  sendPayment(p: {
    invoice?: string;
    target_pubkey?: string;
    amount?: bigint | number;
    keysend?: boolean;
    max_fee_amount?: bigint | number;
    max_fee_rate?: bigint | number;
    udt_type_script?: Script;
    timeout?: number;
    dry_run?: boolean;
  }) {
    return this.call<PaymentResult>('send_payment', p, 60_000);
  }
  /** Kept only so tests can prove it fails on the split route. KARCIS never pays with it. */
  sendPaymentWithRouter(p: { invoice?: string; router: unknown[]; udt_type_script?: Script; dry_run?: boolean }) {
    return this.call<PaymentResult>('send_payment_with_router', p as Record<string, unknown>, 60_000);
  }
  buildRouter(p: { amount?: bigint | number; udt_type_script?: Script; hops_info: { pubkey: string; channel_outpoint?: string }[] }) {
    return this.call<{ router_hops: unknown[] }>('build_router', p);
  }
  getPayment(payment_hash: string) {
    return this.call<PaymentResult>('get_payment', { payment_hash });
  }
  listPayments(p: { status?: PaymentStatus; limit?: number; after?: string } = {}) {
    return this.call<{ payments: PaymentResult[]; last_cursor?: string }>('list_payments', p);
  }

  /** Poll get_payment until Success or Failed. */
  async waitPayment(hash: string, { timeoutMs = 60_000, intervalMs = 100 } = {}): Promise<PaymentResult> {
    const end = Date.now() + timeoutMs;
    for (;;) {
      const p = await this.getPayment(hash);
      if (p.status === 'Success' || p.status === 'Failed') return p;
      if (Date.now() > end) return p;
      await sleep(intervalMs);
    }
  }

  /** Poll get_invoice until Paid (or a terminal non-paid state). */
  async waitInvoice(hash: string, { timeoutMs = 60_000, intervalMs = 100 } = {}) {
    const end = Date.now() + timeoutMs;
    for (;;) {
      const r = await this.getInvoice(hash);
      if (r.status === 'Paid' || r.status === 'Cancelled' || r.status === 'Expired') return { ...r, at: Date.now() };
      if (Date.now() > end) return { ...r, at: Date.now() };
      await sleep(intervalMs);
    }
  }
}

export function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/** Compare two scripts. */
export function sameScript(a: Script | null | undefined, b: Script | null | undefined): boolean {
  if (!a || !b) return false;
  return a.code_hash === b.code_hash && a.hash_type === b.hash_type && a.args.toLowerCase() === b.args.toLowerCase();
}
