import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { EXPLORER_TX, matchCode, outpointTx, rp, short, type Receipt, type Shares } from './api';
import { useT } from './i18n';

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <rect width="64" height="64" rx="14" fill="#ea5a0c" />
      <path d="M14 18h36v10a4 4 0 0 0 0 8v10H14V36a4 4 0 0 0 0-8z" fill="#16130f" />
      <path d="M27 23v18M27 32l9-9M30.5 29l7 12" stroke="#ea5a0c" strokeWidth="4" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export function SplitBar({ shares, total }: { shares: Pick<Shares, 'attendant' | 'city' | 'supervisor'>; total?: number }) {
  const t = total ?? shares.attendant + shares.city + shares.supervisor;
  return (
    <div className="split-bar" role="img" aria-label={`attendant ${shares.attendant}, city ${shares.city}, supervisor ${shares.supervisor}`}>
      <div className="c-att" style={{ flexGrow: shares.attendant / t }} />
      <div className="c-city" style={{ flexGrow: shares.city / t }} />
      <div className="c-sup" style={{ flexGrow: shares.supervisor / t }} />
    </div>
  );
}

export function SplitLegend({ shares }: { shares: Pick<Shares, 'attendant' | 'city' | 'supervisor'> }) {
  const { t } = useT();
  return (
    <div className="split-legend">
      <span>
        <i className="dot c-att" />
        {t('attendant')}
      </span>
      <span className="amount">{rp(shares.attendant)}</span>
      <span>
        <i className="dot c-city" />
        {t('city')}
      </span>
      <span className="amount">{rp(shares.city)}</span>
      <span>
        <i className="dot c-sup" />
        {t('supervisor')}
      </span>
      <span className="amount">{rp(shares.supervisor)}</span>
    </div>
  );
}

const NODES = [
  { key: 'motorist', label: 'Motorist', id: 'Pengendara', color: '#16130f' },
  { key: 'hub', label: 'Hub', id: 'Hub', color: 'var(--hub)' },
  { key: 'supervisor', label: 'Supervisor', id: 'Korlap', color: 'var(--sup)' },
  { key: 'city', label: 'City', id: 'Pemkot', color: 'var(--city)' },
  { key: 'attendant', label: 'Attendant', id: 'Jukir', color: 'var(--att)' },
] as const;

