import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, rp, useEvents, useLive } from '../api';
import { MockBadge } from '../components';

type Verdict = 'paid' | 'refused' | 'failed' | 'cashout' | 'skip' | 'alert';
interface Entry {
  agent: 'fleet' | 'keeper';
  runId: string;
  verdict: Verdict;
  subject: string | null;
  amount: number | null;
  reason: string;
  paymentHash: string | null;
  at: number;
}
interface Status {
  fleet: { wallet: string; policy: { shiftBudget: number; maxPerStop: number; walletFloor: number }; busy: boolean };
  keeper: { policy: { minCashout: number; minPaymentsLeft: number; walletLow: number }; auto: boolean; everyMs: number; busy: boolean };
  log: Entry[];
}

const VERDICT: Record<Verdict, { label: string; cls: string }> = {
  paid: { label: 'paid', cls: 'ok' },
  cashout: { label: 'cashed out', cls: 'ok' },
  refused: { label: 'refused', cls: 'warn' },
  failed: { label: 'failed', cls: 'bad' },
  alert: { label: 'alert', cls: 'warn' },
  skip: { label: 'note', cls: '' },
};

const time = (t: number) => new Date(t).toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta' });

/** Agents: a fleet bike that pays parking by itself, and a keeper that refills the route. Every decision is logged with its reason. */
export default function AgentsPage() {
  const { data, reload } = useLive<Status>('/agents', 15_000);
  const [live, setLive] = useState<Entry[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<'fleet' | 'keeper' | null>(null);
  const [budget, setBudget] = useState(6000);
  useEvents((e) => {
    if (e.type === 'agent') setLive((l) => [(e as unknown as { entry: Entry }).entry, ...l].slice(0, 60));
  });

  async function run(which: 'fleet' | 'keeper') {
    setBusy(which);
    setMsg(null);
    try {
      if (which === 'fleet') {
        const r = await api<{ spent: number }>('/agents/fleet/ride', { shiftBudget: budget });
        setMsg(`Ride over: the bike spent ${rp(r.spent)} of its ${rp(budget)} shift budget.`);
      } else {
        const r = await api<{ room: number; shares: Record<string, number> }>('/agents/keeper/run', {});
        const n = Object.keys(r.shares).length;
        setMsg(n ? `Keeper split ${rp(r.room)} of room between ${n} attendant${n > 1 ? 's' : ''}.` : `Keeper ran: nothing worth cashing out (room ${rp(r.room)}).`);
      }
    } catch (e) {
      setMsg((e as ApiError).message);
    } finally {
      setBusy(null);
      setLive([]);
      reload();
    }
  }

  async function auto(enabled: boolean) {
    try {
      await api('/agents/keeper/auto', { enabled });
    } catch (e) {
      setMsg((e as ApiError).message);
    }
    reload();
  }

  const seen = new Set<string>();
  const log = [...live, ...(data?.log ?? [])].filter((e) => {
    const k = `${e.runId}|${e.at}|${e.reason}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  return (
    <div className="stack agents">
      <div>
        <div className="kicker">Agents · rule-based, no language model</div>
        <h1 className="page-title">Paid and refilled without a person</h1>
        <p className="lead-app">
          The same Fiber route works for software that pays by itself. A delivery bike pays every stop from its own wallet within a budget, and a keeper moves the attendants&apos;
          money back up the route so tomorrow&apos;s payments have room. Each decision is written down with its reason, refusals included.
        </p>
      </div>

      <div className="grid agents-grid">
        <section className="card stack agent-card">
          <div className="row between">
            <h2 className="h-card">Fleet bike</h2>
            <span className="badge">wallet: demo wallet 2</span>
          </div>
          <ol className="agent-rules">
            <li>
              Pays at most <b>{rp(data?.fleet.policy.maxPerStop ?? 2000)}</b> a stop, and stops when the shift budget is spent.
            </li>
            <li>Never lets the wallet fall below {rp(data?.fleet.policy.walletFloor ?? 10_000)}.</li>
            <li>Checks every ticket first: the three shares must add up to the tariff, and match the published split. Otherwise it refuses.</li>
            <li>Pays with the same fee cap a person does, so the route cannot take more than the fees.</li>
          </ol>
          <label className="agent-budget">
            Shift budget
            <select value={budget} onChange={(e) => setBudget(Number(e.target.value))}>
              {[2000, 4000, 6000, 8000].map((b) => (
                <option key={b} value={b}>
                  {rp(b)}
                </option>
              ))}
            </select>
          </label>
          <button className="btn primary big" disabled={busy !== null || data?.fleet.busy} onClick={() => run('fleet')}>
            {busy === 'fleet' ? <span className="spinner" /> : null} Send it on a 4-stop ride
          </button>
          <p className="small muted">Four real testnet payments of Rp2.000 at most. With a Rp6.000 budget it pays three and refuses the fourth.</p>
        </section>

        <section className="card stack agent-card">
          <div className="row between">
            <h2 className="h-card">Liquidity keeper</h2>
            <MockBadge>bank transfer mocked</MockBadge>
          </div>
          <ol className="agent-rules">
            <li>Reads what each attendant holds and how much the city and supervisor can pass back to the hub.</li>
            <li>Splits that room between attendants in proportion to what they hold, so nobody is first in line by luck.</li>
            <li>Skips cash-outs under {rp(data?.keeper.policy.minCashout ?? 5000)}.</li>
            <li>
              Alerts when a channel can take fewer than {data?.keeper.policy.minPaymentsLeft ?? 25} more motorbike payments, or a wallet drops under {rp(data?.keeper.policy.walletLow ?? 20_000)}.
            </li>
          </ol>
          <button className="btn att big" disabled={busy !== null || data?.keeper.busy} onClick={() => run('keeper')}>
            {busy === 'keeper' ? <span className="spinner" /> : null} Run the keeper now
          </button>
          <label className="row small">
            <input type="checkbox" checked={Boolean(data?.keeper.auto)} onChange={(e) => auto(e.target.checked)} /> Run every {Math.round((data?.keeper.everyMs ?? 600_000) / 60_000)} minutes
          </label>
        </section>
      </div>

      {msg && (
        <div className="banner info" role="status">
          {msg}
        </div>
      )}

      <section className="card">
        <h2 className="h-card">Decision log</h2>
        {!log.length && <p className="muted">No decisions yet. Send the bike on a ride.</p>}
        <ul className="agent-log" aria-live="polite">
          {log.map((e) => (
            <li key={`${e.runId}|${e.at}|${e.reason}`} className={`v-${e.verdict}`}>
              <span className="mono tiny">{time(e.at)}</span>
              <span className="agent-who">{e.agent === 'fleet' ? 'Fleet bike' : 'Keeper'}</span>
              <span className={`badge ${VERDICT[e.verdict].cls}`}>{VERDICT[e.verdict].label}</span>
              <span className="agent-reason">
                {e.subject && <b>{e.subject} · </b>}
                {e.reason}
                {e.paymentHash && (e.verdict === 'paid' || e.verdict === 'failed') && (
                  <>
                    {' '}
                    <Link to={`/receipts/${e.paymentHash}`}>receipt</Link>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
