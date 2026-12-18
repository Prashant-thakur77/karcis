import { Link } from 'react-router-dom';
import { rp, useLive, type Config, type Receipt } from '../api';
import { Feed, MockBadge, RouteDiagram } from '../components';
import { useT } from '../i18n';

interface Results {
  m1?: { runs: { median_ms: number; p95_ms: number; success_rate: number; n: number }[] };
  m2?: { exact_rate: number; n: number };
}

export default function Home() {
  const { t } = useT();
  const { data: config } = useLive<Config>('/config', 30_000);
  const { data: rec } = useLive<{ receipts: Receipt[] }>('/receipts?limit=8', 5000);
  const { data: results } = useLive<Results>('/results', 60_000);
  const latest = rec?.receipts.find((r) => r.status === 'Success');
  const m1 = results?.m1?.runs?.[results.m1.runs.length - 1];
  const speed = m1 ? `${(m1.median_ms / 1000).toFixed(2)} s` : 'seconds';

  return (
    <div className="stack" style={{ gap: 28 }}>
      <section className="hero">
        <div>
          <div className="kicker">Surabaya street parking · Fiber Network on CKB testnet</div>
          <h1 className="huge">
            The parking fee that <em>splits itself.</em>
          </h1>
          <p className="lede">
            Surabaya&apos;s parking attendants get their 40% from the city &ldquo;at the latest 24 hours&rdquo; after it collects. On 31 August 2026 they protested for same-day pay. KARCIS
            splits each parking payment between attendant, supervisor and city <b>inside one Fiber payment</b>, so the attendant holds his share {m1 ? <b>{speed}</b> : 'seconds'} after
            the motorist pays.
          </p>
          <div className="row wrap">
            <Link className="btn att big" style={{ width: 'auto' }} to="/stage">
              Watch one payment split ▶
            </Link>
            <Link className="btn big" style={{ width: 'auto' }} to="/pay">
              Pay as a motorist
            </Link>
          </div>
        </div>
        <div className="stack">
          <div className="versus">
            <div className="card">
              <div className="kpi-label">Today, by bank transfer</div>
              <div className="kpi" style={{ color: 'var(--ink-3)' }}>
                ≤24 h
              </div>
              <div className="small muted">after the agency has held it (agency head, 1 Sep 2026)</div>
            </div>
            <div className="card" style={{ borderColor: 'var(--att)' }}>
              <div className="kpi-label">With KARCIS</div>
              <div className="kpi" style={{ color: 'var(--att)' }}>
                {m1 ? speed : '~1 s'}
              </div>
              <div className="small muted">{m1 ? `median of ${m1.n} testnet payments, p95 ${(m1.p95_ms / 1000).toFixed(2)} s` : 'in the same payment; nobody holds it'}</div>
            </div>
          </div>
          {latest && (
            <div className="card">
              <div className="row between">
                <h3 style={{ margin: 0 }}>Latest payment on testnet</h3>
                <Link className="small" to={`/receipts/${latest.paymentHash}`}>
                  receipt →
                </Link>
              </div>
              <div style={{ marginTop: 14 }}>
                <RouteDiagram tariff={latest.tariff} shares={latest.shares} pulseKey={latest.paymentHash} />
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="grid g2">
        <div className="card">
          <h3>Try it in 60 seconds (no install, no account)</h3>
          <ol className="steps">
            <li>
              Open <Link to="/stage">the stage</Link>: a motorist wallet, the attendant&apos;s phone, the supervisor and the city side by side.
            </li>
            <li>Pick a point and a vehicle, tap Get ticket, then Pay. The motorist pays from a hosted demo wallet on CKB testnet.</li>
            <li>Watch the three screens change at once: attendant +Rp800, supervisor +Rp200, city +Rp1.000 for a motorbike.</li>
            <li>Open the receipt: payment hash, the amount each hop carried and kept, read back from each node, and the channel outpoints on the explorer.</li>
            <li>
              In <Link to="/city">the city console</Link>, change the split (say 40/50/10) and pay again: the next car splits the new way.
            </li>
          </ol>
        </div>
        <div className="card">
          <h3>Open a role</h3>
          <div className="grid g2">
            <Link className="card persona" to="/pay">
              <b>🛵 Motorist</b>
              <span className="small muted">Scan the vest, see the split, pay.</span>
            </Link>
            <Link className="card persona" to="/attendant/attendant-a">
              <b style={{ color: 'var(--att)' }}>🦺 Attendant</b>
              <span className="small muted">Earnings ticking up per car; cash out.</span>
            </Link>
            <Link className="card persona" to="/supervisor">
              <b style={{ color: 'var(--sup)' }}>📋 Supervisor</b>
              <span className="small muted">Own share per street, same payment.</span>
            </Link>
            <Link className="card persona" to="/city">
              <b style={{ color: 'var(--city)' }}>🏛️ City</b>
              <span className="small muted">Split editor, quota mode, liquidity, audit.</span>
            </Link>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="row between wrap">
          <h3 style={{ margin: 0 }}>What is live and what is mocked</h3>
          <span className="small muted">{config?.split ? `current split ${config.split.city}/${config.split.attendant}/${config.split.supervisor} (city/attendant/supervisor)` : ''}</span>
        </div>
        <div className="lm" style={{ marginTop: 12 }}>
          <div>
            <div className="badge ok" style={{ marginBottom: 8 }}>
              Live on CKB testnet
            </div>
            <ul className="small">{config?.liveVsMocked.live.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
          <div>
            <div style={{ marginBottom: 8 }}>
              <MockBadge>mocked</MockBadge>
            </div>
            <ul className="small">{config?.liveVsMocked.mocked.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
        </div>
      </section>

      <section className="grid g2">
        <div className="card">
          <h3>Live receipts</h3>
          <Feed receipts={(rec?.receipts ?? []).filter((r) => r.status === 'Success').slice(0, 6)} show="tariff" />
          <Link className="small" to="/receipts">
            All receipts →
          </Link>
        </div>
        <div className="card">
          <h3>How the split works</h3>
          <p className="small">
            The route is motorist → hub → supervisor → city → attendant. The attendant&apos;s invoice is for his share ({rp(800)} of a {rp(2000)} motorbike ticket). The city&apos;s node
            charges a routing fee of 1,250,000 ppm on the hop it forwards (= {rp(1000)}), the supervisor&apos;s node 111,111 ppm on the hop it forwards (= {rp(200)}). Fiber rounds each
            fee up and KARCIS rounds the rates down, so the motorist pays exactly {rp(2000)}. One payment pays all three or pays nobody.
          </p>
          <p className="small">
            The wallet pays with <code>send_payment</code> and a fee cap of tariff minus the attendant&apos;s share. If a fee changes and a wallet&apos;s graph is stale, the payment fails
            safely instead of overcharging.
          </p>
          <Link className="small" to="/how">
            Fee maths and architecture →
          </Link>
        </div>
      </section>
      <p className="small muted">{t('tagline')}</p>
    </div>
  );
}
