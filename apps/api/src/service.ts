/**
 * KARCIS service: scans, payments, receipts, split editor, quota mode, liquidity,
 * cash-out and redemption. Every balance is read from the nodes (list_channels);
 * the database keeps only what happened and when.
 */
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import { computeSplit, cityRate, supervisorRate, type Split, type VehicleClass } from '@karcis/fee-math';
import type { DB } from './db.js';
import { POINTS, pointById, tariffOf } from './catalog.js';
import { nodes, tidrScriptJson } from '../../../scripts/lib.js';
import { channelBetween, client, pubkeyOf, ATTENDANTS, type Attendant } from '../../../scripts/network.js';
import { payInvoice, payerViewOfCityFee, scan as scanRoute, type Scan } from '../../../scripts/pay.js';
import type { NodeRole } from '../../../scripts/roles.js';

export class KarcisError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly http = 400,
  ) {
    super(message);
  }
}

/** Fiber gossip accepts a burst of 10 updates per channel direction, then 1 a minute. */
export const GOSSIP_BURST = 10;
export const GOSSIP_WINDOW_MS = 10 * 60_000;
const STALE_WAIT_MS = 20_000;

export function jakartaDay(t = Date.now()): string {
  return new Date(t + 7 * 3600_000).toISOString().slice(0, 10);
}

type Row = Record<string, unknown>;

export class Karcis extends EventEmitter {
  constructor(public readonly db: DB) {
    super();
    this.setMaxListeners(1000);
    const any = db.prepare('SELECT COUNT(*) AS n FROM splits').get() as { n: number };
    if (!any.n) {
      const now = Date.now();
      db.prepare('INSERT INTO splits (city, attendant, supervisor, effective_at, applied_at, created_at) VALUES (50, 40, 10, ?, ?, ?)').run(now, now, now);
    }
    // A refund cut off by a restart is left claimed. Release it as retryable; the retry checks each leg with the
    // node before sending anything again, so a leg that did go through is not paid twice.
    db.prepare("UPDATE disputes SET status = CASE WHEN resolution_json IS NULL THEN 'open' ELSE 'refund_partial' END WHERE status = 'refunding'").run();
  }

  // ---------- splits ----------

  currentSplit(): Split & { version: number; appliedAt: number } {
    const r = this.db.prepare('SELECT * FROM splits WHERE applied_at IS NOT NULL ORDER BY version DESC LIMIT 1').get() as Row;
    return { version: r.version as number, city: r.city as number, attendant: r.attendant as number, supervisor: r.supervisor as number, appliedAt: r.applied_at as number };
  }

  pendingSplit() {
    return (this.db.prepare('SELECT * FROM splits WHERE applied_at IS NULL ORDER BY version DESC LIMIT 1').get() as Row | undefined) ?? null;
  }

  splitHistory() {
    return this.db.prepare('SELECT * FROM splits ORDER BY version DESC LIMIT 50').all();
  }

