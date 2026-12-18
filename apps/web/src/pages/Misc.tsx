import { useT } from '../i18n';
import { StoryHead } from './Story';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, matchCode, rp, short, useEvents, useLive, wib, type Config, type Receipt } from '../api';
import { Phone, ReceiptCard, RouteDiagram, StatusBadge, Waiting } from '../components';
import Wallet from './Wallet';
import { VestCard } from '../vest';
import { DISPUTE_STATUS, REASON_LABEL, type Dispute } from '../disputes';
import { AttendantPage, CityPage, SupervisorPage } from './Roles';

export function ReceiptsPage() {
  const { data } = useLive<{ receipts: Receipt[] }>('/receipts?limit=200', 5000);
  const { lang } = useT();
  const L = (id: string, en: string) => (lang === 'id' ? id : en);
  return (
    <div className="stack">
      <div>
        <div className="kicker">{L('Jejak bukti publik', 'Public evidence trail')}</div>
        <h1 className="page-title">{L('Struk', 'Receipts')}</h1>
        <p className="lede">
          {L(
            'Setiap pembayaran KARCIS di CKB testnet, dengan apa yang dibawa dan disimpan setiap langkah, dibaca ulang dari setiap node dengan list_channels.',
            'Every payment KARCIS has made on CKB testnet, with what each hop carried and kept, read back from each node with list_channels.',
          )}
        </p>
      </div>
      <div className="card scroll-x">
        <table tabIndex={0} className="cards-sm">
          <thead>
            <tr>
              <th>{L('Waktu (WIB)', 'Time (WIB)')}</th>
              <th>{L('Titik', 'Point')}</th>
              <th className="num">{L('Tarif', 'Tariff')}</th>
              <th className="num">{L('Jukir', 'Attendant')}</th>
              <th className="num">{L('Pemkot', 'City')}</th>
              <th className="num">{L('Korlap', 'Supervisor')}</th>
              <th className="num">{L('Sampai lunas', 'To Paid')}</th>
              <th>{L('Status', 'Status')}</th>
              <th>{L('Hash', 'Hash')}</th>
            </tr>
          </thead>
          <tbody>
            {data?.receipts.map((r) => (
              <tr key={r.paymentHash}>
                <td className="small" data-label={L('Waktu (WIB)', 'Time (WIB)')}>{r.startedAt ? new Date(r.startedAt).toLocaleString('en-GB', { timeZone: 'Asia/Jakarta' }) : ''}</td>
                <td data-label={L('Titik', 'Point')}>{r.pointId}</td>
                <td className="num" data-label={L('Tarif', 'Tariff')}>{rp(r.tariff)}</td>
                <td className="num" data-label={L('Jukir', 'Attendant')}>{rp(r.shares.attendant)}</td>
                <td className="num" data-label={L('Pemkot', 'City')}>{rp(r.shares.city)}</td>
                <td className="num" data-label={L('Korlap', 'Supervisor')}>{rp(r.shares.supervisor)}</td>
                <td className="num" data-label={L('Sampai lunas', 'To Paid')}>{r.scanToPaidMs !== null ? `${(r.scanToPaidMs / 1000).toFixed(2)} s` : '–'}</td>
                <td data-label={L('Status', 'Status')}>
                  <StatusBadge status={r.refunded ? 'Refunded' : r.status} exact={r.exact} />
                </td>
                <td className="mono tiny" data-label={L('Hash', 'Hash')}>
                  <Link to={`/receipts/${r.paymentHash}`}>{short(r.paymentHash)}</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ReceiptPage() {
  const { hash } = useParams();
  const { data, error, reload } = useLive<{ receipt: Receipt; nodes: { role: string; pubkey: string | null }[]; dispute?: Dispute | null }>(`/receipts/${hash}`, 10_000);
  if (!data) return <Waiting error={error} title="Receipt" notFound={/not.?found/i.test(error ?? '')} />;
  const r = data.receipt;
  const ok = r.status === 'Success';
  const summary = `KARCIS · ${r.pointId} · ${r.vehicleClass === 'car' ? 'Mobil' : 'Motor'} ${rp(r.tariff)} · ${wib(r.paidAt ?? r.startedAt)} · kode ${matchCode(r.paymentHash)}${
    ok ? ` · jukir ${rp(r.shares.attendant)}, Pemkot ${rp(r.shares.city)}, korlap ${rp(r.shares.supervisor)}` : ` · ${r.status}`
  }`;
  async function share() {
    const url = location.href;
    if (navigator.share) await navigator.share({ title: 'KARCIS receipt', text: summary, url }).catch(() => undefined);
    else window.open(`https://wa.me/?text=${encodeURIComponent(`${summary}\n${url}`)}`, '_blank', 'noopener');
  }
  return (
    <div className="stack" style={{ maxWidth: 820, margin: '0 auto' }}>
      <Link to="/receipts" className="small">
        ← Semua struk · all receipts
      </Link>
      <h1 className="sr-only">Receipt {matchCode(r.paymentHash)}</h1>
      <div className="card stack receipt-plain">
        <div className="row between wrap">
          <div>
            <div className="kicker">{r.refunded ? 'Dikembalikan · Refunded' : ok ? 'Lunas · Paid' : r.status}</div>
            <div style={{ fontSize: 24, fontWeight: 800 }}>
              {rp(r.tariff)} · {r.vehicleClass === 'car' ? 'Mobil' : 'Motor'} · {r.pointId}
            </div>
            <div className="small muted">{wib(r.paidAt ?? r.startedAt)}{r.startedAt ? `, ${new Date(r.startedAt).toLocaleDateString('en-GB', { timeZone: 'Asia/Jakarta' })}` : ''}</div>
          </div>
          <div className="match-box" style={{ minWidth: 140 }}>
            <div className="small">Kode · code</div>
            <div className="match-code mono" style={{ fontSize: 34 }}>{matchCode(r.paymentHash)}</div>
          </div>
        </div>
        {ok && (
          <div className="small">
            Dari {rp(r.tariff)} Anda, jukir menerima {rp(r.shares.attendant)}, Pemkot {rp(r.shares.city)} dan korlap {rp(r.shares.supervisor)}, masing-masing di node sendiri, dalam satu
            pembayaran ini.
          </div>
        )}
        {ok && (
          <div className="small muted">
            Of your {rp(r.tariff)}, the attendant got {rp(r.shares.attendant)}, the city {rp(r.shares.city)} and the supervisor {rp(r.shares.supervisor)}, each on their own node,
            inside this one payment{r.scanToPaidMs ? ` (${(r.scanToPaidMs / 1000).toFixed(2)} s)` : ''}.
          </div>
        )}
        <div className="row wrap">
          <button className="btn primary" onClick={share}>
            Bagikan · Share
          </button>
          <button className="btn ghost" onClick={() => void navigator.clipboard?.writeText(`${summary}\n${location.href}`)}>
            Salin · Copy
          </button>
        </div>
      </div>
      {ok && <DisputeBox hash={r.paymentHash} dispute={data.dispute ?? null} onChange={reload} />}
      <ReceiptCard r={r} nodes={data.nodes} />
      <div className="card">
        <h3>Inside the payment</h3>
        <RouteDiagram tariff={data.receipt.tariff} shares={data.receipt.shares} pulseKey={data.receipt.paymentHash} />
      </div>
    </div>
  );
}

/** A motorist reports a problem with a paid payment; the city decides on its console. */
function DisputeBox({ hash, dispute, onChange }: { hash: string; dispute: Dispute | null; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('not_recognised');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (dispute)
    return (
      <div className={`banner ${dispute.status === 'refunded' ? 'ok' : dispute.status === 'rejected' ? 'bad' : 'warn'}`} role="status">
        <b>{DISPUTE_STATUS[dispute.status] ?? dispute.status}</b> · {REASON_LABEL[dispute.reason] ?? dispute.reason}
        {dispute.status === 'refunded' && dispute.resolution?.bank && (
          <div className="small">
            Each share went back to the bank&apos;s node over Fiber; the bank transfer of {rp(dispute.resolution.bank.amount)} to you is simulated in this demo.
          </div>
        )}
      </div>
    );
  if (!open)
    return (
      <div>
        <button className="btn ghost" onClick={() => setOpen(true)}>
          Laporkan masalah · Report a problem
        </button>
      </div>
    );
  async function send() {
    setBusy(true);
    setErr(null);
    try {
      await api('/disputes', { paymentHash: hash, reason, note: note || undefined });
      onChange();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="card stack">
      <h3 style={{ margin: 0 }}>Laporkan masalah · Report a problem</h3>
      <label className="field">
        Apa yang salah? · What went wrong?
        <select value={reason} onChange={(e) => setReason(e.target.value)}>
          {Object.entries(REASON_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Catatan (opsional) · Note (optional)
        <textarea maxLength={300} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <div className="small muted">The city sees this with the receipt and the match code. If it refunds, each share is sent back over Fiber and you get a public record of it here.</div>
      {err && <div className="banner bad small">{err}</div>}
      <div className="row wrap">
        <button className="btn primary" disabled={busy} onClick={send}>
          {busy ? <span className="spinner" /> : null} Kirim · Send
        </button>
        <button className="btn ghost" onClick={() => setOpen(false)}>
          Batal · Cancel
        </button>
      </div>
    </div>
  );
}

/** The demo moment: motorist, attendant, supervisor and city side by side. */
export function StagePage() {
  const [last, setLast] = useState<Receipt | null>(null);
  useEvents((e) => {
    if (e.type === 'payment') setLast(e.receipt);
  });
  return (
    <div className="stack">
      <div className="row between wrap">
        <div>
          <div className="kicker">One payment, four phones</div>
          <h1 className="page-title">Pay once. Watch it split.</h1>
        </div>
        <div className="banner info small" style={{ maxWidth: 420 }}>
          Today: the attendant&apos;s share arrives within 24 hours, after the agency has held it. Here it lands on his node inside the motorist&apos;s payment.
        </div>
      </div>
      {last && (
        <div className="card">
          <div className="row between">
            <h2 className="h-card" style={{ margin: 0 }}>
              Just now: {last.pointId} · {rp(last.tariff)} · {last.scanToPaidMs !== null ? `${(last.scanToPaidMs / 1000).toFixed(2)} s to the attendant` : ''}
            </h2>
            <Link className="small" to={`/receipts/${last.paymentHash}`}>
              receipt →
            </Link>
          </div>
          <div style={{ marginTop: 12 }}>
            <RouteDiagram tariff={last.tariff} shares={last.shares} pulseKey={last.paymentHash} />
          </div>
        </div>
      )}
      <h2 className="sr-only">The four phones</h2>
      <div className="grid stage-phones" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
        <Phone title="Motorist">
          <Wallet embedded persona="motorist-1" />
        </Phone>
        <Phone title="Attendant · Jl. Tunjungan">
          <AttendantPage id="attendant-a" compact />
        </Phone>
        <Phone title="Supervisor">
          <SupervisorPage compact />
        </Phone>
        <Phone title="City">
          <CityPage compact />
        </Phone>
      </div>
    </div>
  );
}

export function VestPage() {
  const { id } = useParams();
  const { data: config } = useLive<Config>('/config', 60_000);
  if (!config) return <div className="muted">Loading…</div>;
  // Accept a point ID (SBY-TJN-01) or an attendant ID (attendant-a). Never fall back to someone else's QR.
  const point = id ? config.points.find((p) => p.id === id || p.attendant === id) : config.points[0];
  return (
    <div className="stack" style={{ textAlign: 'center' }}>
      <h1 className="sr-only">Vest QR</h1>
      {point ? (
        <VestCard point={point} tariffs={config.tariffs} />
      ) : (
        <div className="banner bad" role="alert">
          No parking point or attendant is called “{id}”. Pick one below.
        </div>
      )}
      <div className="row wrap" style={{ justifyContent: 'center' }}>
        {config.points.map((p) => (
          <Link key={p.id} className="btn ghost" to={`/vest/${p.id}`} aria-current={p.id === point?.id ? 'page' : undefined}>
            {p.id} · {p.attendantName}
          </Link>
        ))}
      </div>
      <p className="small muted">Scan with a phone camera: it opens the KARCIS wallet at this point.</p>
    </div>
  );
}

export function HowPage() {
  return (
    <div className="story">
      <StoryHead
        ink="kerb"
        eyebrow="How it works"
        title={['Every share', 'is a fee']}
        lead="Each share is a routing fee that its owner's node keeps as it forwards the payment. The rest is arithmetic, and the arithmetic is exact."
      />
    <div className="stack doc">
      <div className="card">
        <RouteDiagram tariff={2000} shares={{ attendant: 800, city: 1000, supervisor: 200, hub: 0 }} />
      </div>
      <div className="card stack small">
        <h3>The arithmetic</h3>
        <p>
          Fiber charges a fee of <code>ceil(rate × amount / 1,000,000)</code> on each hop, where the amount is what the next hop must receive; fees stack from the recipient backwards.
          KARCIS sets:
        </p>
        <ul>
          <li>
            city rate = floor(city% / attendant% × 1,000,000) on the city → attendant channel (1,250,000 for 50/40/10)
          </li>
          <li>
            supervisor rate = floor(supervisor% / (attendant% + city%) × 1,000,000) on the supervisor → city channel (111,111 for 10%)
          </li>
          <li>hub rate 0, and 0 on every reverse direction, so cash-out and redemption are free</li>
        </ul>
        <p>
          Rounding the rates down and letting Fiber round each fee up gives exact rupiah amounts: an exhaustive test over every whole-percent split and every tariff from Rp1,000 to
          Rp10,000 finds that a split is inexact only when the shares are not whole rupiah. With the supervisor at 10%, a regulation change only changes the city&apos;s rate.
        </p>
        <table tabIndex={0} className="cards-sm">
          <thead>
            <tr>
              <th>Split (city/att/sup)</th>
              <th className="num">Tariff</th>
              <th className="num">Attendant</th>
              <th className="num">City rate</th>
              <th className="num">City</th>
              <th className="num">Sup. rate</th>
              <th className="num">Supervisor</th>
              <th className="num">Fee cap</th>
            </tr>
          </thead>
          <tbody>
            {[
              ['60/35/5 (2024)', 2000, 700, '1,714,285', 1200, '52,631', 100, 1300],
              ['70/20/10 (2025)', 2000, 400, '3,500,000', 1400, '111,111', 200, 1600],
              ['50/40/10 (2026)', 2000, 800, '1,250,000', 1000, '111,111', 200, 1200],
              ['50/40/10 (2026)', 5000, 2000, '1,250,000', 2500, '111,111', 500, 3000],
              ['40/50/10', 5000, 2500, '800,000', 2000, '111,111', 500, 2500],
              ['60/40/0 (Sidoarjo)', 2000, 800, '1,500,000', 1200, '0', 0, 1200],
            ].map((r, i) => (
              <tr key={i}>
                <td>{r[0]}</td>
                <td className="num" data-label="Tariff">{rp(r[1] as number)}</td>
                <td className="num" data-label="Attendant">{rp(r[2] as number)}</td>
                <td className="num" data-label="City rate">{r[3]}</td>
                <td className="num" data-label="City">{rp(r[4] as number)}</td>
                <td className="num" data-label="Sup. rate">{r[5]}</td>
                <td className="num" data-label="Supervisor">{rp(r[6] as number)}</td>
                <td className="num" data-label="Fee cap">{rp(r[7] as number)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="card stack small">
        <h3>Five details that decide whether the payment goes through (fnn v0.10.1)</h3>
        <ol>
          <li>Fiber puts no cap on a node&apos;s fee rate, so a 125% fee on a hop is allowed.</li>
          <li>Fees are rounded up per hop and stack backwards, so rates are rounded down.</li>
          <li>
            The fee budget is the smaller of <code>max_fee_amount</code> and amount × <code>max_fee_rate</code> / 1000 (default 0.5%), so KARCIS raises <code>max_fee_rate</code> and caps
            with <code>max_fee_amount</code> = tariff − attendant share.
          </li>
          <li>
            <code>send_payment_with_router</code> has no fee parameters and fails on this route with &ldquo;max_fee_amount is too low for selected route&rdquo;; KARCIS never uses it.
          </li>
          <li>
            Fee updates reach payers by gossip on a timer (default 20 s per hop); KARCIS runs its nodes at 1 s, gives each regulation change an effective time, and wallets wait until
            their graph shows the new fee.
          </li>
        </ol>
      </div>
      <div className="card stack small">
        <h3>Who runs what</h3>
        <table tabIndex={0}>
          <tbody>
            <tr>
              <td>Motorist</td>
              <td>One-way prepaid tIDR channel to the hub (cannot route for others; unspent balance returns on close)</td>
            </tr>
            <tr>
              <td>Hub (operator / city&apos;s bank)</td>
              <td>Public channel to the supervisor; receives motorists&apos; one-way channels; fee 0</td>
            </tr>
            <tr>
              <td>Supervisor</td>
              <td>Own key; public channel to the city; keeps the supervisor share as its fee</td>
            </tr>
            <tr>
              <td>City</td>
              <td>Own key; one public channel to each attendant; its fee is the regulation</td>
            </tr>
            <tr>
              <td>Attendant</td>
              <td>Own key; accepts exactly one inbound channel, from the city (auto-accept off)</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
    </div>
  );
}