/** The 5-node route; each forwarding node keeps its share as a routing fee. */
export function RouteDiagram({ tariff, shares, pulseKey }: { tariff: number; shares: Shares; pulseKey?: string | number }) {
  const [go, setGo] = useState(false);
  useEffect(() => {
    if (pulseKey === undefined) return;
    setGo(false);
    const r = requestAnimationFrame(() => setGo(true));
    return () => cancelAnimationFrame(r);
  }, [pulseKey]);
  const id = useT().lang === 'id';
  const keep = id ? 'simpan' : 'keeps';
  const keeps: Record<string, string> = {
    motorist: `−${rp(tariff)}`,
    hub: `${keep} ${rp(shares.hub)}`,
    supervisor: `${keep} ${rp(shares.supervisor)}`,
    city: `${keep} ${rp(shares.city)}`,
    attendant: `${id ? 'terima' : 'gets'} ${rp(shares.attendant)}`,
  };
  const forwards = [tariff, tariff - shares.hub, tariff - shares.hub - shares.supervisor, shares.attendant];
  return (
    <div>
      <div className="route">
        <div className={`route-line ${go ? 'go' : ''}`}>
          <div className="pulse" />
        </div>
        {NODES.map((n, i) => (
          <div className="route-node" key={n.key}>
            <div className="route-dot" style={{ background: n.color }}>
              {(id ? n.id : n.label).slice(0, 1)}
            </div>
            <div style={{ fontWeight: 700 }}>{id ? n.id : n.label}</div>
            <div className="keep" style={{ color: n.color }}>
              {keeps[n.key]}
            </div>
            {i < 4 && (
              <div className="tiny muted mono" style={{ marginTop: 4 }}>
                {id ? 'kirim' : 'sends'} {rp(forwards[i])} →
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function MockBadge({ children }: { children?: ReactNode }) {
  const id = useT().lang === 'id';
  return <span className="badge mock">{children ?? (id ? 'simulasi' : 'mocked')}</span>;
}

export function StatusBadge({ status, exact }: { status: string; exact?: boolean | null }) {
  const id = useT().lang === 'id';
  if (status === 'Refunded') return <span className="badge warn">{id ? 'dibayar, lalu dikembalikan' : 'paid, then refunded'}</span>;
  if (status === 'Success') return <span className="badge ok">✓ {id ? `dibayar${exact ? ' · pas' : ''}` : `paid${exact ? ' · exact' : ''}`}</span>;
  if (status === 'Pending') return <span className="badge warn">{id ? 'sedang dikirim' : 'in flight'}</span>;
  if (status === 'Scanned') return <span className="badge">{id ? 'dipindai' : 'scanned'}</span>;
  return <span className="badge bad">{id ? `${status === 'Failed' ? 'gagal' : status.toLowerCase()} · tidak ada yang ditagih` : `${status.toLowerCase()} · nothing charged`}</span>;
}

export function ReceiptCard({ r, nodes }: { r: Receipt; nodes?: { role: string; pubkey: string | null }[] }) {
  const pk = (role: string) => nodes?.find((n) => n.role === role)?.pubkey;
  const hops = [
    { label: 'Motorist → Hub', role: r.payer ?? 'motorist', amount: r.tariff, keep: r.shares.hub, party: 'hub' },
    { label: 'Hub → Supervisor', role: 'hub', amount: r.tariff - r.shares.hub, keep: r.shares.supervisor, party: 'supervisor' },
    { label: 'Supervisor → City', role: 'supervisor', amount: r.tariff - r.shares.hub - r.shares.supervisor, keep: r.shares.city, party: 'city' },
    { label: 'City → Attendant', role: 'city', amount: r.shares.attendant, keep: r.shares.attendant, party: r.attendant },
  ];
  return (
    <div className="ticket" style={{ ['--cut' as string]: '128px' }}>
      <div className="row between wrap">
        <div>
          <div className="kicker">KARCIS receipt</div>
          <div style={{ fontSize: 22, fontWeight: 800 }}>
            {r.pointId} · {r.vehicleClass === 'car' ? 'Mobil · car' : 'Motor · motorbike'} · {rp(r.tariff)}
          </div>
          <div className="small muted">{r.startedAt ? new Date(r.startedAt).toLocaleString('en-GB', { timeZone: 'Asia/Jakarta' }) + ' WIB' : ''}</div>
        </div>
        <StatusBadge status={r.refunded ? 'Refunded' : r.status} exact={r.exact} />
      </div>
      <div style={{ marginTop: 14 }}>
        <SplitBar shares={r.shares} />
        <SplitLegend shares={r.shares} />
      </div>
      <hr className="perf" />
      <div className="scroll-x">
        <table className="cards-sm">
          <thead>
            <tr>
              <th>Hop</th>
              <th className="num">Carries</th>
              <th className="num">Receiver keeps</th>
              <th className="num">Fee rate (parts per million)</th>
              <th className="num">Change read from the node</th>
            </tr>
          </thead>
          <tbody>
            {hops.map((h, i) => {
              const rate = i === 3 ? null : r.rates[i]?.rate;
              const d = r.deltas?.[h.party];
              return (
                <tr key={h.label}>
                  <td>{h.label}</td>
                  <td className="num" data-label="Carries">{rp(h.amount)}</td>
                  <td className="num" data-label="Receiver keeps">{rp(h.keep)}</td>
                  <td className="num" data-label="Fee rate (ppm)">{rate === null || rate === undefined ? '–' : rate.toLocaleString('en')}</td>
                  <td className="num" data-label="Change on the node">{d === undefined ? '–' : (d > 0 ? '+' : '') + d.toLocaleString('id-ID')}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="grid g2 small" style={{ marginTop: 14 }}>
        <div>
          <div className="muted">Payment hash</div>
          <div className="mono" style={{ wordBreak: 'break-all' }}>
            {r.paymentHash}
          </div>
        </div>
        <div>
          <div className="muted">Pay → attendant&apos;s invoice Paid</div>
          <div className="mono" style={{ fontSize: 22, fontWeight: 700 }}>
            {r.scanToPaidMs !== null ? `${(r.scanToPaidMs / 1000).toFixed(2)} s` : '–'}
          </div>
        </div>
        <div>
          <div className="muted">Fee cap (max_fee_amount)</div>
          <div className="mono">{rp(r.maxFeeAmount)}</div>
        </div>
        <div>
          <div className="muted">Split version · quota</div>
          <div className="mono">
            v{r.splitVersion} · {r.quotaMet ? 'deposit met, city 0' : 'normal'}
          </div>
        </div>
      </div>
      {r.route && r.route.length > 0 && (
        <div className="small" style={{ marginTop: 12 }}>
          <div className="muted">Route reported by the payer&apos;s node</div>
          {r.route.map((n, i) => (
            <div key={i} className="mono tiny">
              {short(n.pubkey, 10)} · {n.amount} · <a href={EXPLORER_TX + outpointTx(n.channel_outpoint)} target="_blank" rel="noreferrer">{short(n.channel_outpoint, 10)}</a>
            </div>
          ))}
        </div>
      )}
      {nodes && (
        <details className="small" style={{ marginTop: 12 }}>
          <summary>Node public keys</summary>
          {['hub', 'supervisor', 'city', r.attendant, r.payer ?? ''].filter(Boolean).map((role) => (
            <div key={role} className="mono tiny">
              {role}: {pk(role) ?? '–'}
            </div>
          ))}
        </details>
      )}
      {r.error && <div className="banner bad small" style={{ marginTop: 12 }}>{r.error}</div>}
    </div>
  );
}

export function useFlash(value: unknown) {
  const [k, setK] = useState(0);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setK((x) => x + 1);
  }, [value]);
  return k;
}

export function Kpi({ label, value, color }: { label: string; value: string; color?: string }) {
  const k = useFlash(value);
  return (
    <div>
      <div className="kpi-label">{label}</div>
      <div key={k} className={`kpi ${k ? 'tick-up' : ''}`} style={{ color }}>
        {value}
      </div>
    </div>
  );
}

export function Feed({ receipts, show = 'attendant' }: { receipts: Receipt[]; show?: 'attendant' | 'supervisor' | 'city' | 'tariff' }) {
  if (!receipts.length) return <div className="muted small">No payments yet today.</div>;
  return (
    <div>
      {receipts.map((r) => (
        <Link key={r.paymentHash} to={`/receipts/${r.paymentHash}`} className="feed-item" style={{ textDecoration: 'none' }}>
          <span className="badge">{r.vehicleClass === 'car' ? 'Mobil' : 'Motor'} · {r.pointId}</span>
          <span className="small muted feed-when">
            {r.startedAt ? `${new Date(r.startedAt).toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' })} WIB` : ''}
            {r.scanToPaidMs !== null ? ` · ${(r.scanToPaidMs / 1000).toFixed(2)} s` : ''}
            {r.quotaMet ? ' · quota met' : ''}
            {' · '}
            <b className="mono">{matchCode(r.paymentHash)}</b>
            {r.refunded && <span className="feed-flag"> · dikembalikan · refunded</span>}
            {!r.refunded && r.disputeStatus === 'open' && <span className="feed-flag"> · dilaporkan · reported</span>}
          </span>
          <span className={`amount${r.refunded ? ' refunded-amt' : ''}`}>
            {r.refunded ? <s>+{rp(show === 'tariff' ? r.tariff : r.shares[show])}</s> : `+${rp(show === 'tariff' ? r.tariff : r.shares[show])}`}
          </span>
        </Link>
      ))}
    </div>
  );
}

export function Phone({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="phone">
      <div className="phone-screen">
        <div className="phone-notch" />
        <div className="phone-title">{title}</div>
        {children}
      </div>
    </div>
  );
}

/** What a screen shows before its first answer: loading, or a plain message with a retry when the server can't be reached. */
export function Waiting({ error, title, onRetry, notFound }: { error: string | null; title: string; onRetry?: () => void; notFound?: boolean }) {
  if (!error) return <div className="muted" role="status">Loading…</div>;
  if (notFound)
    return (
      <div className="stack" role="alert">
        <h1 className="page-title">{title} not found</h1>
        <div className="banner bad">Tidak ditemukan · There is no {title.toLowerCase()} with this ID. Check the link or the QR.</div>
        <div>
          <Link className="btn" to="/">
            Home
          </Link>
        </div>
      </div>
    );
  return (
    <div className="stack" role="alert">
      <h1 className="page-title">{title}</h1>
      <div className="banner bad">
        Server belum menjawab · The server isn't answering ({error}). Nothing was charged. Check the connection, then try again.
      </div>
      <div>
        <button className="btn" onClick={() => (onRetry ? onRetry() : location.reload())}>
          Coba lagi · Try again
        </button>
      </div>
    </div>
  );
}
