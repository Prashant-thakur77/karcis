import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, ApiError, EXPLORER_TX, matchCode, outpointTx, rp, short, useEvents, useLive, wib, ROLE_LABEL, type Point, type Receipt, type Split } from '../api';
import { QrSheet } from '../vest';
import { DISPUTE_STATUS, REASON_LABEL, type Dispute } from '../disputes';
import { Feed, Kpi, MockBadge, SplitBar, SplitLegend, Waiting } from '../components';
import { useServerText, useT } from '../i18n';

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
  today: { count: number; total: number; refunded?: number };
  payments: Receipt[];
  disputes?: (Dispute & { receipt: Receipt | null })[];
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
  const { t } = useT();
  if (!data) return null;
  const max = Math.max(1, ...data.days.map((d) => d.earned));
  return (
    <div className="card stack">
      <div className="row between">
        <h3 style={{ margin: 0 }}>{t('incomeStatement')}</h3>
        <span className="small muted mono">
          {data.from} → {data.to}
        </span>
      </div>
      <div className="small muted">{t('incomeWhy')}</div>
      <div className="row" style={{ gap: 28, flexWrap: 'wrap' }}>
        <Kpi label={t('earned30')} value={rp(data.total.earned)} color="var(--att)" />
        <Kpi label={t('payments')} value={String(data.total.payments)} />
        <Kpi label={t('daysWorked')} value={String(data.total.activeDays)} />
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
          {t('downloadStatement')}
        </a>
        <a className="btn ghost" href="/verify">
          {t('howLenderChecks')}
        </a>
      </div>
    </div>
  );
}

/** A short rising tone, made in the browser: no sound file to load. */
function chime() {
  try {
    const ctx = new AudioContext();
    [880, 1320].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.12);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + i * 0.12 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.12 + 0.25);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.12);
      o.stop(ctx.currentTime + i * 0.12 + 0.3);
    });
    setTimeout(() => void ctx.close(), 800);
  } catch {
    /* no audio: the banner and vibration still show it */
  }
}

