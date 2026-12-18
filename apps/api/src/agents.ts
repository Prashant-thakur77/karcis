/**
 * Two rule-based agents that act on their own over the same Fiber route.
 *
 * Fleet agent: a delivery motorbike that pays parking by itself from its own
 * prepaid wallet (demo wallet 2). Before every payment it checks the quote
 * against its policy (vehicle class, per-stop limit, shift budget, wallet
 * floor, and that the shares add up to exactly the tariff), then pays with the
 * same max_fee_amount cap as a person would. Every decision is logged with its
 * reason, including the stops it refuses.
 *
 * Liquidity keeper: watches the channels and runs the refill loop. It splits
 * the room the reverse hops can forward between attendants in proportion to
 * what each holds (so the first in line no longer takes it all), skips dust,
 * and raises alerts when an attendant's channel can take few more payments or
 * a wallet runs low. The bank transfer after a cash-out is mocked.
 *
 * Neither agent uses a language model. They follow fixed rules, written below.
 */
import { computeSplit, TARIFFS } from '@karcis/fee-math';
import type { Karcis } from './service.js';
import { KarcisError } from './service.js';
import { POINTS } from './catalog.js';
import { channelBetween, ATTENDANTS, type Attendant } from '../../../scripts/network.js';

export type AgentName = 'fleet' | 'keeper';
export type Verdict = 'paid' | 'refused' | 'failed' | 'cashout' | 'skip' | 'alert';

export interface FleetPolicy {
  /** The most the bike may spend in one shift (one ride). */
  shiftBudget: number;
  /** The most it pays at one stop. A motorbike tariff is Rp2.000. */
  maxPerStop: number;
  /** It never pays if the wallet would drop below this. */
  walletFloor: number;
}

export interface KeeperPolicy {
  /** Cash-outs below this are skipped as dust. */
  minCashout: number;
  /** Alert when an attendant's channel can take fewer than this many motorbike payments. */
  minPaymentsLeft: number;
  /** Alert when a demo wallet holds less than this. */
  walletLow: number;
  /** Return room the keeper leaves free for refunds and redemptions. */
  reserve: number;
}

export const FLEET_WALLET = 'motorist-2' as const;
export const DEFAULT_FLEET: FleetPolicy = { shiftBudget: 6000, maxPerStop: TARIFFS.motorbike, walletFloor: 10_000 };
export const DEFAULT_KEEPER: KeeperPolicy = { minCashout: 5000, minPaymentsLeft: 25, walletLow: 20_000, reserve: 20_000 };
export const KEEPER_INTERVAL_MS = 10 * 60_000;

export class Agents {
  fleetPolicy: FleetPolicy = { ...DEFAULT_FLEET };
  keeperPolicy: KeeperPolicy = { ...DEFAULT_KEEPER };
  keeperAuto = false;
  private keeperTimer: NodeJS.Timeout | undefined;
  private busy: Partial<Record<AgentName, boolean>> = {};

  constructor(private readonly k: Karcis) {
    k.db.exec(`
      CREATE TABLE IF NOT EXISTS agent_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        agent TEXT NOT NULL,
        run_id TEXT NOT NULL,
        verdict TEXT NOT NULL,
        subject TEXT,
        amount INTEGER,
        reason TEXT NOT NULL,
        payment_hash TEXT,
        at INTEGER NOT NULL
      );
    `);
  }

