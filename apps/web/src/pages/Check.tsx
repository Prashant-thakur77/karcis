import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, rp } from '../api';

type Status = 'pass' | 'warn' | 'fail';
interface Check {
  id: string;
  claim: string;
  how: string;
  status: Status;
  detail: string;
  evidence?: { label: string; href: string }[];
}
interface Report {
  at: string;
  tookMs: number;
  passed: number;
  total: number;
  split: { version: number; attendant: number; city: number; supervisor: number };
  payments: number;
  checks: Check[];
}
interface Paid {
  ok?: boolean;
  status?: string;
  paymentHash: string;
  payToSuccessMs?: number;
  scanToPaidMs?: number;
  deltas?: Record<string, number>;
  error?: string;
}

const WORD: Record<Status, string> = { pass: 'Holds', warn: 'Check', fail: 'Fails' };
const BADGE: Record<Status, string> = { pass: 'ok', warn: 'warn', fail: 'bad' };
const ORIGIN = typeof window === 'undefined' ? 'https://karcis.prashantthakur.dev' : window.location.origin;

/** Re-tests the project's main claims live, against the nodes, the chain and the receipts. */
export default function CheckPage() {
  const [rep, setRep] = useState<Report | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [paying, setPaying] = useState(false);
  const [paid, setPaid] = useState<Paid | null>(null);

  const run = useCallback(async (fresh = false) => {
    setBusy(true);
    setErr(null);
    try {
      setRep(await api<Report>(`/v1/selfcheck${fresh ? '?fresh=1' : ''}`));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void run();
  }, [run]);

  async function payNow() {
    setPaying(true);
    setPaid(null);
    try {
      const scan = await api<{ paymentHash: string }>('/scan', { pointId: 'SBY-TJN-01', vehicleClass: 'motorbike' });
      const r = await api<Paid>('/pay', { paymentHash: scan.paymentHash, persona: 'motorist-1' });
      setPaid(r);
      await run(true);
    } catch (e) {
      setPaid({ paymentHash: '', error: (e as Error).message });
    } finally {
      setPaying(false);
    }
  }

  return (
    <div className="stack chk">
      <div>
        <div className="kicker">Check it yourself</div>
        <h1 className="page-title">Every main claim, tested again right now</h1>
        <p className="lead-app">
          This page doesn&apos;t show numbers from my test runs. Each time you open it, the server asks the eight Fiber nodes, a public CKB testnet RPC and the stored receipts, and reports what it
          finds. Each line says how it was checked. Make a payment of your own and the checks run again with it included.
        </p>
      </div>

      <section className="card stack" aria-live="polite" aria-busy={busy}>
        <div className="chk-head">
          <div>
            <div className="chk-score">
              {rep ? (
                <>
                  <b>{rep.passed}</b> of {rep.total} hold
                </>
              ) : busy ? (
                'Checking…'
              ) : (
                '—'
              )}
            </div>
            {rep && (
              <div className="small muted">
                Checked {new Date(rep.at).toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta' })} WIB in {rep.tookMs} ms · split v{rep.split.version}: attendant {rep.split.attendant}%, city {rep.split.city}%, supervisor{' '}
                {rep.split.supervisor}% · {rep.payments} payments so far
              </div>
            )}
          </div>
          <div className="row-btns">
            <button className="btn ghost" onClick={() => run(true)} disabled={busy}>
              {busy ? 'Checking…' : 'Run the checks again'}
            </button>
            <button className="btn primary" onClick={payNow} disabled={paying}>
              {paying ? 'Paying on testnet…' : 'Pay Rp2.000 now, then re-check'}
            </button>
          </div>
        </div>

        {err && <p className="badge bad">The check could not run: {err}</p>}

        {paid && (
          <div className={`chk-paid ${paid.error ? 'bad' : ''}`}>
            {paid.error ? (
              <>Payment refused, nothing charged: {paid.error}</>
            ) : (
              <>
                Paid on testnet in {((paid.payToSuccessMs ?? 0) / 1000).toFixed(2)} s. The attendant got {rp(paid.deltas?.['attendant-a'] ?? 0)}, the city {rp(paid.deltas?.city ?? 0)} and the supervisor{' '}
                {rp(paid.deltas?.supervisor ?? 0)}, read back from their nodes. <Link to={`/receipts/${paid.paymentHash}`}>Open its receipt</Link>
              </>
            )}
          </div>
        )}

        <ol className="chk-list">
          {(rep?.checks ?? []).map((c) => (
            <li key={c.id} className={`chk-item ${c.status}`}>
              <span className={`badge ${BADGE[c.status]}`}>{WORD[c.status]}</span>
              <div>
                <div className="chk-claim">{c.claim}</div>
                <div className="chk-detail">{c.detail}</div>
                <div className="small muted">How: {c.how}</div>
                {c.evidence?.length ? (
                  <div className="chk-ev small">
                    {c.evidence.map((e) =>
                      e.href.startsWith('/') ? (
                        <Link key={e.href} to={e.href}>
                          {e.label}
                        </Link>
                      ) : (
                        <a key={e.href} href={e.href} target="_blank" rel="noreferrer">
                          {e.label}
                        </a>
                      ),
                    )}
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="card stack" aria-labelledby="yours">
        <h2 className="h-card" id="yours" style={{ margin: 0 }}>
          Run it from your own machine
        </h2>
        <p className="small">The same report is public JSON, open to any origin, so you can script it or compare it with the docs:</p>
        <pre className="dev-code">{`curl ${ORIGIN}/api/v1/selfcheck`}</pre>
        <p className="small">
          Every public route is described in <a href={`${ORIGIN}/api/v1/openapi.json`}>OpenAPI</a>. The numbers from the full test runs, including the ones that went wrong, are on{' '}
          <Link to="/proof">Measured</Link>, and each statement an attendant downloads can be checked line by line on <Link to="/verify">Check a statement</Link>.
        </p>
        <p className="small muted">
          What this can&apos;t show: tIDR is a test token, not rupiah; top-ups and the bank transfer after a cash-out are simulated; and all eight nodes run on one server, so the operator could use any key.
        </p>
      </section>
    </div>
  );
}