  /** Schedule a new regulation split. Refused when it cannot be paid exactly. */
  scheduleSplit(split: Split, effectiveInSec = 0) {
    if (split.city + split.attendant + split.supervisor !== 100)
      throw new KarcisError('split_bad', `The shares add up to ${split.city + split.attendant + split.supervisor}%, not 100%.`);
    for (const t of [2000, 5000]) {
      let r: ReturnType<typeof computeSplit>;
      try {
        r = computeSplit(t, split);
      } catch (e) {
        throw new KarcisError('split_bad', (e as Error).message);
      }
      if (!r.exact) throw new KarcisError('split_not_exact', `${split.city}/${split.attendant}/${split.supervisor} cannot be paid exactly at Rp${t}: ${r.reason}`);
    }
    if (this.pendingSplit()) throw new KarcisError('split_pending', 'a split change is already scheduled');
    this.assertGossipBudget();
    const now = Date.now();
    const at = now + Math.max(0, effectiveInSec) * 1000;
    const res = this.db
      .prepare('INSERT INTO splits (city, attendant, supervisor, effective_at, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(split.city, split.attendant, split.supervisor, at, now);
    this.emit('event', { type: 'split_scheduled', version: Number(res.lastInsertRowid), split, effectiveAt: at });
    return { version: Number(res.lastInsertRowid), effectiveAt: at };
  }

  private recentUpdates(channelId?: string) {
    const since = Date.now() - GOSSIP_WINDOW_MS;
    const q = channelId
      ? this.db.prepare('SELECT COUNT(*) AS n FROM fee_updates WHERE at > ? AND channel_id = ?').get(since, channelId)
      : this.db.prepare('SELECT MAX(c) AS n FROM (SELECT COUNT(*) AS c FROM fee_updates WHERE at > ? GROUP BY channel_id)').get(since);
    return ((q as { n: number | null }).n ?? 0) as number;
  }

  private assertGossipBudget(channelId?: string) {
    if (this.recentUpdates(channelId) >= GOSSIP_BURST) {
      throw new KarcisError(
        'gossip_limit',
        `Fiber spreads at most ${GOSSIP_BURST} fee updates per channel in a burst, then one a minute. Try again in a few minutes.`,
        429,
      );
    }
  }

  private async setRate(from: NodeRole, to: NodeRole, rate: number, reason: string) {
    const ch = await channelBetween(from, to);
    if (!ch) throw new KarcisError('no_channel', `${from} -> ${to} is not open`, 503);
    if (Number(ch.tlc_fee_proportional_millionths) === rate) return false;
    this.assertGossipBudget(ch.channel_id);
    await nodes[from].updateChannel({ channel_id: ch.channel_id, tlc_fee_proportional_millionths: rate });
    this.db.prepare('INSERT INTO fee_updates (channel_id, rate, reason, at) VALUES (?, ?, ?, ?)').run(ch.channel_id, rate, reason, Date.now());
    return true;
  }

  /** City rate on one attendant's channel, given the split and that attendant's quota state. */
  private targetCityRate(att: Attendant, split: Split) {
    const q = this.quota(att);
    return q?.enabled && q.met_at && q.day === jakartaDay() ? 0 : cityRate(split);
  }

  async applyDueSplit() {
    const p = this.pendingSplit();
    if (!p || (p.effective_at as number) > Date.now()) return;
    const split: Split = { city: p.city as number, attendant: p.attendant as number, supervisor: p.supervisor as number };
    await this.setRate('supervisor', 'city', supervisorRate(split), `split v${p.version}`);
    for (const a of ATTENDANTS) await this.setRate('city', a, this.targetCityRate(a, split), `split v${p.version}`);
    const at = Date.now();
    this.db.prepare('UPDATE splits SET applied_at = ? WHERE version = ?').run(at, p.version as number);
    this.emit('event', { type: 'split_applied', version: p.version, split, appliedAt: at });
    void this.trackPropagation(p.version as number, split, at);
  }

  /** Record when each hosted payer's graph first shows the new city fee. */
  private async trackPropagation(version: number, split: Split, appliedAt: number) {
    const out: Record<string, number | null> = {};
    const want = cityRate(split);
    await Promise.all(
      (['motorist-1', 'motorist-2'] as const).map(async (payer) => {
        out[payer] = null;
        for (let i = 0; i < 600; i++) {
          const v = await payerViewOfCityFee(payer, 'attendant-a').catch(() => undefined);
          if (v && v.rate === want) {
            out[payer] = Date.now() - appliedAt;
            break;
          }
          await new Promise((r) => setTimeout(r, 250));
        }
      }),
    );
    this.db.prepare('UPDATE splits SET propagated_json = ? WHERE version = ?').run(JSON.stringify(out), version);
    this.emit('event', { type: 'split_propagated', version, ms: out });
  }

  // ---------- quota ----------

  quota(att: string) {
    return (this.db.prepare('SELECT * FROM quotas WHERE attendant = ?').get(att) as
      | { attendant: string; deposit: number; enabled: number; day: string; collected: number; met_at: number | null }
      | undefined) ?? null;
  }

  async setQuota(att: Attendant, deposit: number, enabled: boolean) {
    if (!ATTENDANTS.includes(att)) throw new KarcisError('bad_attendant', 'unknown attendant');
    if (!Number.isInteger(deposit) || deposit < 0 || deposit > 10_000_000) throw new KarcisError('bad_deposit', 'deposit must be 0 to 10,000,000');
    const day = jakartaDay();
    const cur = this.quota(att);
    const collected = cur && cur.day === day ? cur.collected : 0;
    const met = enabled && collected >= deposit ? Date.now() : null;
    this.db
      .prepare('INSERT INTO quotas (attendant, deposit, enabled, day, collected, met_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(attendant) DO UPDATE SET deposit=excluded.deposit, enabled=excluded.enabled, day=excluded.day, collected=excluded.collected, met_at=excluded.met_at')
      .run(att, deposit, enabled ? 1 : 0, day, collected, met);
    await this.setRate('city', att, this.targetCityRate(att, this.currentSplit()), `quota ${enabled ? 'on' : 'off'}`);
    this.emit('event', { type: 'quota', attendant: att, deposit, enabled, collected });
    return this.quota(att);
  }

  private async afterPaymentQuota(att: Attendant, cityFee: number) {
    const q = this.quota(att);
    if (!q?.enabled) return;
    const day = jakartaDay();
    const collected = (q.day === day ? q.collected : 0) + cityFee;
    const met = !q.met_at && collected >= q.deposit ? Date.now() : q.day === day ? q.met_at : null;
    this.db.prepare('UPDATE quotas SET day = ?, collected = ?, met_at = ? WHERE attendant = ?').run(day, collected, met, att);
    if (met && !q.met_at) {
      await this.setRate('city', att, 0, 'quota met');
      this.emit('event', { type: 'quota_met', attendant: att, collected, deposit: q.deposit });
    }
  }

  /** At Jakarta midnight, every quota starts over and the city fee comes back. */
  async resetQuotasIfNewDay() {
    const day = jakartaDay();
    const rows = this.db.prepare('SELECT * FROM quotas WHERE day != ?').all(day) as { attendant: Attendant }[];
    for (const r of rows) {
      this.db.prepare('UPDATE quotas SET day = ?, collected = 0, met_at = NULL WHERE attendant = ?').run(day, r.attendant);
      await this.setRate('city', r.attendant, cityRate(this.currentSplit()), 'quota day reset');
    }
  }

  // ---------- scan and pay ----------

  async scan(pointId: string, vehicleClass: VehicleClass) {
    const point = pointById(pointId);
    if (!point) throw new KarcisError('bad_point', 'unknown parking point', 404);
    if (vehicleClass !== 'motorbike' && vehicleClass !== 'car') throw new KarcisError('bad_class', 'vehicle class must be motorbike or car');
    if (this.pendingSplit() && (this.pendingSplit()!.effective_at as number) <= Date.now() + 2000) {
      throw new KarcisError('split_updating', 'The city is changing the split right now. Try again in a few seconds.', 409);
    }
    const tariff = tariffOf(vehicleClass);
    const split = this.currentSplit();
    const time = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta' });
    let s: Scan;
    try {
      s = await scanRoute(point.attendant, tariff, `KARCIS ${point.id} ${vehicleClass} ${time}`);
    } catch (e) {
      throw new KarcisError('route_down', `The payment route to this attendant is not available: ${(e as Error).message}`, 503);
    }
    const q = this.quota(point.attendant);
    const quotaMet = Boolean(q?.enabled && q.met_at && q.day === jakartaDay());
    this.db
      .prepare('INSERT INTO scans (hash, point_id, attendant, vehicle_class, tariff, attendant_amount, fees_json, hops_json, split_version, invoice, max_fee_amount, max_fee_rate, quota_met, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(s.paymentHash, point.id, point.attendant, vehicleClass, tariff, s.attendantAmount, JSON.stringify(s.fees), JSON.stringify(s.hops), split.version, s.invoice, s.maxFeeAmount, s.maxFeeRate, quotaMet ? 1 : 0, Date.now(), s.expiresAt);
    return {
      paymentHash: s.paymentHash,
      invoice: s.invoice,
      point,
      vehicleClass,
      tariff,
      shares: { attendant: s.attendantAmount, city: s.fees.city, supervisor: s.fees.supervisor, hub: s.fees.hub },
      rates: Object.fromEntries(s.hops.map((h) => [h.party, h.rate])),
      split,
      quotaMet,
      maxFeeAmount: s.maxFeeAmount,
      maxFeeRate: s.maxFeeRate,
      expiresAt: s.expiresAt,
    };
  }

  private scanRow(hash: string) {
    return this.db.prepare('SELECT * FROM scans WHERE hash = ?').get(hash) as Row | undefined;
  }

  /**
   * Pay a scan from a hosted demo wallet. Before paying, the wallet checks that
   * its own graph shows the city's live fee; if not it waits ("split updating").
   * `force` skips that check, which is how the stale-fee guard is demonstrated.
   */
  async payHosted(hash: string, payer: 'motorist-1' | 'motorist-2', opts: { force?: boolean; maxFeeAmount?: number } = {}) {
    const row = this.scanRow(hash);
    if (!row) throw new KarcisError('unknown_scan', 'scan not found; scan the QR again', 404);
    if ((row.expires_at as number) < Date.now()) throw new KarcisError('invoice_expired', 'This ticket expired. Scan the QR again.', 410);
    const existing = this.payment(hash);
    if (existing && existing.status !== 'Refused' && existing.status !== 'Failed') {
      throw new KarcisError('duplicate', existing.status === 'Success' ? 'Already paid.' : 'This payment is already in progress.', 409);
    }
    const att = row.attendant as Attendant;
    const hops = JSON.parse(row.hops_json as string) as Scan['hops'];
    const liveCity = hops[2]!.rate;
    if (!opts.force) {
      const end = Date.now() + STALE_WAIT_MS;
      for (;;) {
        const view = await payerViewOfCityFee(payer, att).catch(() => undefined);
        if (view?.rate === liveCity) break;
        if (Date.now() > end) throw new KarcisError('split_updating', 'The new split has not reached this wallet yet. Try again in a moment.', 409);
        this.emit('event', { type: 'split_updating', hash });
        await new Promise((r) => setTimeout(r, 300));
      }
    }
    const s: Scan = {
      attendant: att,
      tariff: row.tariff as number,
      hops,
      attendantAmount: row.attendant_amount as number,
      fees: JSON.parse(row.fees_json as string),
      maxFeeAmount: row.max_fee_amount as number,
      maxFeeRate: row.max_fee_rate as number,
      invoice: row.invoice as string,
      paymentHash: hash,
      expiresAt: row.expires_at as number,
    };
    const now = Date.now();
    this.db
      .prepare("INSERT INTO payments (hash, payer, status, started_at, updated_at) VALUES (?, ?, 'Pending', ?, ?) ON CONFLICT(hash) DO UPDATE SET status='Pending', error=NULL, started_at=excluded.started_at, updated_at=excluded.updated_at")
      .run(hash, payer, now, now);
    this.emit('event', { type: 'payment_pending', hash, pointId: row.point_id, attendant: att });
    const r = await payInvoice(payer, s, { maxFeeAmount: opts.maxFeeAmount });
    this.db
      .prepare('UPDATE payments SET status = ?, error = ?, started_at = ?, paid_at = ?, scan_to_paid_ms = ?, deltas_json = ?, exact = ?, route_json = ?, updated_at = ? WHERE hash = ?')
      .run(r.status, r.error ?? null, r.startedAt, r.paidAt ?? null, r.scanToPaidMs ?? null, r.deltas ? JSON.stringify(r.deltas) : null, r.exact === undefined ? null : r.exact ? 1 : 0, r.route ? JSON.stringify(r.route) : null, Date.now(), hash);
    if (r.ok) {
      const sv = row.split_version as number;
      this.db.prepare('UPDATE splits SET first_payment_hash = ?, first_payment_at = ? WHERE version = ? AND first_payment_hash IS NULL').run(hash, r.paidAt ?? Date.now(), sv);
      await this.afterPaymentQuota(att, s.fees.city).catch((e) => console.error('quota', e));
    } else {
      await nodes[att].cancelInvoice(hash).catch(() => undefined);
    }
    const receipt = this.receipt(hash);
    this.emit('event', { type: r.ok ? 'payment' : 'payment_failed', receipt });
    return { ...r, receipt, humanError: r.ok ? undefined : await this.explainFailure(r.error ?? r.status, payer as NodeRole, att as NodeRole, s.tariff, s.attendantAmount) };
  }

  /**
   * Fiber reports a liquidity failure the same way whichever channel ran short. Look at the two channels a motorist
   * or a city can act on, so the message says who should do what.
   */
  async explainFailure(error: string, payer: NodeRole, att: NodeRole, tariff: number, attendantAmount: number): Promise<string> {
    const plain = explain(error);
    if (!plain.startsWith('A channel on the route')) return plain;
    try {
      const own = await this.readyChannels(payer, 'hub');
      if (Math.max(0, ...own.map((c) => Number(c.local_balance))) < tariff) return 'Your prepaid balance is too low for this tariff. Nothing was charged. Top up first.';
      const toAtt = await channelBetween('city', att);
      if (toAtt && Number(toAtt.local_balance) < attendantAmount) return "The city's channel to this attendant is full for now. Nothing was charged. The city tops it up, or the attendant cashes out.";
    } catch {
      /* fall back to the general message */
    }
    return plain;
  }

  payment(hash: string) {
    return this.db.prepare('SELECT * FROM payments WHERE hash = ?').get(hash) as Row | undefined;
  }

  /** Reconcile a payment still marked Pending (tab closed, server restart) from get_payment. */
  async reconcile(hash: string) {
    const p = this.payment(hash);
    if (!p || p.status !== 'Pending') return this.receipt(hash);
    const live = await nodes[p.payer as NodeRole].getPayment(hash).catch(() => undefined);
    if (live && (live.status === 'Success' || live.status === 'Failed')) {
      this.db.prepare('UPDATE payments SET status = ?, error = ?, updated_at = ? WHERE hash = ?').run(live.status, live.failed_error ?? null, Date.now(), hash);
    }
    return this.receipt(hash);
  }

  // ---------- receipts ----------

  receipt(hash: string) {
    const r = this.db
      .prepare('SELECT s.*, p.payer, p.status, p.error, p.started_at, p.paid_at, p.scan_to_paid_ms, p.deltas_json, p.exact, p.route_json, d.status AS dispute_status FROM scans s LEFT JOIN payments p ON p.hash = s.hash LEFT JOIN disputes d ON d.payment_hash = s.hash WHERE s.hash = ?')
      .get(hash) as Row | undefined;
    return r ? shapeReceipt(r) : null;
  }

  receipts(limit = 100, filter: { attendant?: string; since?: number } = {}) {
    const rows = this.db
      .prepare(
        `SELECT s.*, p.payer, p.status, p.error, p.started_at, p.paid_at, p.scan_to_paid_ms, p.deltas_json, p.exact, p.route_json, d.status AS dispute_status
         FROM scans s JOIN payments p ON p.hash = s.hash LEFT JOIN disputes d ON d.payment_hash = s.hash
         WHERE (? IS NULL OR s.attendant = ?) AND (? IS NULL OR p.started_at >= ?)
         ORDER BY p.started_at DESC LIMIT ?`,
      )
      .all(filter.attendant ?? null, filter.attendant ?? null, filter.since ?? null, filter.since ?? null, limit) as Row[];
    return rows.map(shapeReceipt);
  }

  /** Number of successful payments so far (the ticket serial shown on the site). */
  paidCount(): number {
    return (this.db.prepare(`SELECT COUNT(*) AS n FROM payments WHERE status = 'Success'`).get() as { n: number }).n;
  }

  /**
   * The city's audit ledger: every payment (paid or failed), every cash-out and redemption, and every regulation change,
   * in time order, with Surabaya (WIB) and UTC times. `from` and `to` are WIB days (YYYY-MM-DD), both inclusive.
   */
  auditCsv(from?: string, to?: string): string {
    const lo = from ? Date.parse(`${from}T00:00:00+07:00`) : 0;
    const hi = to ? Date.parse(`${to}T00:00:00+07:00`) + 86_400_000 : Infinity;
    const inRange = (t: number | null | undefined) => (t ?? 0) >= lo && (t ?? 0) < hi;
    const wibTime = (t: number) => new Date(t + 7 * 3_600_000).toISOString().replace('T', ' ').slice(0, 19);
    const cell = (v: unknown) => {
      const x = v === null || v === undefined ? '' : String(v);
      return /[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x;
    };
    type Line = { t: number; cols: unknown[] };
    const lines: Line[] = [];
    for (const r of this.receipts(100_000)) {
      if (r.status === 'Scanned' || !inRange(r.startedAt)) continue;
      const ok = r.status === 'Success';
      lines.push({
        t: r.startedAt ?? 0,
        cols: [ok ? 'payment' : 'payment_failed', r.paymentHash, r.pointId, r.attendant, r.vehicleClass, r.tariff, ok ? r.shares.attendant : 0, ok ? r.shares.city : 0, ok ? r.shares.supervisor : 0, `v${r.splitVersion}`, r.status, r.quotaMet ? 1 : 0, r.scanToPaidMs ?? '', ok ? (r.exact ? 1 : 0) : '', r.error ?? ''],
      });
    }
    for (const x of this.db.prepare('SELECT * FROM transfers ORDER BY created_at').all() as Row[]) {
      const t = x.created_at as number;
      if (!inRange(t)) continue;
      lines.push({ t, cols: [x.kind, x.hash, '', x.from_role, '', x.amount, '', '', '', '', x.status, '', '', '', x.kind === 'advance' ? 'hub to supervisor over Fiber at fee 0: float for the return route' : 'to hub over Fiber at fee 0; bank leg mocked'] });
    }
    for (const x of this.db.prepare('SELECT * FROM splits ORDER BY version').all() as Row[]) {
      const t = (x.applied_at as number | null) ?? (x.effective_at as number);
      if (!inRange(t)) continue;
      lines.push({ t, cols: ['split_change', `v${x.version}`, '', '', '', '', x.attendant, x.city, x.supervisor, `v${x.version}`, x.applied_at ? 'applied' : 'scheduled', '', '', '', 'share columns are percentages; set from the city console'] });
    }
    for (const x of this.db.prepare('SELECT * FROM topups ORDER BY created_at').all() as Row[]) {
      const t = x.created_at as number;
      if (!inRange(t)) continue;
      lines.push({ t, cols: ['topup_simulated', `topup:${x.id}`, '', x.motorist, '', x.amount, '', '', '', '', x.status, '', '', '', 'QRIS top-up simulated; no money moved'] });
    }
    for (const x of this.db.prepare('SELECT * FROM disputes ORDER BY created_at').all() as Row[]) {
      const t = (x.resolved_at as number | null) ?? (x.created_at as number);
      if (!inRange(t)) continue;
      lines.push({ t, cols: ['dispute', x.payment_hash, '', '', '', '', '', '', '', '', x.status, '', '', '', `reason ${x.reason}${x.note ? ': ' + String(x.note) : ''}` ] });
    }
    lines.sort((a, b) => a.t - b.t);
    const head = 'time_wib,time_utc,record,ref,point,attendant,vehicle,amount,attendant_share,city_share,supervisor_share,split,status,quota_met,scan_to_paid_ms,exact,note';
    return [head, ...lines.map((l) => [wibTime(l.t), new Date(l.t).toISOString(), ...l.cols].map(cell).join(','))].join('\n');
  }

  /** Paid takings per WIB day and point, for the city's reports. */
  dailySummaryCsv(from?: string, to?: string): string {
    const lo = from ? Date.parse(`${from}T00:00:00+07:00`) : 0;
    const hi = to ? Date.parse(`${to}T00:00:00+07:00`) + 86_400_000 : Infinity;
    const by = new Map<string, { day: string; point: string; payments: number; motorbikes: number; cars: number; takings: number; attendant: number; city: number; supervisor: number; failed: number; refunded: number }>();
    for (const r of this.receipts(100_000)) {
      const t = r.startedAt ?? 0;
      if (r.status === 'Scanned' || t < lo || t >= hi) continue;
      const day = new Date(t + 7 * 3_600_000).toISOString().slice(0, 10);
      const k = `${day} ${r.pointId}`;
      const e = by.get(k) ?? { day, point: r.pointId, payments: 0, motorbikes: 0, cars: 0, takings: 0, attendant: 0, city: 0, supervisor: 0, failed: 0, refunded: 0 };
      if (r.status === 'Success' && r.refunded) e.refunded++;
      else if (r.status === 'Success') {
        e.payments++;
        if (r.vehicleClass === 'car') e.cars++;
        else e.motorbikes++;
        e.takings += r.tariff;
        e.attendant += Number(r.shares.attendant);
        e.city += Number(r.shares.city);
        e.supervisor += Number(r.shares.supervisor);
      } else e.failed++;
      by.set(k, e);
    }
    const rows = [...by.values()].sort((a, b) => a.day.localeCompare(b.day) || a.point.localeCompare(b.point));
    return ['day_wib,point,payments,motorbikes,cars,takings,attendant_share,city_share,supervisor_share,failed_attempts,refunded', ...rows.map((e) => Object.values(e).join(','))].join('\n');
  }

  /**
   * Income statement for one attendant: paid takings per Jakarta day, with a digest over the payment hashes so a
   * lender can check the list has not been edited (sha256 of the hashes, oldest first, one per line).
   */
  statement(att: Attendant, days = 30) {
    const since = this.todayStart() - (days - 1) * 86_400_000;
    const all = this.receipts(100_000, { attendant: att, since }).filter((r) => r.status === 'Success');
    const refunded = all.filter((r) => r.refunded).sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0));
    const rows = all
      .filter((r) => !r.refunded)
      .sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0));
    const dayOf = (t: number) => new Date(t + 7 * 3_600_000).toISOString().slice(0, 10);
    const byDay = new Map<string, { day: string; payments: number; earned: number; motorbikes: number; cars: number }>();
    for (const r of rows) {
      const d = dayOf(r.startedAt ?? 0);
      const e = byDay.get(d) ?? { day: d, payments: 0, earned: 0, motorbikes: 0, cars: 0 };
      e.payments++;
      e.earned += Number(r.shares.attendant);
      if (r.vehicleClass === 'car') e.cars++;
      else e.motorbikes++;
      byDay.set(d, e);
    }
    const hashes = rows.map((r) => r.paymentHash);
    const point = POINTS.find((p) => p.attendant === att);
    return {
      attendant: att,
      name: point?.attendantName ?? att,
      point: point ? `${point.id} ${point.street}` : null,
      from: dayOf(since),
      to: dayOf(Date.now()),
      days: [...byDay.values()],
      total: { payments: rows.length, earned: rows.reduce((a, r) => a + Number(r.shares.attendant), 0), activeDays: byDay.size },
      payments: rows.map((r) => ({ at: new Date(r.startedAt ?? 0).toISOString(), paymentHash: r.paymentHash, vehicle: r.vehicleClass, share: Number(r.shares.attendant) })),
      digest: createHash('sha256').update(hashes.join('\n')).digest('hex'),
      digestRule: 'sha256 of the payment hashes, oldest first, joined with a newline',
      /** Paid, then refunded after a motorist's report: left out of the totals and the digest. */
      refunded: refunded.map((r) => ({ at: new Date(r.startedAt ?? 0).toISOString(), paymentHash: r.paymentHash, share: Number(r.shares.attendant) })),
    };
  }

  statementCsv(att: Attendant, days = 30): string {
    const st = this.statement(att, days);
    return [
      `# KARCIS income statement, ${st.name} (${st.attendant}), ${st.point ?? ''}, ${st.from} to ${st.to}, tIDR test token`,
      `# ${st.total.payments} payments, ${st.total.earned} earned, digest ${st.digest} (${st.digestRule})`,
      'time_utc,payment_hash,vehicle,attendant_share',
      ...st.payments.map((p) => [p.at, p.paymentHash, p.vehicle, p.share].join(',')),
      ...st.refunded.map((p) => `# refunded, not counted: ${p.at} ${p.paymentHash} ${p.share}`),
    ].join('\n');
  }

  // ---------- nodes, balances, liquidity ----------

  async nodeDirectory() {
    const roles: NodeRole[] = ['hub', 'supervisor', 'city', 'attendant-a', 'attendant-b', 'attendant-c', 'motorist-1', 'motorist-2'];
    return Promise.all(
      roles.map(async (r) => {
        try {
          return { role: r, pubkey: await pubkeyOf(r), online: true };
        } catch {
          return { role: r, pubkey: null, online: false };
        }
      }),
    );
  }

  async channelsOf(role: NodeRole) {
    const { channels } = await nodes[role].listChannels();
    return Promise.all(
      channels.map(async (c) => ({
        channelId: c.channel_id,
        outpoint: c.channel_outpoint,
        peer: c.pubkey,
        peerRole: await roleOf(c.pubkey),
        state: c.state.state_name,
        public: c.is_public,
        oneWay: c.is_one_way,
        local: Number(c.local_balance),
        remote: Number(c.remote_balance),
        feeRate: Number(c.tlc_fee_proportional_millionths),
        pendingTlcs: c.pending_tlcs.length,
      })),
    );
  }

  async liquidity() {
    const roles: NodeRole[] = ['hub', 'supervisor', 'city', 'attendant-a', 'attendant-b', 'attendant-c', 'motorist-1', 'motorist-2'];
    const out = [];
    for (const r of roles) {
      try {
        for (const c of await this.channelsOf(r)) {
          if (c.state !== 'ChannelReady') continue;
          // Only the forward (paying) direction needs watching on the route.
          const forward = ['hub>supervisor', 'supervisor>city', 'city>attendant-a', 'city>attendant-b', 'city>attendant-c', 'motorist-1>hub', 'motorist-2>hub'].includes(`${r}>${c.peerRole}`);
          if (!forward) continue;
          const cap = c.local + c.remote;
          const level = c.local < 20_000 ? 'empty' : c.local < cap * 0.15 ? 'low' : 'ok';
          out.push({ from: r, to: c.peerRole, local: c.local, remote: c.remote, capacity: cap, level, outpoint: c.outpoint, feeRate: c.feeRate, pendingTlcs: c.pendingTlcs });
        }
      } catch {
        out.push({ from: r, to: null, local: 0, remote: 0, capacity: 0, level: 'offline', outpoint: null, feeRate: null, pendingTlcs: 0 });
      }
    }
    return out;
  }

  /**
   * Move tIDR back towards the hub: attendant cash-out (attendant -> city ->
   * supervisor -> hub) or city/supervisor redemption. Every reverse hop charges 0.
   * The bank transfer that would follow is mocked.
   */
  async sendToHub(from: NodeRole, amount: number, kind: 'cashout' | 'redeem' | 'refund', ref?: string) {
    if (!Number.isInteger(amount) || amount <= 0) throw new KarcisError('bad_amount', 'amount must be a positive whole number');
    const room = await this.reverseRoom(from);
    if (room !== null && amount > room) {
      throw new KarcisError(
        'no_room',
        `The nodes between you and the hub can pass on at most Rp${room.toLocaleString('id-ID')} right now. Cash out up to that; the room grows with every parking payment.`,
        409,
      );
    }
    const udt = await tidrScriptJson();
    const inv = await nodes.hub.newInvoice({ amount, currency: 'Fibt', udt_type_script: udt, description: `KARCIS ${kind} ${from}`, expiry: 600 });
    const hash = inv.invoice.data.payment_hash;
    this.db.prepare("INSERT INTO transfers (hash, kind, from_role, amount, status, created_at, ref) VALUES (?, ?, ?, ?, 'Pending', ?, ?)").run(hash, kind, from, amount, Date.now(), ref ?? null);
    try {
      await nodes[from].sendPayment({ invoice: inv.invoice_address, udt_type_script: udt, max_fee_amount: 0, max_fee_rate: 0, timeout: 60 });
      const p = await nodes[from].waitPayment(hash, { timeoutMs: 90_000 });
      this.db.prepare('UPDATE transfers SET status = ?, error = ?, done_at = ? WHERE hash = ?').run(p.status, p.failed_error ?? null, Date.now(), hash);
      this.emit('event', { type: kind, from, amount, status: p.status });
      return { hash, status: p.status, error: p.failed_error ?? undefined, bank: { mocked: true, note: `Rp${amount.toLocaleString('id-ID')} would now be sent by bank transfer (simulated).` } };
    } catch (e) {
      this.db.prepare("UPDATE transfers SET status = 'Failed', error = ?, done_at = ? WHERE hash = ?").run((e as Error).message, Date.now(), hash);
      throw new KarcisError('transfer_failed', explain((e as Error).message), 502);
    }
  }

  // ---------- disputes ----------

  /** A motorist reports a problem with one paid payment. One report per payment. */
  openDispute(paymentHash: string, reason: string, note?: string) {
    const r = this.receipt(paymentHash);
    if (!r) throw new KarcisError('not_found', 'receipt not found', 404);
    if (r.status !== 'Success') throw new KarcisError('not_paid', 'Only a paid payment can be disputed. Nothing was charged for this one.', 409);
    const existing = this.dispute(paymentHash);
    if (existing) return existing;
    this.db.prepare("INSERT INTO disputes (payment_hash, reason, note, status, created_at) VALUES (?, ?, ?, 'open', ?)").run(paymentHash, reason, note ?? null, Date.now());
    const d = this.dispute(paymentHash)!;
    this.emit('event', { type: 'dispute', id: d.id, status: 'open' });
    return d;
  }

  dispute(paymentHash: string) {
    const row = this.db.prepare('SELECT * FROM disputes WHERE payment_hash = ?').get(paymentHash) as Row | undefined;
    return row ? shapeDispute(row) : null;
  }

  disputes(limit = 50) {
    return (this.db.prepare('SELECT * FROM disputes ORDER BY created_at DESC LIMIT ?').all(limit) as Row[]).map((row) => {
      const d = shapeDispute(row);
      return { ...d, receipt: this.receipt(d.paymentHash) };
    });
  }

  /**
   * The city decides. A refund sends each party's share back to the hub as real Fiber payments at fee 0 (the reverse
   * direction of the same channels); the bank's transfer to the motorist after that is simulated.
   */
  async resolveDispute(id: number, action: 'refund' | 'reject') {
    const row = this.db.prepare('SELECT * FROM disputes WHERE id = ?').get(id) as Row | undefined;
    if (!row) throw new KarcisError('not_found', 'dispute not found', 404);
    const d = shapeDispute(row);
    // An open report can be decided; a partly refunded one can only be retried as a refund.
    if (d.status !== 'open' && !(d.status === 'refund_partial' && action === 'refund')) return d;
    // Claim the report before any money moves, so two clicks (or two tabs) cannot refund it twice.
    const claimed = this.db.prepare("UPDATE disputes SET status = 'refunding' WHERE id = ? AND status = ?").run(id, d.status);
    if (Number(claimed.changes) !== 1) return shapeDispute(this.db.prepare('SELECT * FROM disputes WHERE id = ?').get(id) as Row);
    try {
      if (action === 'reject') {
        this.db.prepare("UPDATE disputes SET status = 'rejected', resolved_at = ?, resolution_json = ? WHERE id = ?").run(Date.now(), JSON.stringify({ action }), id);
      } else {
        const r = this.receipt(d.paymentHash)!;
        const before = await this.refundLegs(id);
        if (before.some((l) => l.status !== 'Success' && l.status !== 'Failed')) {
          this.db.prepare('UPDATE disputes SET status = ? WHERE id = ?').run(d.status, id);
          throw new KarcisError('in_flight', 'A refund payment for this report is still in flight. Wait a minute, then try again; nothing will be sent twice.', 409);
        }
        const parts: [NodeRole, number][] = [
          [r.attendant as NodeRole, Number(r.shares.attendant)],
          ['city', Number(r.shares.city)],
          ['supervisor', Number(r.shares.supervisor)],
        ];
        const todo = parts.filter(([from, amount]) => amount > 0 && !before.some((l) => l.from === from && l.status === 'Success'));
        // Every leg crosses the supervisor's channel to the hub; check the whole refund fits before sending any of it.
        const need = todo.reduce((t, [, a]) => t + a, 0);
        const room = await this.reverseRoom(r.attendant as NodeRole);
        if (room !== null && need > room) {
          this.db.prepare('UPDATE disputes SET status = ? WHERE id = ?').run(d.status, id);
          throw new KarcisError(
            'no_room',
            `The return route can pass back only Rp${room.toLocaleString('id-ID')} right now and this refund needs Rp${need.toLocaleString('id-ID')}. Nothing was sent and the report stays as it was. The operator can advance float to the return route, or try again after more parking payments.`,
            409,
          );
        }
        const legs: Leg[] = before.filter((l) => l.status === 'Success');
        for (const [from, amount] of todo) {
          try {
            const x = await this.sendToHub(from, amount, 'refund', `dispute:${id}`);
            legs.push({ from, amount, status: x.status, hash: x.hash, error: x.error });
          } catch (e) {
            legs.push({ from, amount, status: 'Failed', error: (e as Error).message });
          }
        }
        const done = parts.every(([from, amount]) => amount <= 0 || legs.some((l) => l.from === from && l.status === 'Success'));
        this.db
          .prepare('UPDATE disputes SET status = ?, resolved_at = ?, resolution_json = ? WHERE id = ?')
          .run(
            done ? 'refunded' : 'refund_partial',
            Date.now(),
            JSON.stringify({ action, legs, bank: { mocked: true, amount: r.tariff, to: r.payer, status: done ? 'sent (simulated)' : 'waits until every share is back' } }),
            id,
          );
      }
    } catch (e) {
      // Never leave a report stuck in 'refunding'.
      this.db.prepare("UPDATE disputes SET status = ? WHERE id = ? AND status = 'refunding'").run(d.status, id);
      throw e;
    }
    const out = shapeDispute(this.db.prepare('SELECT * FROM disputes WHERE id = ?').get(id) as Row);
    this.emit('event', { type: 'dispute', id, status: out.status });
    return out;
  }

  /**
   * The refund legs already sent for a report, read from the transfers ledger. A leg whose wait timed out is checked
   * with the sending node, so a payment that did complete counts as done and is never sent twice.
   */
  async refundLegs(id: number): Promise<Leg[]> {
    const rows = this.db.prepare("SELECT * FROM transfers WHERE kind = 'refund' AND ref = ? ORDER BY created_at").all(`dispute:${id}`) as Row[];
    const out: Leg[] = [];
    for (const x of rows) {
      let status = x.status as string;
      if (status !== 'Success') {
        try {
          const p = await nodes[x.from_role as NodeRole].getPayment(x.hash as string);
          if (p.status !== status) {
            status = p.status;
            this.db.prepare('UPDATE transfers SET status = ?, done_at = ? WHERE hash = ?').run(status, Date.now(), x.hash as string);
          }
        } catch {
          /* node unknown or unreachable: keep the stored status */
        }
      }
      out.push({ from: x.from_role as NodeRole, amount: x.amount as number, status, hash: x.hash as string });
    }
    return out;
  }

  /**
   * The bank (hub) advances float to the supervisor over their channel, so the return route can carry cash-outs and
   * refunds before enough parking payments have flowed forward. A real Fiber payment at fee 0, recorded as an advance.
   */
  async advanceFloat(amount: number) {
    if (!Number.isInteger(amount) || amount <= 0 || amount > 500_000) throw new KarcisError('bad_amount', 'Advance between Rp1 and Rp500.000.');
    const udt = await tidrScriptJson();
    const inv = await nodes.supervisor.newInvoice({ amount, currency: 'Fibt', udt_type_script: udt, description: 'KARCIS float advance to the return route', expiry: 600 });
    const hash = inv.invoice.data.payment_hash;
    this.db.prepare("INSERT INTO transfers (hash, kind, from_role, amount, status, created_at) VALUES (?, 'advance', 'hub', ?, 'Pending', ?)").run(hash, amount, Date.now());
    try {
      await nodes.hub.sendPayment({ invoice: inv.invoice_address, udt_type_script: udt, max_fee_amount: 0, max_fee_rate: 0, timeout: 60 });
      const p = await nodes.hub.waitPayment(hash, { timeoutMs: 90_000 });
      this.db.prepare('UPDATE transfers SET status = ?, error = ?, done_at = ? WHERE hash = ?').run(p.status, p.failed_error ?? null, Date.now(), hash);
      this.emit('event', { type: 'advance', amount, status: p.status });
      // The supervisor's node settles the payment a moment after the hub sees it done; read the room after that.
      await new Promise((r) => setTimeout(r, 1500));
      return { hash, status: p.status, error: p.failed_error ?? undefined, cashOutRoom: await this.reverseRoom('attendant-a') };
    } catch (e) {
      this.db.prepare("UPDATE transfers SET status = 'Failed', error = ?, done_at = ? WHERE hash = ?").run((e as Error).message, Date.now(), hash);
      throw new KarcisError('transfer_failed', explain((e as Error).message), 502);
    }
  }

  /** Reports against this attendant's payments, newest first, so they can see them and answer before the city decides. */
  disputesFor(att: Attendant) {
    return (
      this.db
        .prepare('SELECT d.* FROM disputes d JOIN scans s ON s.hash = d.payment_hash WHERE s.attendant = ? ORDER BY d.created_at DESC LIMIT 20')
        .all(att) as Row[]
    ).map((row) => ({ ...shapeDispute(row), receipt: this.receipt(row.payment_hash as string) }));
  }

  /** The attendant's side of a report. One answer, while the report is still open. */
  replyDispute(id: number, att: Attendant, reply: string) {
    const row = this.db.prepare('SELECT d.*, s.attendant FROM disputes d JOIN scans s ON s.hash = d.payment_hash WHERE d.id = ?').get(id) as Row | undefined;
    if (!row) throw new KarcisError('not_found', 'dispute not found', 404);
    if (row.attendant !== att) throw new KarcisError('forbidden', 'This report is about another attendant.', 403);
    if (row.status !== 'open') throw new KarcisError('closed', 'The city has already decided this report.', 409);
    if (row.attendant_reply) throw new KarcisError('duplicate', 'You have already answered this report.', 409);
    this.db.prepare('UPDATE disputes SET attendant_reply = ?, replied_at = ? WHERE id = ?').run(reply, Date.now(), id);
    this.emit('event', { type: 'dispute', id, status: 'open' });
    return shapeDispute(this.db.prepare('SELECT * FROM disputes WHERE id = ?').get(id) as Row);
  }

  /** Every ready channel from one node to another (a motorist may have topped up more than once). */
  async readyChannels(from: NodeRole, to: NodeRole) {
    const pk = await pubkeyOf(to);
    const { channels } = await client(from).listChannels({ pubkey: pk });
    return channels.filter((c) => c.state.state_name === 'ChannelReady');
  }

  /**
   * A motorist's QRIS top-up, simulated: no payment provider is connected and no money moves. It is recorded so the
   * bank's queue and the audit ledger show what a real top-up would ask the bank to fund into the prepaid channel.
   */
  simulateTopUp(motorist: 'motorist-1' | 'motorist-2', amount: number) {
    if (![20_000, 50_000, 100_000].includes(amount)) throw new KarcisError('bad_amount', 'Top up Rp20.000, Rp50.000 or Rp100.000.');
    const at = Date.now();
    const r = this.db.prepare("INSERT INTO topups (motorist, amount, status, created_at) VALUES (?, ?, 'simulated', ?)").run(motorist, amount, at);
    this.emit('event', { type: 'topup', motorist, amount });
    return {
      id: Number(r.lastInsertRowid),
      motorist,
      amount,
      status: 'simulated',
      at,
      note: 'Simulated: no QRIS provider is connected and no money moved. In a pilot the bank would receive this QRIS payment and fund the same amount of tIDR into your prepaid Fiber channel.',
    };
  }

  topups(limit = 20) {
    return this.db.prepare('SELECT * FROM topups ORDER BY created_at DESC LIMIT ?').all(limit);
  }

  /** What the reverse hops (city -> supervisor -> hub) can still forward for a transfer from `from`. */
  async reverseRoom(from: NodeRole): Promise<number | null> {
    try {
      const hops: [NodeRole, NodeRole][] = from === 'supervisor' ? [] : from === 'city' ? [['supervisor', 'hub']] : [['city', 'supervisor'], ['supervisor', 'hub']];
      let room = Infinity;
      for (const [a, b] of hops) room = Math.min(room, Number((await channelBetween(a, b))?.local_balance ?? 0n));
      return Number.isFinite(room) ? room : null;
    } catch {
      return null;
    }
  }

  transfers(limit = 50) {
    return this.db.prepare('SELECT * FROM transfers ORDER BY created_at DESC LIMIT ?').all(limit);
  }

  // ---------- role views ----------

  todayStart() {
    const day = jakartaDay();
    return Date.parse(`${day}T00:00:00+07:00`);
  }

  async attendantView(att: Attendant) {
    const point = POINTS.find((p) => p.attendant === att)!;
    const paid = this.receipts(500, { attendant: att, since: this.todayStart() }).filter((r) => r.status === 'Success');
    const today = paid.filter((r) => !r.refunded);
    let online = true;
    let held = 0;
    try {
      const ch = await channelBetween(att, 'city');
      held = ch ? Number(ch.local_balance) : 0;
    } catch {
      online = false;
    }
    return {
      point,
      online,
      heldOnNode: held,
      cashOutRoom: await this.reverseRoom(att),
      today: { count: today.length, total: today.reduce((s, r) => s + r.shares.attendant, 0), refunded: paid.length - today.length },
      payments: paid.slice(0, 50),
      disputes: this.disputesFor(att),
      quota: this.quota(att),
      split: this.currentSplit(),
    };
  }

  /** The supervisor's day, today by default; `day` is a WIB date (YYYY-MM-DD) to look back at an earlier one. */
  async supervisorView(day?: string) {
    const start = day ? Date.parse(`${day}T00:00:00+07:00`) : this.todayStart();
    const end = start + 86_400_000;
    const today = this.receipts(5000, { since: start }).filter((r) => r.status === 'Success' && !r.refunded && (r.startedAt ?? 0) < end);
    const open = this.disputes(500).filter((d) => d.status === 'open');
    const per = await Promise.all(
      POINTS.map(async (p) => {
        const rs = today.filter((r) => r.pointId === p.id);
        const online = await channelBetween(p.attendant, 'city').then(
          () => true,
          () => false,
        );
        return {
          point: p,
          count: rs.length,
          motorbikes: rs.filter((r) => r.vehicleClass === 'motorbike').length,
          cars: rs.filter((r) => r.vehicleClass === 'car').length,
          share: rs.reduce((s, r) => s + r.shares.supervisor, 0),
          lastPaidAt: rs.reduce<number | null>((m, r) => Math.max(m ?? 0, r.paidAt ?? r.startedAt ?? 0) || m, null),
          online,
          openComplaints: open.filter((d) => d.receipt?.pointId === p.id).length,
        };
      }),
    );
    const ch = await channelBetween('supervisor', 'hub').catch(() => undefined);
    return {
      day: new Date(start + 7 * 3_600_000).toISOString().slice(0, 10),
      isToday: start === this.todayStart(),
      perPoint: per,
      total: per.reduce((s, x) => s + x.share, 0),
      heldOnNode: ch ? Number(ch.local_balance) : null,
      recent: today.slice(0, 30),
    };
  }

  async cityView() {
    const today = this.receipts(5000, { since: this.todayStart() }).filter((r) => r.status === 'Success' && !r.refunded);
    const per = POINTS.map((p) => {
      const rs = today.filter((r) => r.pointId === p.id);
      return {
        point: p,
        count: rs.length,
        takings: rs.reduce((s, r) => s + r.tariff, 0),
        city: rs.reduce((s, r) => s + r.shares.city, 0),
        attendant: rs.reduce((s, r) => s + r.shares.attendant, 0),
        quota: this.quota(p.attendant),
      };
    });
    const ch = await channelBetween('city', 'supervisor').catch(() => undefined);
    return {
      split: this.currentSplit(),
      pending: this.pendingSplit(),
      history: this.splitHistory(),
      perPoint: per,
      total: per.reduce((s, x) => s + x.city, 0),
      heldOnNode: ch ? Number(ch.local_balance) : null,
      liquidity: await this.liquidity(),
      gossip: { burst: GOSSIP_BURST, windowMin: GOSSIP_WINDOW_MS / 60_000, used: this.recentUpdates() },
    };
  }

  async motoristView(m: 'motorist-1' | 'motorist-2') {
    const chans = await this.readyChannels(m, 'hub').catch(() => null);
    const ch = chans?.slice().sort((a, b) => Number(b.local_balance - a.local_balance))[0];
    const recent = (this.db.prepare('SELECT hash FROM payments WHERE payer = ? ORDER BY started_at DESC LIMIT 20').all(m) as { hash: string }[])
      .map((r) => this.receipt(r.hash))
      .filter(Boolean);
    return {
      persona: m,
      /** Spendable across every prepaid channel to the hub; one payment can use at most the largest one. */
      balance: chans ? chans.reduce((a, c) => a + Number(c.local_balance), 0) : null,
      largestPayment: ch ? Number(ch.local_balance) : null,
      channels: chans?.length ?? 0,
      prepaidChannel: ch ? { outpoint: ch.channel_outpoint, oneWay: ch.is_one_way, capacity: Number(ch.local_balance + ch.remote_balance) } : null,
      recent,
    };
  }

  async operatorView() {
    return { nodes: await this.nodeDirectory(), liquidity: await this.liquidity(), transfers: this.transfers(), cashOutRoom: await this.reverseRoom('attendant-a'), topups: this.topups() };
  }

  async tick() {
    await this.applyDueSplit().catch((e) => console.error('split', e));
    await this.resetQuotasIfNewDay().catch((e) => console.error('quota reset', e));
  }
}

