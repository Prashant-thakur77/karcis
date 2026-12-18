import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, ApiError, EXPLORER_TX, outpointTx, rp, short, useLive, ROLE_LABEL, type Point, type Receipt, type Split } from '../api';
import { Feed, Kpi, MockBadge, SplitBar, SplitLegend, Waiting } from '../components';
import { useT } from '../i18n';

interface Quota {
  attendant: string;
  deposit: number;
  enabled: number;
  day: string;
  collected: number;
  met_at: number | null;
}
interface AttendantView {
  point: Point;
  online: boolean;
  heldOnNode: number;
  cashOutRoom: number | null;
  today: { count: number; total: number };
  payments: Receipt[];
  quota: Quota | null;
  split: Split;
}

interface Statement {
  name: string;
  from: string;
  to: string;
  days: { day: string; payments: number; earned: number; motorbikes: number; cars: number }[];
  total: { payments: number; earned: number; activeDays: number };
  digest: string;
  digestRule: string;
}

/** Thirty days of takings, each one a Fiber payment with a public receipt: a record a lender can check. */
function IncomeStatement({ id }: { id: string }) {
  const { data } = useLive<Statement>(`/attendant/${id}/statement?days=30`, 15000);
  if (!data) return null;
  const max = Math.max(1, ...data.days.map((d) => d.earned));
  return (
    <div className="card stack">
      <div className="row between">
        <h3 style={{ margin: 0 }}>Income statement</h3>
        <span className="small muted mono">
          {data.from} → {data.to}
        </span>
      </div>
      <div className="small muted">
        Every line is a Fiber payment with a public receipt, so a lender or a cooperative can check the record instead of taking the attendant's word for it. The digest changes if a payment is
        added or removed, and an edited amount fails against its receipt.
      </div>
      <div className="row" style={{ gap: 28, flexWrap: 'wrap' }}>
        <Kpi label="Earned in 30 days" value={rp(data.total.earned)} color="var(--att)" />
        <Kpi label="Payments" value={String(data.total.payments)} />
        <Kpi label="Days worked" value={String(data.total.activeDays)} />
      </div>
      {data.days.length > 0 && (
        <div className="stmt-bars" role="img" aria-label={`Takings per day, highest ${rp(max)}`}>
          {data.days.map((d) => (
            <div key={d.day} className="stmt-bar" title={`${d.day}: ${rp(d.earned)} from ${d.payments} payments`}>
              <span style={{ height: `${Math.max(4, (d.earned / max) * 100)}%` }} />
              <small>{d.day.slice(5)}</small>
            </div>
          ))}
        </div>
      )}
      <div className="small mono stmt-digest">
        digest {data.digest.slice(0, 16)}…{data.digest.slice(-8)}
      </div>
      <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
        <a className="btn ghost" href={`/api/attendant/${id}/statement.csv`} download>
          Download the statement (CSV)
        </a>
        <a className="btn ghost" href="/verify">
          How a lender checks it
        </a>
      </div>
    </div>
  );
}

/** The most one cash-out can move: the attendant's balance, capped by what the city and supervisor can still forward. */
function cashLimit(d: { heldOnNode: number; cashOutRoom: number | null }) {
  return Math.max(0, Math.min(d.heldOnNode, 50_000, d.cashOutRoom ?? Infinity));
}