  private log(agent: AgentName, runId: string, verdict: Verdict, reason: string, extra: { subject?: string; amount?: number; hash?: string } = {}) {
    const at = Date.now();
    this.k.db
      .prepare('INSERT INTO agent_log (agent, run_id, verdict, subject, amount, reason, payment_hash, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(agent, runId, verdict, extra.subject ?? null, extra.amount ?? null, reason, extra.hash ?? null, at);
    const entry = { agent, runId, verdict, reason, subject: extra.subject ?? null, amount: extra.amount ?? null, paymentHash: extra.hash ?? null, at };
    this.k.emit('event', { type: 'agent', entry });
    return entry;
  }

  logEntries(limit = 100) {
    return (this.k.db.prepare('SELECT * FROM agent_log ORDER BY id DESC LIMIT ?').all(limit) as Record<string, unknown>[]).map((r) => ({
      agent: r.agent as AgentName,
      runId: r.run_id as string,
      verdict: r.verdict as Verdict,
      subject: (r.subject as string) ?? null,
      amount: (r.amount as number) ?? null,
      reason: r.reason as string,
      paymentHash: (r.payment_hash as string) ?? null,
      at: r.at as number,
    }));
  }

  private async walletBalance(): Promise<number | null> {
    const ch = await channelBetween(FLEET_WALLET, 'hub').catch(() => undefined);
    return ch ? Number(ch.local_balance) : null;
  }

  /**
   * The quote check the fleet agent runs on every ticket before paying: the
   * three shares must add up to exactly the tariff, the fee cap must equal
   * tariff minus the attendant's share, and the attendant's share must match
   * what the published split says. Exported for unit tests.
   */
  static checkQuote(q: { tariff: number; shares: { attendant: number; city: number; supervisor: number; hub: number }; maxFeeAmount: number; split: { city: number; attendant: number; supervisor: number } }): string | null {
    const { tariff, shares } = q;
    if (shares.attendant + shares.city + shares.supervisor + shares.hub !== tariff) return `the shares add up to Rp${shares.attendant + shares.city + shares.supervisor + shares.hub}, not the tariff Rp${tariff}`;
    if (q.maxFeeAmount !== tariff - shares.attendant) return `the fee cap is Rp${q.maxFeeAmount}, expected tariff minus the attendant's share (Rp${tariff - shares.attendant})`;
    const want = computeSplit(tariff, q.split);
    if (want.attendant !== shares.attendant) return `the attendant's share is Rp${shares.attendant}, the published split says Rp${want.attendant}`;
    return null;
  }

  /** One ride: the bike stops at each point in turn and decides, by itself, whether to pay. */
  async fleetRide(stops: string[], policy: Partial<FleetPolicy> = {}) {
    if (this.busy.fleet) throw new KarcisError('agent_busy', 'The fleet agent is already on a ride.', 409);
    this.busy.fleet = true;
    const p = { ...this.fleetPolicy, ...policy };
    const runId = `ride-${Date.now().toString(36)}`;
    const out = [];
    let spent = 0;
    try {
      out.push(this.log('fleet', runId, 'skip', `Ride started: ${stops.length} stops, shift budget Rp${p.shiftBudget.toLocaleString('id-ID')}, at most Rp${p.maxPerStop.toLocaleString('id-ID')} a stop, wallet floor Rp${p.walletFloor.toLocaleString('id-ID')}.`));
      for (const pointId of stops) {
        const point = POINTS.find((x) => x.id === pointId);
        if (!point) {
          out.push(this.log('fleet', runId, 'refused', 'Unknown parking point: not paying.', { subject: pointId }));
          continue;
        }
        const tariff = TARIFFS.motorbike;
        if (tariff > p.maxPerStop) {
          out.push(this.log('fleet', runId, 'refused', `Tariff Rp${tariff.toLocaleString('id-ID')} is above the per-stop limit.`, { subject: pointId, amount: tariff }));
          continue;
        }
        if (spent + tariff > p.shiftBudget) {
          out.push(this.log('fleet', runId, 'refused', `Paying would take the shift to Rp${(spent + tariff).toLocaleString('id-ID')}, over its budget of Rp${p.shiftBudget.toLocaleString('id-ID')}. The rider pays cash or moves on.`, { subject: pointId, amount: tariff }));
          continue;
        }
        const bal = await this.walletBalance();
        if (bal === null || bal - tariff < p.walletFloor) {
          out.push(this.log('fleet', runId, 'refused', bal === null ? 'Wallet node not reachable: not paying blind.' : `Wallet holds Rp${bal.toLocaleString('id-ID')}; paying would cross the floor of Rp${p.walletFloor.toLocaleString('id-ID')}.`, { subject: pointId, amount: tariff }));
          continue;
        }
        let quote;
        try {
          quote = await this.k.scan(pointId, 'motorbike');
        } catch (e) {
          out.push(this.log('fleet', runId, 'failed', `Could not get a ticket: ${(e as Error).message}`, { subject: pointId }));
          continue;
        }
        const bad = Agents.checkQuote(quote);
        if (bad) {
          out.push(this.log('fleet', runId, 'refused', `Quote rejected: ${bad}.`, { subject: pointId, amount: tariff, hash: quote.paymentHash }));
          continue;
        }
        try {
          const r = await this.k.payHosted(quote.paymentHash, FLEET_WALLET);
          if (r.ok) {
            spent += tariff;
            const secs = r.scanToPaidMs ? ` in ${(r.scanToPaidMs / 1000).toFixed(2)} s` : '';
            out.push(
              this.log('fleet', runId, 'paid', `Paid ${point.attendantName} at ${point.street}${secs}: attendant Rp${Number(quote.shares.attendant).toLocaleString('id-ID')}, city Rp${Number(quote.shares.city).toLocaleString('id-ID')}, supervisor Rp${Number(quote.shares.supervisor).toLocaleString('id-ID')}${r.exact === false ? ' (balances did not match the quote)' : ''}.`, {
                subject: pointId,
                amount: tariff,
                hash: quote.paymentHash,
              }),
            );
          } else {
            out.push(this.log('fleet', runId, 'failed', `Payment failed, nothing charged: ${r.humanError ?? r.error}`, { subject: pointId, amount: tariff, hash: quote.paymentHash }));
          }
        } catch (e) {
          out.push(this.log('fleet', runId, 'failed', `Payment not sent: ${(e as Error).message}`, { subject: pointId, amount: tariff, hash: quote.paymentHash }));
        }
      }
      out.push(this.log('fleet', runId, 'skip', `Ride over: spent Rp${spent.toLocaleString('id-ID')} of Rp${p.shiftBudget.toLocaleString('id-ID')}.`, { amount: spent }));
      return { runId, spent, entries: out };
    } finally {
      this.busy.fleet = false;
    }
  }

  /**
   * Fair share of the reverse room: split `room` between attendants in
   * proportion to what each holds, never more than an attendant holds, and
   * drop shares below `min`. Exported for unit tests.
   */
  static fairShares(held: Record<string, number>, room: number, min: number): Record<string, number> {
    const total = Object.values(held).reduce((a, b) => a + b, 0);
    const out: Record<string, number> = {};
    if (total <= 0 || room <= 0) return out;
    const pool = Math.min(room, total);
    for (const [who, h] of Object.entries(held)) {
      const share = Math.min(h, Math.floor((pool * h) / total));
      if (share >= min) out[who] = share;
    }
    return out;
  }

  async keeperRun() {
    if (this.busy.keeper) throw new KarcisError('agent_busy', 'The liquidity keeper is already running.', 409);
    this.busy.keeper = true;
    const p = this.keeperPolicy;
    const runId = `keep-${Date.now().toString(36)}`;
    const out = [];
    try {
      const held: Record<string, number> = {};
      const canReceive: Record<string, number> = {};
      for (const a of ATTENDANTS) {
        const ch = await channelBetween(a, 'city').catch(() => undefined);
        if (!ch) {
          out.push(this.log('keeper', runId, 'alert', 'Attendant node or channel not reachable.', { subject: a }));
          continue;
        }
        held[a] = Number(ch.local_balance);
        canReceive[a] = Number(ch.remote_balance);
      }
      const room = (await this.k.reverseRoom('attendant-a')) ?? 0;
      const shares = Agents.fairShares(held, Math.max(0, room - p.reserve), p.minCashout);
      out.push(
        this.log(
          'keeper',
          runId,
          'skip',
          `Attendants hold ${Object.entries(held)
            .map(([a, h]) => `${a} Rp${h.toLocaleString('id-ID')}`)
            .join(', ')}. The city and supervisor can pass back Rp${room.toLocaleString('id-ID')} now; keeping Rp${p.reserve.toLocaleString('id-ID')} free for refunds and redemptions, the rest is split in proportion to holdings.`,
          { amount: room },
        ),
      );
      if (!Object.keys(shares).length) out.push(this.log('keeper', runId, 'skip', `No cash-out this round: every fair share is under Rp${p.minCashout.toLocaleString('id-ID')} (room Rp${room.toLocaleString('id-ID')}).`));
      for (const [a, amount] of Object.entries(shares)) {
        try {
          const r = await this.k.sendToHub(a as Attendant, amount, 'cashout');
          out.push(this.log('keeper', runId, r.status === 'Success' ? 'cashout' : 'failed', r.status === 'Success' ? `Cashed out Rp${amount.toLocaleString('id-ID')} to the hub (bank transfer mocked).` : `Cash-out failed, nothing moved: ${r.error}`, { subject: a, amount, hash: r.hash }));
        } catch (e) {
          out.push(this.log('keeper', runId, 'failed', `Cash-out refused: ${(e as Error).message}`, { subject: a, amount }));
        }
      }
      const perBike = computeSplit(TARIFFS.motorbike, this.k.currentSplit()).attendant;
      for (const [a, r] of Object.entries(canReceive)) {
        const left = Math.floor(r / Math.max(1, perBike));
        if (left < p.minPaymentsLeft) out.push(this.log('keeper', runId, 'alert', `Channel from the city can take only ${left} more motorbike payments: the city should top it up before the morning.`, { subject: a, amount: r }));
      }
      for (const m of ['motorist-1', 'motorist-2'] as const) {
        const chans = await this.k.readyChannels(m, 'hub').catch(() => []);
        const bal = chans.reduce((t, c) => t + Number(c.local_balance), 0);
        if (bal < p.walletLow) out.push(this.log('keeper', runId, 'alert', `Wallet holds Rp${bal.toLocaleString('id-ID')}: a top-up is due (top-up is mocked).`, { subject: m, amount: bal }));
      }
      return { runId, room, shares, entries: out };
    } finally {
      this.busy.keeper = false;
    }
  }

  setKeeperAuto(enabled: boolean) {
    this.keeperAuto = enabled;
    clearInterval(this.keeperTimer);
    this.keeperTimer = enabled ? setInterval(() => void this.keeperRun().catch(() => undefined), KEEPER_INTERVAL_MS) : undefined;
    return { auto: enabled, everyMs: KEEPER_INTERVAL_MS };
  }

  status() {
    return {
      fleet: { wallet: FLEET_WALLET, policy: this.fleetPolicy, busy: Boolean(this.busy.fleet) },
      keeper: { policy: this.keeperPolicy, auto: this.keeperAuto, everyMs: KEEPER_INTERVAL_MS, busy: Boolean(this.busy.keeper) },
      log: this.logEntries(80),
    };
  }

  stop() {
    clearInterval(this.keeperTimer);
  }
}