/** The moment money lands: big enough to read at arm's length on the kerb, with the code the motorist also sees. */
function LandedFlash({ receipt, onDone }: { receipt: Receipt; onDone: () => void }) {
  const { t } = useT();
  useEffect(() => {
    const timer = setTimeout(onDone, 8000);
    return () => clearTimeout(timer);
  }, [receipt.paymentHash, onDone]);
  return (
    <button className="paid-flash" onClick={onDone} aria-live="assertive">
      <span className="paid-flash-word">
        {t('justPaid')} +{rp(receipt.shares.attendant)}
      </span>
      <span className="paid-flash-meta">
        {receipt.vehicleClass === 'car' ? 'Mobil' : 'Motor'} · {wib(receipt.paidAt ?? receipt.startedAt)} · {t('matchCode')} <b className="mono">{matchCode(receipt.paymentHash)}</b>
      </span>
    </button>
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
  const st = useServerText();
  const { data, error } = useLive<AttendantView>(`/attendant/${id}`, 4000);
  const [cash, setCash] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [qr, setQr] = useState(false);
  const [landed, setLanded] = useState<Receipt | null>(null);
  const [sound, setSound] = useState(() => localStorage.getItem('karcis-sound') === '1');
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const { data: config } = useLive<{ tariffs: { motorbike: number; car: number } }>(compact ? null : '/config', 60_000);
  useEvents((e) => {
    if (compact || e.type !== 'payment' || e.receipt.attendant !== id || e.receipt.status !== 'Success') return;
    setLanded(e.receipt);
    setQr(false);
    navigator.vibrate?.([120, 60, 120]);
    if (soundRef.current) chime();
  });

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
      setCash(st((e as ApiError).message));
    } finally {
      setBusy(false);
    }
  }

  if (!data) return <Waiting error={error} title="Attendant" notFound={/invalid|not.?found/i.test(error ?? '')} />;
  const q = data.quota;
  const canCash = cashLimit(data);
  return (
    <div className="stack">
      {!compact && (
        <div className="row between wrap" style={{ alignItems: 'flex-end' }}>
          <div>
            <div className="kicker">Jukir · {data.point.id}</div>
            <h1 className="page-title">
              {data.point.attendantName} · {data.point.street}
            </h1>
          </div>
          <div className="row wrap">
            <button className="btn primary big-tap" onClick={() => setQr(true)}>
              {t('showQr')}
            </button>
            <label className="row small" style={{ gap: 6 }}>
              <input
                type="checkbox"
                checked={sound}
                onChange={(e) => {
                  setSound(e.target.checked);
                  localStorage.setItem('karcis-sound', e.target.checked ? '1' : '0');
                  if (e.target.checked) chime();
                }}
              />
              {t('sound')}
            </label>
          </div>
        </div>
      )}
      {landed && <LandedFlash receipt={landed} onDone={() => setLanded(null)} />}
      {qr && config && <QrSheet point={data.point} tariffs={config.tariffs} onClose={() => setQr(false)} />}
      {!compact && (
        <div className="card stack money-card">
          <h3 style={{ margin: 0 }}>{t('yourMoney')}</h3>
          <div className="money-grid">
            <Kpi label={t('earnedToday')} value={rp(data.today.total)} color="var(--att)" />
            <Kpi label={t('canCashOut')} value={rp(canCash)} />
            <Kpi label={t('onYourNode')} value={rp(data.heldOnNode)} />
          </div>
          {canCash < data.heldOnNode && (
            <div className="small muted">
              {t('whyWait')} {t('whyWait2')}
            </div>
          )}
          {!!data.today.refunded && (
            <div className="small" style={{ color: 'var(--warn)' }}>
              {data.today.refunded} {t('refundedToday')}
            </div>
          )}
        </div>
      )}
      <div className="card">
        <div className="row between">
          <span className={`badge ${data.online ? 'ok' : 'bad'}`}>{data.online ? t('online') : t('offline')}</span>
          {compact && (
            <span className="small muted">
              {t('heldOnNode')}: <b className="mono">{rp(data.heldOnNode)}</b>
            </span>
          )}
        </div>
        <div style={{ marginTop: compact ? 14 : 8 }}>
          {compact && <Kpi label={t('todayEarnings')} value={rp(data.today.total)} color="var(--att)" />}
          <div className="small muted">
            {data.today.count} {t('vehicles')} · {t('share')} {data.split.attendant}%{q?.enabled ? ` · quota mode` : ''}
          </div>
        </div>
        {q?.enabled ? (
          <div style={{ marginTop: 12 }}>
            <div className="small">
              {t('cityDeposit')}: <b className="mono">{rp(q.collected)}</b> / {rp(q.deposit)}
            </div>
            <div className="liq" style={{ marginTop: 6 }}>
              <div style={{ width: `${Math.min(100, (q.collected / Math.max(1, q.deposit)) * 100)}%`, background: 'var(--city)' }} />
            </div>
            {q.met_at && <div className="banner ok small" style={{ marginTop: 8 }}>{t('quotaMet')}</div>}
          </div>
        ) : null}
      </div>
      <div className="card">
        <h3>{t('today')}</h3>
        {!compact && <div className="small muted" style={{ marginBottom: 6 }}>{t('codeHint')}</div>}
        <Feed receipts={data.payments.slice(0, compact ? 5 : 30)} show="attendant" />
      </div>
      {!compact && <AttendantReports id={id} disputes={data.disputes ?? []} />}
      {!compact && (
        <div className="card stack">
          <div className="row between">
            <h3 style={{ margin: 0 }}>{t('cashOut')}</h3>
            <MockBadge>bank transfer mocked</MockBadge>
          </div>
          <div className="small muted">{t('cashOutHow')}</div>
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

/** Reports against this attendant's payments, with one answer each before the city decides. */
function AttendantReports({ id, disputes }: { id: string; disputes: (Dispute & { receipt: Receipt | null })[] }) {
  const { t } = useT();
  const st = useServerText();
  const [draft, setDraft] = useState<Record<number, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  async function send(d: Dispute) {
    const reply = (draft[d.id] ?? '').trim();
    if (reply.length < 2) return;
    setBusy(d.id);
    setMsg(null);
    try {
      await api(`/disputes/${d.id}/reply`, { attendant: id, reply });
      setDraft((x) => ({ ...x, [d.id]: '' }));
    } catch (e) {
      setMsg(st((e as ApiError).message));
    } finally {
      setBusy(null);
    }
  }
  const open = disputes.filter((d) => d.status === 'open').length;
  return (
    <div className="card stack">
      <h3 style={{ margin: 0 }}>
        {t('reportsTitle')} {open > 0 && <span className="badge warn">{open}</span>}
      </h3>
      <div className="small muted">{t('reportsWhy')}</div>
      {disputes.length === 0 && <div className="small muted">{t('noReports')}</div>}
      {disputes.slice(0, 8).map((d) => (
        <div key={d.id} className="dispute-row">
          <div style={{ flex: 1, minWidth: 0 }}>
            <a href={`/receipts/${d.paymentHash}`} className="mono">
              {matchCode(d.paymentHash)}
            </a>{' '}
            · {d.receipt ? `${rp(d.receipt.shares.attendant)} · ${wib(d.receipt.startedAt)}` : ''}
            <div className="small">{REASON_LABEL[d.reason] ?? d.reason}</div>
            {d.note && <div className="small muted">“{d.note}”</div>}
            {d.attendantReply ? (
              <div className="small">
                {t('yourAnswer')}: “{d.attendantReply}”
              </div>
            ) : d.status === 'open' ? (
              <form
                className="row wrap"
                style={{ marginTop: 6 }}
                onSubmit={(e) => {
                  e.preventDefault();
                  void send(d);
                }}
              >
                <input
                  aria-label={t('yourAnswer')}
                  maxLength={300}
                  placeholder={t('answerPlaceholder')}
                  value={draft[d.id] ?? ''}
                  onChange={(e) => setDraft((x) => ({ ...x, [d.id]: e.target.value }))}
                  style={{ flex: 1, minWidth: 180 }}
                />
                <button className="btn" disabled={busy !== null || (draft[d.id] ?? '').trim().length < 2}>
                  {busy === d.id ? <span className="spinner" /> : null} {t('sendAnswer')}
                </button>
              </form>
            ) : null}
          </div>
          <span className={`badge ${d.status === 'refunded' ? 'warn' : d.status === 'rejected' ? 'ok' : 'warn'}`}>{DISPUTE_STATUS[d.status] ?? d.status}</span>
        </div>
      ))}
      {msg && <div className="banner bad small">{msg}</div>}
    </div>
  );
}

/** "19 Dec 16.16" in Surabaya time, for records that span days. */
function wibDateTime(t: number) {
  return new Date(t).toLocaleString('en-GB', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

interface SupervisorView {
  day?: string;
  isToday?: boolean;
  perPoint: { point: Point; count: number; motorbikes?: number; cars?: number; share: number; lastPaidAt?: number | null; online?: boolean; openComplaints?: number }[];
  total: number;
  heldOnNode: number | null;
  recent: Receipt[];
}

export function SupervisorPage({ compact = false }: { compact?: boolean }) {
  const { t, lang } = useT();
  const st = useServerText();
  const todayWib = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
  const [day, setDay] = useState('');
  const { data, error, reload } = useLive<SupervisorView>(`/supervisor${day && day !== todayWib ? `?day=${day}` : ''}`, 4000);
  const [redeemMsg, setRedeemMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [redeeming, setRedeeming] = useState(false);
  async function redeem() {
    setRedeeming(true);
    setRedeemMsg(null);
    try {
      const r = await api<{ status: string; bank: { note: string } }>('/city/redeem', { from: 'supervisor', amount: 10_000 });
      setRedeemMsg({ ok: r.status === 'Success', text: r.status === 'Success' ? `Rp10.000 → hub (Fiber ${r.status}). ${r.bank.note}` : `Fiber ${r.status}` });
      reload();
    } catch (e) {
      setRedeemMsg({ ok: false, text: st((e as ApiError).message) });
    } finally {
      setRedeeming(false);
    }
  }
  if (!data) return <Waiting error={error} title="Supervisor" onRetry={reload} />;
  return (
    <div className="stack">
      {!compact && (
        <div>
          <div className="kicker">Korlap · supervisor</div>
          <h1 className="page-title">{t('supTitle')}</h1>
        </div>
      )}
      <div className="card">
        {!compact && (
          <div className="row wrap" style={{ gap: 8, marginBottom: 8, alignItems: 'flex-end' }}>
            <label className="field" style={{ maxWidth: 200 }}>
              {lang === 'id' ? 'Hari (WIB)' : 'Day (WIB)'}
              <input type="date" value={day || todayWib} max={todayWib} onChange={(e) => setDay(e.target.value)} />
            </label>
            {data.isToday === false && (
              <button className="btn ghost" onClick={() => setDay('')}>
                {lang === 'id' ? 'Kembali ke hari ini' : 'Back to today'}
              </button>
            )}
          </div>
        )}
        <Kpi label={data.isToday === false ? `${lang === 'id' ? 'Masuk pada' : 'Earned on'} ${data.day}` : t('earnedToday')} value={rp(data.total)} color="var(--sup)" />
        <div className="small muted">
          {rp(data.heldOnNode)}: {t('supHeld')}
        </div>
        {!compact && (
          <div className="row wrap" style={{ marginTop: 10 }}>
            <button className="btn" disabled={redeeming || (data.heldOnNode ?? 0) < 10_000} onClick={redeem}>
              {redeeming ? <span className="spinner" /> : null} {lang === 'id' ? 'Tarik Rp10.000 ke bank' : 'Redeem Rp10.000 to the bank'}
            </button>
            <MockBadge>{lang === 'id' ? 'transfer bank disimulasikan' : 'bank leg mocked'}</MockBadge>
          </div>
        )}
        {redeemMsg && <div className={`banner ${redeemMsg.ok ? 'ok' : 'bad'} small`}>{redeemMsg.text}</div>}
      </div>
      {!compact && (
        <div className="card">
          <h3>{t('perPoint')}</h3>
          <div className="scroll-x">
            <table tabIndex={0} className="cards-sm">
              <thead>
                <tr>
                  <th>{t('point')}</th>
                  <th>{t('attendant')}</th>
                  <th className="num">Motor</th>
                  <th className="num">Mobil</th>
                  <th className="num">{t('share')}</th>
                  <th className="num">{t('complaints')}</th>
                  <th>{t('lastPaid')}</th>
                </tr>
              </thead>
              <tbody>
                {data.perPoint.map((p) => {
                  const idleMin = p.lastPaidAt ? Math.floor((Date.now() - p.lastPaidAt) / 60_000) : null;
                  return (
                    <tr key={p.point.id}>
                      <td data-label={t('point')}>
                        {p.point.street} <span className="muted small">{p.point.id}</span>
                      </td>
                      <td data-label={t('attendant')}>
                        <span className={`dot ${p.online === false ? 'bad' : 'ok'}`} aria-hidden="true" /> {p.point.attendantName}
                        {p.online === false && <span className="small" style={{ color: 'var(--bad)' }}> · {t('nodeOffline')}</span>}
                      </td>
                      <td className="num" data-label="Motor">{p.motorbikes ?? p.count}</td>
                      <td className="num" data-label="Mobil">{p.cars ?? 0}</td>
                      <td className="num" data-label={t('share')}>{rp(p.share)}</td>
                      <td className="num" data-label={t('complaints')}>
                        {p.openComplaints ? <span className="badge warn">{p.openComplaints}</span> : 0}
                      </td>
                      <td className="small" data-label={t('lastPaid')}>
                        {p.lastPaidAt ? wib(p.lastPaidAt) : data.isToday === false ? '–' : t('noneToday')}
                        {data.isToday !== false && idleMin !== null && idleMin >= 120 && <span style={{ color: 'var(--warn)' }}> · {t('quiet')} {Math.floor(idleMin / 60)} h</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="small muted">{t('quietHint')}</div>
        </div>
      )}
      <div className="card">
        <h3>{t('live')}</h3>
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
  const { lang } = useT();
  const L = (id: string, en: string) => (lang === 'id' ? id : en);
  const [draft, setDraft] = useState<Split>({ city: 50, attendant: 40, supervisor: 10 });
  const [touched, setTouched] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [delay, setDelay] = useState(0);
  // Start the editor from the split in force, so one stray tap can't change the regulation.
  useEffect(() => {
    if (data && !touched) setDraft({ city: data.split.city, attendant: data.split.attendant, supervisor: data.split.supervisor });
  }, [data, touched]);
  const edit = (d: Split) => {
    setTouched(true);
    setConfirming(false);
    setDraft(d);
  };
  const [msg, setMsg] = useState<{ kind: 'ok' | 'bad'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const sum = draft.city + draft.attendant + draft.supervisor;
  const preview = useMemo(() => {
    if (sum !== 100 || draft.attendant < 1) return null;
    const cur = data?.split;
    return [2000, 5000].map((t) => ({
      t,
      a: (t * draft.attendant) / 100,
      c: (t * draft.city) / 100,
      s: (t * draft.supervisor) / 100,
      a0: cur ? (t * cur.attendant) / 100 : null,
      c0: cur ? (t * cur.city) / 100 : null,
      s0: cur ? (t * cur.supervisor) / 100 : null,
    }));
  }, [draft, sum, data?.split]);
  const unchanged = data ? draft.city === data.split.city && draft.attendant === data.split.attendant && draft.supervisor === data.split.supervisor : true;

  async function applySplit() {
    setConfirming(false);
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ version: number; effectiveAt: number; resetsAt?: number }>('/city/split', { ...draft, effectiveInSec: delay });
      const wib = (t: number) => new Date(t).toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta' });
      setMsg({ kind: 'ok', text: `Split v${r.version} scheduled for ${wib(r.effectiveAt)} WIB. At that time the city node calls update_channel on each attendant channel; wallets wait until their graph shows the new fee.${r.resetsAt ? ` This demo is shared, so it goes back to 50/40/10 at ${wib(r.resetsAt)} WIB.` : ''}` });
      setTouched(false);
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

  const [redeemAmt, setRedeemAmt] = useState(10_000);
  async function redeem(from: 'city' | 'supervisor') {
    try {
      const r = await api<{ status: string; bank: { note: string } }>('/city/redeem', { from, amount: redeemAmt });
      setMsg(
        r.status === 'Success'
          ? { kind: 'ok', text: `${rp(redeemAmt)} → hub over Fiber (${r.status}). ${r.bank.note}` }
          : { kind: 'bad', text: `Fiber ${r.status}: nothing reached the bank.` },
      );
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
          <h1 className="page-title">{L('Peraturannya adalah tarifnya', 'The regulation is the fee')}</h1>
          <p className="lede">
            {L(
              'Bagian Pemkot adalah biaya routing yang ditarik node-nya. Ubah peraturan di sini dan kendaraan berikutnya membayar pembagian baru.',
              "The city's share is the routing fee its node charges. Change the regulation here and the next car pays the new split.",
            )}
          </p>
        </div>
      )}
      <div className="grid g3">
        <div className="card">
          <Kpi label={L('Bagian Pemkot hari ini', 'City share today')} value={rp(data.total)} color="var(--city)" />
          <div className="small muted">
            {L('Di node Pemkot sendiri', "On the city's own node")}: {rp(data.heldOnNode)}
          </div>
        </div>
        <div className="card">
          <div className="kpi-label">
            {L('Pembagian berlaku', 'Current split')} · v{data.split.version}
          </div>
          <div className="mono" style={{ fontSize: 28, fontWeight: 700 }}>
            {data.split.city}/{data.split.attendant}/{data.split.supervisor}
          </div>
          <div className="small muted">{L('Pemkot / jukir / korlap', 'city / attendant / supervisor')}</div>
          <div style={{ marginTop: 8 }}>
            <SplitBar shares={{ attendant: data.split.attendant, city: data.split.city, supervisor: data.split.supervisor }} />
          </div>
        </div>
        {!compact && <div className="card">
          <div className="kpi-label">
            {L('Perubahan pembagian dalam', 'Split changes in the last')} {data.gossip.windowMin} min
          </div>
          <div className="mono" style={{ fontSize: 28, fontWeight: 700 }}>
            {data.gossip.used}/{data.gossip.burst}
          </div>
          <div className="small muted">
            {L(
              `Jaringan meneruskan paling banyak ${data.gossip.burst} perubahan tarif sekaligus, lalu satu per menit, jadi KARCIS menahan Pemkot di batas itu.`,
              `The network passes on up to ${data.gossip.burst} fee changes at once, then one a minute, so KARCIS stops the city at that limit.`,
            )}
          </div>
        </div>}
      </div>

      {!compact && (
        <div className="card stack">
          <h3>{L('Ubah pembagian', 'Split editor')}</h3>
          <div className="row wrap">
            {PRESETS.map((p) => (
              <button key={p.label} className="btn ghost" onClick={() => edit(p.split)}>
                {p.label}
              </button>
            ))}
          </div>
          <div className="grid g4">
            {(['city', 'attendant', 'supervisor'] as const).map((k) => (
              <label key={k} className="field">
                {L({ city: 'Pemkot', attendant: 'Jukir', supervisor: 'Korlap' }[k], k)} %
                <input type="number" min={0} max={100} value={draft[k]} onChange={(e) => edit({ ...draft, [k]: Number(e.target.value) })} />
              </label>
            ))}
            <label className="field">
              {L('berlaku dalam (detik)', 'takes effect in (seconds)')}
              <input type="number" min={0} max={3600} value={delay} onChange={(e) => setDelay(Number(e.target.value))} />
            </label>
          </div>
          {sum !== 100 ? (
            <div className="banner warn small">
              {L('Jumlahnya harus 100', 'The split must add up to 100')} ({L('sekarang', 'now')} {sum}).
            </div>
          ) : (
            preview && (
              <div className="scroll-x">
                <table tabIndex={0} className="cards-sm">
                  <thead>
                    <tr>
                      <th>Tariff</th>
                      <th className="num">{L('Jukir', 'Attendant')}</th>
                      <th className="num">{L('Pemkot', 'City')}</th>
                      <th className="num">Supervisor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.map((p) => (
                      <tr key={p.t}>
                        <td data-label="Tariff">{rp(p.t)}</td>
                        {([['a', 'a0', 'Attendant'], ['c', 'c0', 'City'], ['s', 's0', 'Supervisor']] as const).map(([n, o, label]) => (
                          <td key={n} className="num" data-label={label}>
                            {p[o] !== null && p[o] !== p[n] && <span className="muted small" style={{ textDecoration: 'line-through' }}>{rp(p[o])} </span>}
                            {rp(p[n])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}
          {!confirming ? (
            <button className="btn primary" disabled={busy || sum !== 100 || unchanged || Boolean(data.pending)} onClick={() => setConfirming(true)}>
              {busy ? <span className="spinner" /> : null} {unchanged ? L('Ini pembagian yang berlaku', 'This is the split in force') : L('Tinjau perubahan', 'Review the change')}
            </button>
          ) : (
            <div className="banner warn stack" role="alertdialog" aria-label="Confirm the new split">
              <div>
                {L('Ubah peraturan dari', 'Change the regulation from')} <b className="mono">{data.split.city}/{data.split.attendant}/{data.split.supervisor}</b>{' '}
                {L('menjadi', 'to')} <b className="mono">{draft.city}/{draft.attendant}/{draft.supervisor}</b> ({L('Pemkot/jukir/korlap', 'city/attendant/supervisor')})
                {delay ? L(`, dalam ${delay} detik`, `, in ${delay} s`) : L(', sekarang', ', now')}?{' '}
                {L(
                  'Setiap pembayaran sesudahnya membayar bagian baru. Demo ini dipakai bersama, jadi kembali ke 50/40/10 setelah 15 menit.',
                  'Every payment after that pays the new shares. The demo is shared, so it goes back to 50/40/10 after 15 minutes.',
                )}
              </div>
              <div className="row wrap">
                <button className="btn primary" autoFocus onClick={applySplit}>
                  {L('Ya, ubah', 'Yes, change it')}
                </button>
                <button className="btn ghost" onClick={() => setConfirming(false)}>
                  {L('Batal', 'Cancel')}
                </button>
              </div>
            </div>
          )}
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
        <h3>{L('Pendapatan per titik hari ini', 'Revenue per point today')}</h3>
        <div className="scroll-x">
          <table tabIndex={0} className="cards-sm">
            <thead>
              <tr>
                <th>Point</th>
                <th className="num">{L('Kendaraan', 'Vehicles')}</th>
                <th className="num">{L('Pendapatan digital', 'Digital takings')}</th>
                <th className="num">{L('Pemkot', 'City')}</th>
                <th className="num">{L('Jukir', 'Attendant')}</th>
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
                  <td className="num" data-label={L('Kendaraan', 'Vehicles')}>{p.count}</td>
                  <td className="num" data-label={L('Pendapatan digital', 'Digital takings')}>{rp(p.takings)}</td>
                  <td className="num" data-label={L('Pemkot', 'City')}>{rp(p.city)}</td>
                  <td className="num" data-label={L('Jukir', 'Attendant')}>{rp(p.attendant)}</td>
                  {!compact && (
                    <td data-label="Quota mode">
                      <QuotaControl attendant={p.point.attendant} quota={p.quota} onSet={setQuota} />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!compact && (
          <AuditExport />
        )}
      </div>
      )}

      {!compact && <DisputeQueue />}

      {!compact && (
        <>
          <LiquidityCard rows={data.liquidity.filter((l) => !l.from.startsWith('motorist'))} note="The route the city's share travels. Motorist wallets are the operator's to refill and are listed on the operator page." />
          <div className="card stack">
            <div className="row between">
              <h3 style={{ margin: 0 }}>{L('Tarik ke bank', 'Redeem to the bank')}</h3>
              <MockBadge>{L('transfer bank disimulasikan', 'bank leg mocked')}</MockBadge>
            </div>
            <div className="small muted">
              {L(
                'Mengirim tIDR kembali ke hub lewat Fiber tanpa biaya, yang mengisi ulang kanal hub → korlap → Pemkot. Korlap menarik bagiannya sendiri dari halaman korlap.',
                'Sends tIDR back to the hub over Fiber at fee 0, which refills the hub → supervisor → city channels. The supervisor redeems their own share from the supervisor page.',
              )}
            </div>
            <div className="row wrap">
              <input
                type="number"
                min={1000}
                step={1000}
                max={2_000_000}
                value={redeemAmt}
                onChange={(e) => setRedeemAmt(Math.max(0, Math.floor(Number(e.target.value))))}
                style={{ width: 130 }}
                aria-label={L('Jumlah', 'Amount')}
              />
              <button className="btn" disabled={redeemAmt <= 0} onClick={() => redeem('city')}>
                {L('Tarik bagian Pemkot', "Redeem the city's share")}
              </button>
            </div>
          </div>
          <div className="card">
            <h3>{L('Riwayat peraturan', 'Regulation history')}</h3>
            <div className="scroll-x">
            <table tabIndex={0} className="cards-sm">
              <thead>
                <tr>
                  <th>v</th>
                  <th>Split</th>
                  <th>Effective (WIB)</th>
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
                      <td className="mono" data-label="Version">v{h.version}</td>
                      <td className="mono" data-label="Split (city/attendant/supervisor)">
                        {h.city}/{h.attendant}/{h.supervisor}
                      </td>
                      <td className="small" data-label="Effective (WIB)">{h.applied_at ? wibDateTime(h.applied_at) : `scheduled ${wibDateTime(h.effective_at)}`}</td>
                      <td className="num" data-label="Reached wallets">{max === null ? '–' : Number.isFinite(max) ? `${(max / 1000).toFixed(1)} s` : 'not yet'}</td>
                      <td className="num" data-label="First payment">{h.first_payment_at && h.applied_at ? `+${((h.first_payment_at - h.applied_at) / 1000).toFixed(1)} s` : '–'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/** The city's queue of motorist reports. A refund sends each share back to the hub over Fiber at fee 0. */
function DisputeQueue() {
  const { lang } = useT();
  const L = (id: string, en: string) => (lang === 'id' ? id : en);
  const { data, reload } = useLive<{ disputes: (Dispute & { receipt: Receipt | null })[] }>('/disputes', 10_000);
  const [busy, setBusy] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  async function act(id: number, action: 'refund' | 'reject') {
    setBusy(id);
    setMsg(null);
    try {
      const d = await api<Dispute>(`/disputes/${id}/resolve`, { action });
      setMsg(`Dispute ${id}: ${DISPUTE_STATUS[d.status] ?? d.status}.`);
      reload();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  const list = data?.disputes ?? [];
  const open = list.filter((d) => d.status === 'open');
  return (
    <div className="card stack">
      <div className="row between wrap">
        <h3 style={{ margin: 0 }}>{lang === 'id' ? 'Laporan pengendara' : 'Motorist reports'} {open.length > 0 && <span className="badge warn">{open.length} {L('terbuka', 'open')}</span>}</h3>
        <MockBadge>{L('pengembalian bank disimulasikan', 'bank refund mocked')}</MockBadge>
      </div>
      <div className="small muted">
        {L(
          'Pengendara melaporkan masalah dari struk, dan jukir bisa menjawab. Kembalikan mengirim bagian jukir, Pemkot dan korlap kembali ke hub sebagai pembayaran Fiber sungguhan tanpa biaya, hanya jika rute balik cukup untuk semuanya; lalu bank mengembalikan tarif ke pengendara (disimulasikan di sini). Setiap keputusan masuk buku audit.',
          "A motorist reports a problem from the receipt, and the attendant can answer. Refund sends the attendant's, the city's and the supervisor's shares back to the hub as real Fiber payments at fee 0, only if the return route can carry all of them; the bank then returns the fare to the motorist (simulated here). Every decision goes into the audit ledger.",
        )}
      </div>
      {list.length === 0 && <div className="small muted">{L('Belum ada laporan.', 'No reports yet.')}</div>}
      {list.slice(0, 12).map((d) => (
        <div key={d.id} className="dispute-row">
          <div>
            <a href={`/receipts/${d.paymentHash}`} className="mono">
              {matchCode(d.paymentHash)}
            </a>{' '}
            · {d.receipt ? `${d.receipt.pointId} · ${rp(d.receipt.tariff)} · ${wib(d.receipt.startedAt)}` : ''}
            <div className="small">{REASON_LABEL[d.reason] ?? d.reason}</div>
            {d.note && <div className="small muted">“{d.note}”</div>}
            {d.attendantReply && <div className="small">
                {L('Jawaban jukir', "Attendant's answer")}: “{d.attendantReply}”
              </div>}
            {d.status === 'open' && !d.attendantReply && <div className="small muted">{L('Jukir belum menjawab.', 'No answer from the attendant yet.')}</div>}
            {d.resolution?.legs && (
              <div className="small muted">
                {d.resolution.legs.map((l) => `${ROLE_LABEL[l.from] ?? l.from} ${rp(l.amount)} ${l.status}`).join(' · ')}
              </div>
            )}
          </div>
          {d.status === 'open' || d.status === 'refund_partial' ? (
            <div className="row wrap">
              <button className="btn" disabled={busy !== null} onClick={() => act(d.id, 'refund')}>
                {busy === d.id ? <span className="spinner" /> : null} {d.status === 'refund_partial' ? L('Ulangi bagian yang gagal', 'Retry the failed legs') : L('Kembalikan', 'Refund')}
              </button>
              {d.status === 'open' && (
                <button className="btn ghost" disabled={busy !== null} onClick={() => act(d.id, 'reject')}>
                  {L('Tolak', 'Reject')}
                </button>
              )}
            </div>
          ) : (
            <span className={`badge ${d.status === 'refunded' ? 'ok' : d.status === 'rejected' ? 'bad' : 'warn'}`}>{DISPUTE_STATUS[d.status]?.split(' · ')[1] ?? d.status}</span>
          )}
        </div>
      ))}
      {msg && <div className={`banner ${/refunded|rejected|Dikembalikan|Ditolak/i.test(msg) ? 'info' : 'bad'} small`}>{msg}</div>}
    </div>
  );
}

/** Exports for the city's books and the audit board: a full ledger and a per-day, per-point summary, for any WIB date range. */
function AuditExport() {
  const { lang } = useT();
  const L = (id: string, en: string) => (lang === 'id' ? id : en);
  const today = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
  const [from, setFrom] = useState(new Date(Date.now() + 7 * 3_600_000 - 6 * 86_400_000).toISOString().slice(0, 10));
  const [to, setTo] = useState(today);
  const q = `?from=${from}&to=${to}`;
  return (
    <div className="stack" style={{ marginTop: 12 }}>
      <div className="row wrap" style={{ gap: 12, alignItems: 'flex-end' }}>
        <label className="field">
          {L('Dari', 'From')} (WIB)
          <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="field">
          {L('Sampai', 'To')} (WIB)
          <input type="date" value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>
      <div className="row wrap">
        <a className="btn ghost" href={`/api/city/audit.csv${q}`} download>
          {L('Buku audit', 'Audit ledger')} (CSV)
        </a>
        <a className="btn ghost" href={`/api/city/daily.csv${q}`} download>
          {L('Total harian per titik', 'Daily totals per point')} (CSV)
        </a>
      </div>
      <div className="small muted">
        {L(
          'Buku audit mencatat setiap pembayaran lunas dan gagal, setiap penarikan, pengembalian dan perubahan peraturan, dengan waktu WIB dan UTC. Setiap baris pembayaran membawa hash-nya, jadi auditor bisa membuka struk publik dan transaksi pendanaan di explorer CKB.',
          'The ledger lists every paid and failed payment, every cash-out, redemption and refund, and every regulation change, with WIB and UTC times. Each payment line carries its hash, so an auditor can open the public receipt and the funding transactions on the CKB explorer.',
        )}
      </div>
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

export function LiquidityCard({ rows, note }: { rows: Liquidity[]; note?: string }) {
  return (
    <div className="card">
      <h3>Channel liquidity (forward direction)</h3>
      {note && <p className="small muted">{note}</p>}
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
  cashOutRoom?: number | null;
  topups?: { id: number; motorist: string; amount: number; status: string; created_at: number }[];
}

export function OperatorPage() {
  const { data, error, reload } = useLive<OperatorView>('/operator', 5000);
  const { lang } = useT();
  const L = (id: string, en: string) => (lang === 'id' ? id : en);
  const [run, setRun] = useState<{ busy: boolean; entries: { verdict: string; reason: string; subject: string | null }[] | null; err: string | null }>({ busy: false, entries: null, err: null });
  async function keeper() {
    setRun({ busy: true, entries: null, err: null });
    try {
      const r = await api<{ entries: { verdict: string; reason: string; subject: string | null }[] }>('/agents/keeper/run', {});
      setRun({ busy: false, entries: r.entries, err: null });
      reload();
    } catch (e) {
      setRun({ busy: false, entries: null, err: (e as Error).message });
    }
  }
  const [adv, setAdv] = useState(100_000);
  const [advBusy, setAdvBusy] = useState(false);
  const [advMsg, setAdvMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function advance() {
    setAdvBusy(true);
    setAdvMsg(null);
    try {
      const r = await api<{ status: string; cashOutRoom: number | null }>('/operator/advance', { amount: adv });
      setAdvMsg(
        r.status === 'Success'
          ? { ok: true, text: `Advanced ${rp(adv)} over Fiber. The return route can now pass back ${rp(r.cashOutRoom ?? 0)}.` }
          : { ok: false, text: `Fiber ${r.status}: nothing moved.` },
      );
      reload();
    } catch (e) {
      setAdvMsg({ ok: false, text: (e as Error).message });
    } finally {
      setAdvBusy(false);
    }
  }
  if (!data) return <Waiting error={error} title="Operator" onRetry={reload} />;
  // An old prepaid channel needs nothing while the same wallet has another channel with money in it.
  const fundedElsewhere = (l: Liquidity) => l.from.startsWith('motorist') && data.liquidity.some((x) => x.from === l.from && x !== l && x.local >= 20_000);
  const quiet = data.liquidity.filter((l) => l.level !== 'ok' && fundedElsewhere(l));
  const attention = data.liquidity.filter((l) => l.level !== 'ok' && !fundedElsewhere(l));
  const offline = data.nodes.filter((n) => !n.online);
  const roomLow = typeof data.cashOutRoom === 'number' && data.cashOutRoom < 20_000;
  return (
    <div className="stack">
      <div>
        <div className="kicker">Operator · city&apos;s bank · hub</div>
        <h1 className="page-title">{L('Node, likuiditas dan penarikan', 'Nodes, liquidity and redemptions')}</h1>
      </div>
      <div className="card stack">
        <h3 style={{ margin: 0 }}>
          {L('Perlu perhatian', 'Needs attention')}{' '}
          {attention.length + offline.length + (roomLow ? 1 : 0) > 0 ? (
            <span className="badge warn">{attention.length + offline.length + (roomLow ? 1 : 0)}</span>
          ) : (
            <span className="badge ok">{L('tidak ada', 'nothing')}</span>
          )}
        </h3>
        {roomLow && (
          <div className="small">
            <b>Return route</b>: the city and the supervisor can pass back only {rp(data.cashOutRoom ?? 0)} right now, so attendant cash-outs, refunds and redemptions wait. The
            room grows with every parking payment, or the bank can advance float below.
          </div>
        )}
        {offline.map((n) => (
          <div key={n.role} className="small">
            <b>{ROLE_LABEL[n.role] ?? n.role}</b>: node offline. Payments to or through it fail with nothing charged until it is back (runbook: restart the node).
          </div>
        ))}
        {attention.map((l) => (
          <div key={`${l.from}-${l.to}-${l.outpoint}`} className="small">
            <b>
              {ROLE_LABEL[l.from] ?? l.from} → {l.to ? (ROLE_LABEL[l.to] ?? l.to) : '?'}
            </b>
            : {l.level === 'empty' ? 'empty' : 'running low'}, {rp(l.local)} of {rp(l.capacity)} on the sending side.{' '}
            {l.from.startsWith('motorist')
              ? 'A motorist wallet with no other funded channel: the bank tops it up (mocked here).'
              : l.from.startsWith('attendant')
                ? 'Cash-outs from this attendant refill it.'
                : 'Attendant cash-outs and city or supervisor redemptions move tIDR back this way; the keeper below runs them.'}
          </div>
        ))}
        {quiet.length > 0 && (
          <details className="small muted">
            <summary>
              {quiet.length} {L('kanal prabayar lama, tidak perlu tindakan', 'older prepaid channels, no action needed')}
            </summary>
            {quiet.map((l) => (
              <div key={`${l.from}-${l.outpoint}`}>
                {ROLE_LABEL[l.from] ?? l.from}: {rp(l.local)} / {rp(l.capacity)}.{' '}
                {L('Dompet ini masih punya kanal lain yang berisi, jadi pembayaran lewat sana. Bank bisa menutupnya.', 'This wallet has another funded channel, so payments go over that one. The bank can close this one.')}
              </div>
            ))}
          </details>
        )}
        <div className="row wrap">
          <input
            type="number"
            min={10_000}
            max={500_000}
            step={10_000}
            value={adv}
            onChange={(e) => setAdv(Math.max(0, Math.floor(Number(e.target.value))))}
            style={{ width: 130 }}
            aria-label="Float to advance"
          />
          <button className="btn" disabled={advBusy || adv <= 0} onClick={advance}>
            {advBusy ? <span className="spinner" /> : null} {L('Talangi rute balik', 'Advance float to the return route')}
          </button>
          <span className="small muted">
            The hub pays the supervisor directly over their channel (fee 0), so cash-outs and refunds can travel back now. It is the bank&apos;s money, recorded as an advance in the
            ledger; it comes back to the hub with the next cash-outs.
          </span>
        </div>
        {advMsg && <div className={`banner ${advMsg.ok ? 'ok' : 'bad'} small`}>{advMsg.text}</div>}
        <div className="row wrap">
          <button className="btn primary" disabled={run.busy} onClick={keeper}>
            {run.busy ? <span className="spinner" /> : null} {L('Jalankan penjaga likuiditas', 'Run the liquidity keeper now')}
          </button>
          <span className="small muted">Cashes attendants out in proportion to what they hold, as far as the return route allows, and lists what still needs a top-up. Real Fiber payments; the bank leg is mocked.</span>
        </div>
        {run.entries && (
          <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
            {run.entries.map((e, i) => (
              <li key={i}>
                <b>{e.verdict}</b>
                {e.subject ? ` · ${ROLE_LABEL[e.subject] ?? e.subject}` : ''}: {e.reason}
              </li>
            ))}
          </ul>
        )}
        {run.err && <div className="banner bad small">{run.err}</div>}
      </div>
      <div className="card">
        <h3>{L('Node (setiap pihak punya kuncinya sendiri)', 'Nodes (each party has its own key)')}</h3>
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
      <div className="card stack">
        <div className="row between wrap">
          <h3 style={{ margin: 0 }}>{L('Permintaan isi saldo', 'Top-up requests')}</h3>
          <MockBadge>{L('QRIS simulasi', 'QRIS simulated')}</MockBadge>
        </div>
        <div className="small muted">
          {L(
            'Setiap isi saldo yang dikonfirmasi motoris di dompetnya. Di pilot, bank menerima pembayaran QRIS ini dan mengisi kanal prabayar motoris sebesar jumlah yang sama; di sini tidak ada uang yang berpindah.',
            "Each top-up a motorist confirmed in the wallet. In a pilot the bank receives this QRIS payment and funds the motorist's prepaid channel with the same amount; here no money moves.",
          )}
        </div>
        {!data.topups?.length && <div className="small muted">{L('Belum ada.', 'None yet.')}</div>}
        {data.topups?.slice(0, 8).map((x) => (
          <div key={x.id} className="row between small">
            <span>
              #{x.id} · {ROLE_LABEL[x.motorist] ?? x.motorist} · {wibDateTime(x.created_at)}
            </span>
            <b className="mono">{rp(x.amount)}</b>
          </div>
        ))}
      </div>
      <div className="card">
        <h3>{L('Penarikan, pengembalian dan talangan', 'Cash-outs, redemptions, refunds and advances')}</h3>
        {data.transfers.length === 0 && <div className="muted small">None yet.</div>}
        <div className="scroll-x">
        <table tabIndex={0}>
          <thead>
            <tr>
              <th>Time (WIB)</th>
              <th>Kind</th>
              <th>From</th>
              <th className="num">Amount</th>
              <th>Fiber status</th>
            </tr>
          </thead>
          <tbody>
            {data.transfers.map((t) => (
              <tr key={t.hash}>
                <td>{wibDateTime(t.created_at)}</td>
                <td>{t.kind}</td>
                <td>{ROLE_LABEL[t.from_role] ?? t.from_role}</td>
                <td className="num">{rp(t.amount)}</td>
                <td>{t.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        <div className="small muted">
          A channel marked low needs a cash-out or a refill before the next busy hour: run the liquidity keeper on <a href="/agents">Agents</a>, or follow{' '}
          <a href="https://github.com/Prashant-thakur77/karcis/blob/main/docs/runbook.md">the runbook</a>.
        </div>
      </div>
    </div>
  );
}

export { SplitLegend };