export function AttendantPage({ id: fixed, compact = false }: { id?: string; compact?: boolean }) {
  const params = useParams();
  const id = fixed ?? params.id ?? 'attendant-a';
  const { t } = useT();
  const { data, error } = useLive<AttendantView>(`/attendant/${id}`, 4000);
  const [cash, setCash] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function cashOut() {
    if (!data) return;
    const amount = cashLimit(data);
    if (amount <= 0) return;
    setBusy(true);
    setCash(null);
    try {
      const r = await api<{ status: string; bank: { note: string } }>(`/attendant/${id}/cashout`, { amount });
      setCash(r.status === 'Success' ? `Fiber leg done: ${rp(amount)} moved attendant → city → supervisor → hub at fee 0. ${r.bank.note}` : `Cash-out ${r.status}`);
    } catch (e) {
      setCash((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  if (!data) return <Waiting error={error} title="Attendant" />;
  const q = data.quota;
  return (
    <div className="stack">
      {!compact && (
        <div>
          <div className="kicker">Jukir · {data.point.id}</div>
          <h1 className="page-title">
            {data.point.attendantName} · {data.point.street}
          </h1>
        </div>
      )}
      <div className="card">
        <div className="row between">
          <span className={`badge ${data.online ? 'ok' : 'bad'}`}>{data.online ? t('online') : t('offline')}</span>
          <span className="small muted">
            {t('heldOnNode')}: <b className="mono">{rp(data.heldOnNode)}</b>
          </span>
        </div>
        <div style={{ marginTop: 14 }}>
          <Kpi label={t('todayEarnings')} value={rp(data.today.total)} color="var(--att)" />
          <div className="small muted">
            {data.today.count} {t('cars')} · share {data.split.attendant}%{q?.enabled ? ` · quota mode` : ''}
          </div>
        </div>
        {q?.enabled ? (
          <div style={{ marginTop: 12 }}>
            <div className="small">
              City deposit today: <b className="mono">{rp(q.collected)}</b> / {rp(q.deposit)}
            </div>
            <div className="liq" style={{ marginTop: 6 }}>
              <div style={{ width: `${Math.min(100, (q.collected / Math.max(1, q.deposit)) * 100)}%`, background: 'var(--city)' }} />
            </div>
            {q.met_at && <div className="banner ok small" style={{ marginTop: 8 }}>{t('quotaMet')}</div>}
          </div>
        ) : null}
      </div>
      <div className="card">
        <h3>Today</h3>
        <Feed receipts={data.payments.slice(0, compact ? 5 : 30)} show="attendant" />
      </div>
      {!compact && (
        <div className="card stack">
          <div className="row between">
            <h3 style={{ margin: 0 }}>{t('cashOut')}</h3>
            <MockBadge>bank transfer mocked</MockBadge>
          </div>
          <div className="small muted">
            Runs a real Fiber payment from this node back to the hub (attendant → city → supervisor → hub, every reverse hop at fee 0), which refills the channels for tomorrow. The
            bank transfer that follows is simulated.
          </div>
          {data.cashOutRoom !== null && data.cashOutRoom < Math.min(data.heldOnNode, 50_000) && (
            <div className="small muted">
              The city and supervisor can pass on {rp(data.cashOutRoom)} right now. That room grows with every parking payment they forward.
            </div>
          )}
          <button className="btn att" disabled={busy || cashLimit(data) <= 0} onClick={cashOut}>
            {busy ? <span className="spinner" /> : null} {t('cashOut')} ({rp(cashLimit(data))})
          </button>
          {cash && <div className="banner info small">{cash}</div>}
        </div>
      )}
      {!compact && <IncomeStatement id={id} />}
    </div>
  );
}

interface SupervisorView {
  perPoint: { point: Point; count: number; share: number }[];
  total: number;
  heldOnNode: number | null;
  recent: Receipt[];
}

export function SupervisorPage({ compact = false }: { compact?: boolean }) {
  const { data, error, reload } = useLive<SupervisorView>('/supervisor', 4000);
  if (!data) return <Waiting error={error} title="Supervisor" onRetry={reload} />;
  return (
    <div className="stack">
      {!compact && (
        <div>
          <div className="kicker">Korlap · supervisor</div>
          <h1 className="page-title">Supervisor share, paid in the same payment</h1>
        </div>
      )}
      <div className="card">
        <Kpi label="Today" value={rp(data.total)} color="var(--sup)" />
        <div className="small muted">Held on the supervisor&apos;s own node: {rp(data.heldOnNode)}</div>
      </div>
      {!compact && (
        <div className="card">
          <h3>Per point</h3>
          <table tabIndex={0}>
            <thead>
              <tr>
                <th>Point</th>
                <th>Attendant</th>
                <th className="num">Cars</th>
                <th className="num">Share</th>
              </tr>
            </thead>
            <tbody>
              {data.perPoint.map((p) => (
                <tr key={p.point.id}>
                  <td>
                    {p.point.street} <span className="muted small">{p.point.id}</span>
                  </td>
                  <td>{p.point.attendantName}</td>
                  <td className="num">{p.count}</td>
                  <td className="num">{rp(p.share)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="card">
        <h3>Live</h3>
        <Feed receipts={data.recent.slice(0, compact ? 5 : 20)} show="supervisor" />
      </div>
    </div>
  );
}

interface Liquidity {
  from: string;
  to: string | null;
  local: number;
  remote: number;
  capacity: number;
  level: string;
  outpoint: string | null;
}
interface CityView {
  split: Split & { version: number; appliedAt: number };
  pending: Record<string, number> | null;
  history: { version: number; city: number; attendant: number; supervisor: number; effective_at: number; applied_at: number | null; propagated_json: string | null; first_payment_at: number | null }[];
  perPoint: { point: Point; count: number; takings: number; city: number; attendant: number; quota: Quota | null }[];
  total: number;
  heldOnNode: number | null;
  liquidity: Liquidity[];
  gossip: { burst: number; windowMin: number; used: number };
}

const PRESETS: { label: string; split: Split }[] = [
  { label: '50/40/10 (2026)', split: { city: 50, attendant: 40, supervisor: 10 } },
  { label: '40/50/10', split: { city: 40, attendant: 50, supervisor: 10 } },
  { label: '70/20/10 (2025)', split: { city: 70, attendant: 20, supervisor: 10 } },
  { label: '30/60/10', split: { city: 30, attendant: 60, supervisor: 10 } },
];

export function CityPage({ compact = false }: { compact?: boolean }) {
  const { data, error, reload } = useLive<CityView>('/city', 4000);
  const [draft, setDraft] = useState<Split>({ city: 40, attendant: 50, supervisor: 10 });
  const [delay, setDelay] = useState(0);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'bad'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const sum = draft.city + draft.attendant + draft.supervisor;
  const preview = useMemo(() => {
    if (sum !== 100 || draft.attendant < 1) return null;
    return [2000, 5000].map((t) => ({ t, a: (t * draft.attendant) / 100, c: (t * draft.city) / 100, s: (t * draft.supervisor) / 100 }));
  }, [draft, sum]);

  async function applySplit() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ version: number; effectiveAt: number; resetsAt?: number }>('/city/split', { ...draft, effectiveInSec: delay });
      const wib = (t: number) => new Date(t).toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta' });
      setMsg({ kind: 'ok', text: `Split v${r.version} scheduled for ${wib(r.effectiveAt)} WIB. At that time the city node calls update_channel on each attendant channel; wallets wait until their graph shows the new fee.${r.resetsAt ? ` This demo is shared, so it goes back to 50/40/10 at ${wib(r.resetsAt)} WIB.` : ''}` });
      reload();
    } catch (e) {
      setMsg({ kind: 'bad', text: (e as ApiError).message });
    } finally {
      setBusy(false);
    }
  }

  async function setQuota(attendant: string, deposit: number, enabled: boolean) {
    try {
      await api('/city/quota', { attendant, deposit, enabled });
      reload();
    } catch (e) {
      setMsg({ kind: 'bad', text: (e as ApiError).message });
    }
  }

  async function redeem(from: 'city' | 'supervisor') {
    try {
      const r = await api<{ status: string; bank: { note: string } }>('/city/redeem', { from, amount: 10_000 });
      setMsg({ kind: 'ok', text: `Redeemed Rp10.000 from ${from} to the hub over Fiber (${r.status}). ${r.bank.note}` });
      reload();
    } catch (e) {
      setMsg({ kind: 'bad', text: (e as ApiError).message });
    }
  }

  if (!data) return <Waiting error={error} title="City console" onRetry={reload} />;
  return (
    <div className="stack">
      {!compact && (
        <div>
          <div className="kicker">Dinas Perhubungan · city transport agency</div>
          <h1 className="page-title">The regulation is the fee</h1>
          <p className="lede">The city&apos;s share is the routing fee its node charges. Change the regulation here and the next car pays the new split.</p>
        </div>
      )}
      <div className="grid g3">
        <div className="card">
          <Kpi label="City share today" value={rp(data.total)} color="var(--city)" />
          <div className="small muted">On the city&apos;s own node: {rp(data.heldOnNode)}</div>
        </div>
        <div className="card">
          <div className="kpi-label">Current split · v{data.split.version}</div>
          <div className="mono" style={{ fontSize: 28, fontWeight: 700 }}>
            {data.split.city}/{data.split.attendant}/{data.split.supervisor}
          </div>
          <div className="small muted">city / attendant / supervisor</div>
          <div style={{ marginTop: 8 }}>
            <SplitBar shares={{ attendant: data.split.attendant, city: data.split.city, supervisor: data.split.supervisor }} />
          </div>
        </div>
        {!compact && <div className="card">
          <div className="kpi-label">Fee updates (gossip budget)</div>
          <div className="mono" style={{ fontSize: 28, fontWeight: 700 }}>
            {data.gossip.used}/{data.gossip.burst}
          </div>
          <div className="small muted">per channel in {data.gossip.windowMin} min. Fiber spreads a burst of 10, then one a minute, so KARCIS refuses more.</div>
        </div>}
      </div>

      {!compact && (
        <div className="card stack">
          <h3>Split editor</h3>
          <div className="row wrap">
            {PRESETS.map((p) => (
              <button key={p.label} className="btn ghost" onClick={() => setDraft(p.split)}>
                {p.label}
              </button>
            ))}
          </div>
          <div className="grid g4">
            {(['city', 'attendant', 'supervisor'] as const).map((k) => (
              <label key={k} className="field">
                {k} %
                <input type="number" min={0} max={100} value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: Number(e.target.value) })} />
              </label>
            ))}
            <label className="field">
              takes effect in (seconds)
              <input type="number" min={0} max={3600} value={delay} onChange={(e) => setDelay(Number(e.target.value))} />
            </label>
          </div>
          {sum !== 100 ? (
            <div className="banner warn small">The split must add up to 100 (now {sum}).</div>
          ) : (
            preview && (
              <table tabIndex={0}>
                <thead>
                  <tr>
                    <th>Tariff</th>
                    <th className="num">Attendant</th>
                    <th className="num">City</th>
                    <th className="num">Supervisor</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.map((p) => (
                    <tr key={p.t}>
                      <td>{rp(p.t)}</td>
                      <td className="num">{rp(p.a)}</td>
                      <td className="num">{rp(p.c)}</td>
                      <td className="num">{rp(p.s)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}
          <button className="btn primary" disabled={busy || sum !== 100 || Boolean(data.pending)} onClick={applySplit}>
            {busy ? <span className="spinner" /> : null} Change the regulation
          </button>
          {data.pending && <div className="banner warn small">A change is scheduled for {new Date(Number(data.pending.effective_at)).toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta' })} WIB.</div>}
          {msg && <div className={`banner ${msg.kind} small`}>{msg.text}</div>}
        </div>
      )}

      {compact ? (
        <div className="card">
          <h3>Per point</h3>
          {data.perPoint.map((p) => (
            <div key={p.point.id} className="row between small" style={{ padding: '4px 0' }}>
              <span>{p.point.street}</span>
              <b className="mono">{rp(p.city)}</b>
            </div>
          ))}
        </div>
      ) : (
      <div className="card">
        <h3>Revenue per point today</h3>
        <div className="scroll-x">
          <table tabIndex={0}>
            <thead>
              <tr>
                <th>Point</th>
                <th className="num">Cars</th>
                <th className="num">Digital takings</th>
                <th className="num">City</th>
                <th className="num">Attendant</th>
                {!compact && <th>Quota mode (daily deposit)</th>}
              </tr>
            </thead>
            <tbody>
              {data.perPoint.map((p) => (
                <tr key={p.point.id}>
                  <td>
                    {p.point.street}
                    <div className="tiny muted">
                      {p.point.id} · {p.point.attendantName}
                    </div>
                  </td>
                  <td className="num">{p.count}</td>
                  <td className="num">{rp(p.takings)}</td>
                  <td className="num">{rp(p.city)}</td>
                  <td className="num">{rp(p.attendant)}</td>
                  {!compact && (
                    <td>
                      <QuotaControl attendant={p.point.attendant} quota={p.quota} onSet={setQuota} />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!compact && (
          <div className="row" style={{ marginTop: 10 }}>
            <a className="btn ghost" href="/api/city/audit.csv">
              Download audit CSV
            </a>
          </div>
        )}
      </div>
      )}

      {!compact && (
        <>
          <LiquidityCard rows={data.liquidity} />
          <div className="card stack">
            <div className="row between">
              <h3 style={{ margin: 0 }}>Redeem to the bank</h3>
              <MockBadge>bank leg mocked</MockBadge>
            </div>
            <div className="small muted">Sends tIDR back to the hub over Fiber at fee 0, which refills the hub → supervisor → city channels.</div>
            <div className="row">
              <button className="btn" onClick={() => redeem('city')}>
                Redeem Rp10.000 (city)
              </button>
              <button className="btn" onClick={() => redeem('supervisor')}>
                Redeem Rp10.000 (supervisor)
              </button>
            </div>
          </div>
          <div className="card">
            <h3>Regulation history</h3>
            <table tabIndex={0}>
              <thead>
                <tr>
                  <th>v</th>
                  <th>Split</th>
                  <th>Effective</th>
                  <th className="num">Reached wallets</th>
                  <th className="num">First payment</th>
                </tr>
              </thead>
              <tbody>
                {data.history.map((h) => {
                  const prop = h.propagated_json ? (JSON.parse(h.propagated_json) as Record<string, number | null>) : null;
                  const max = prop ? Math.max(...Object.values(prop).map((x) => x ?? Infinity)) : null;
                  return (
                    <tr key={h.version}>
                      <td className="mono">v{h.version}</td>
                      <td className="mono">
                        {h.city}/{h.attendant}/{h.supervisor}
                      </td>
                      <td className="small">{h.applied_at ? new Date(h.applied_at).toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta' }) : `scheduled ${new Date(h.effective_at).toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta' })}`}</td>
                      <td className="num">{max === null ? '–' : Number.isFinite(max) ? `${(max / 1000).toFixed(1)} s` : 'not yet'}</td>
                      <td className="num">{h.first_payment_at && h.applied_at ? `+${((h.first_payment_at - h.applied_at) / 1000).toFixed(1)} s` : '–'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function QuotaControl({ attendant, quota, onSet }: { attendant: string; quota: Quota | null; onSet: (a: string, d: number, e: boolean) => void }) {
  const [dep, setDep] = useState(quota?.deposit ?? 20_000);
  const on = Boolean(quota?.enabled);
  return (
    <div className="row wrap" style={{ gap: 6 }}>
      <input type="number" value={dep} min={0} step={1000} onChange={(e) => setDep(Number(e.target.value))} style={{ width: 110 }} aria-label="deposit" />
      <button className={`btn ${on ? 'primary' : 'ghost'}`} style={{ padding: '6px 10px' }} onClick={() => onSet(attendant, dep, !on)}>
        {on ? 'On' : 'Off'}
      </button>
      {on && quota && (
        <span className="tiny muted">
          {rp(quota.collected)} / {rp(quota.deposit)} {quota.met_at ? '· met, city fee 0' : ''}
        </span>
      )}
    </div>
  );
}

export function LiquidityCard({ rows }: { rows: Liquidity[] }) {
  return (
    <div className="card">
      <h3>Channel liquidity (forward direction)</h3>
      <div className="stack">
        {rows.map((l, i) => (
          <div key={i}>
            <div className="row between small">
              <span>
                {ROLE_LABEL[l.from] ?? l.from} → {l.to ? ROLE_LABEL[l.to] ?? l.to : '?'}{' '}
                {l.outpoint && (
                  <a className="tiny muted mono" href={EXPLORER_TX + outpointTx(l.outpoint)} target="_blank" rel="noreferrer">
                    {short(l.outpoint, 6)}
                  </a>
                )}
              </span>
              <span className="mono">
                {rp(l.local)} <span className={`badge ${l.level === 'ok' ? 'ok' : l.level === 'low' ? 'warn' : 'bad'}`}>{l.level === 'ok' ? 'ok' : l.level === 'low' ? 'needs refilling soon' : l.level}</span>
              </span>
            </div>
            <div className={`liq ${l.level}`}>
              <div style={{ width: `${l.capacity ? (l.local / l.capacity) * 100 : 0}%` }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

interface OperatorView {
  nodes: { role: string; pubkey: string | null; online: boolean }[];
  liquidity: Liquidity[];
  transfers: { hash: string; kind: string; from_role: string; amount: number; status: string; created_at: number }[];
}

export function OperatorPage() {
  const { data, error, reload } = useLive<OperatorView>('/operator', 5000);
  if (!data) return <Waiting error={error} title="Operator" onRetry={reload} />;
  return (
    <div className="stack">
      <div>
        <div className="kicker">Operator · city&apos;s bank · hub</div>
        <h1 className="page-title">Nodes, liquidity and redemptions</h1>
      </div>
      <div className="card">
        <h3>Nodes (each party has its own key)</h3>
        <table tabIndex={0}>
          <thead>
            <tr>
              <th>Role</th>
              <th>Status</th>
              <th>Node public key</th>
            </tr>
          </thead>
          <tbody>
            {data.nodes.map((n) => (
              <tr key={n.role}>
                <td>{ROLE_LABEL[n.role] ?? n.role}</td>
                <td>
                  <span className={`badge ${n.online ? 'ok' : 'bad'}`}>{n.online ? 'online' : 'offline'}</span>
                </td>
                <td className="mono tiny" style={{ wordBreak: 'break-all' }}>
                  {n.pubkey ?? '–'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <LiquidityCard rows={data.liquidity} />
      <div className="card">
        <h3>Cash-outs and redemptions</h3>
        {data.transfers.length === 0 && <div className="muted small">None yet.</div>}
        <table tabIndex={0}>
          <tbody>
            {data.transfers.map((t) => (
              <tr key={t.hash}>
                <td>{new Date(t.created_at).toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta' })}</td>
                <td>{t.kind}</td>
                <td>{ROLE_LABEL[t.from_role] ?? t.from_role}</td>
                <td className="num">{rp(t.amount)}</td>
                <td>{t.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export { SplitLegend };