const roleCache = new Map<string, NodeRole | null>();
async function roleOf(pubkey: string): Promise<NodeRole | null> {
  if (roleCache.has(pubkey)) return roleCache.get(pubkey)!;
  const { roleOfPubkey } = await import('../../../scripts/network.js');
  const r = (await roleOfPubkey(pubkey)) ?? null;
  roleCache.set(pubkey, r);
  return r;
}

type Leg = { from: NodeRole; amount: number; status: string; hash?: string; error?: string };

function shapeDispute(r: Row) {
  return {
    id: r.id as number,
    paymentHash: r.payment_hash as string,
    reason: r.reason as string,
    note: (r.note as string) ?? null,
    status: r.status as string,
    createdAt: r.created_at as number,
    resolvedAt: (r.resolved_at as number) ?? null,
    resolution: r.resolution_json ? (JSON.parse(r.resolution_json as string) as unknown) : null,
    attendantReply: (r.attendant_reply as string) ?? null,
    repliedAt: (r.replied_at as number) ?? null,
  };
}

function shapeReceipt(r: Row) {
  const fees = JSON.parse(r.fees_json as string) as { hub: number; supervisor: number; city: number };
  return {
    paymentHash: r.hash as string,
    pointId: r.point_id as string,
    attendant: r.attendant as string,
    vehicleClass: r.vehicle_class as string,
    tariff: r.tariff as number,
    shares: { attendant: r.attendant_amount as number, city: fees.city, supervisor: fees.supervisor, hub: fees.hub },
    rates: JSON.parse(r.hops_json as string),
    splitVersion: r.split_version as number,
    quotaMet: Boolean(r.quota_met),
    maxFeeAmount: r.max_fee_amount as number,
    payer: (r.payer as string) ?? null,
    status: (r.status as string) ?? 'Scanned',
    error: (r.error as string) ?? null,
    startedAt: (r.started_at as number) ?? null,
    paidAt: (r.paid_at as number) ?? null,
    scanToPaidMs: (r.scan_to_paid_ms as number) ?? null,
    deltas: r.deltas_json ? JSON.parse(r.deltas_json as string) : null,
    exact: r.exact === null || r.exact === undefined ? null : Boolean(r.exact),
    route: r.route_json ? JSON.parse(r.route_json as string) : null,
    /** Status of a motorist's report on this payment, if any. */
    disputeStatus: (r.dispute_status as string) ?? null,
    /** The shares went back to the motorist's bank, so this payment no longer counts as anyone's income. */
    refunded: r.dispute_status === 'refunded',
  };
}

/** Turn a Fiber error into words a motorist understands. Nothing is charged in any of these cases. */
export function explain(error: string): string {
  const e = error.toLowerCase();
  if (e.includes('max_fee_amount') || e.includes('fee') && e.includes('too low')) return 'The split was just updated. Nothing was charged. Try again.';
  if (e.includes('no path') || e.includes('route') || e.includes('liquidity') || e.includes('balance')) return 'A channel on the route needs refilling. Nothing was charged.';
  if (e.includes('expired')) return 'This ticket expired. Nothing was charged. Scan again.';
  if (e.includes('peer') || e.includes('offline') || e.includes('disconnect') || e.includes('timeout')) return "The attendant's node is not reachable. Nothing was charged.";
  return 'The payment did not go through. Nothing was charged.';
}
