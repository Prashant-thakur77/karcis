import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, ApiError, matchCode, rp, useLive, wib, type Config, type Receipt } from '../api';
import { MockBadge, SplitBar, SplitLegend } from '../components';
import { useServerText, useT } from '../i18n';
import { TopUpSheet } from '../topup';

interface ScanResp {
  paymentHash: string;
  invoice: string;
  point: Config['points'][number];
  vehicleClass: 'motorbike' | 'car';
  tariff: number;
  shares: { attendant: number; city: number; supervisor: number; hub: number };
  rates: Record<string, number>;
  split: { city: number; attendant: number; supervisor: number; version: number };
  quotaMet: boolean;
  maxFeeAmount: number;
  maxFeeRate: number;
  expiresAt: number;
}
interface PayResp {
  ok: boolean;
  status: string;
  error?: string;
  humanError?: string;
  scanToPaidMs?: number;
  receipt: Receipt;
}
interface MotoristView {
  balance: number | null;
  /** One payment can spend at most the fullest prepaid channel. */
  largestPayment?: number | null;
  channels?: number;
  prepaidChannel: { outpoint: string; oneWay: boolean; capacity: number } | null;
  recent: Receipt[];
}

type Phase =
  | { k: 'pick' }
  | { k: 'scanning' }
  | { k: 'ticket'; scan: ScanResp }
  | { k: 'paying'; scan: ScanResp; since: number; updating?: boolean }
  | { k: 'paid'; scan: ScanResp; pay: PayResp; clientMs: number }
  | { k: 'failed'; scan?: ScanResp; message: string; code?: string };

export default function Wallet({ embedded = false, persona: fixedPersona }: { embedded?: boolean; persona?: 'motorist-1' | 'motorist-2' }) {
  const { t, lang } = useT();
  const st = useServerText();
  const [params] = useSearchParams();
  const [persona, setPersona] = useState<'motorist-1' | 'motorist-2'>(
    fixedPersona ?? ((localStorage.getItem('karcis-persona') as 'motorist-1') || 'motorist-1'),
  );
  const { data: config } = useLive<Config>('/config', 30_000);
  const { data: me, reload } = useLive<MotoristView>(`/motorist/${persona}`, 8000);
  const [pointId, setPointId] = useState<string>(params.get('point') ?? 'SBY-TJN-01');
  // The vest QR may carry the class; otherwise the wallet remembers the last one used.
  const [vc, setVc] = useState<'motorbike' | 'car'>(
    () => (params.get('class') as 'car' | null) ?? (localStorage.getItem('karcis-class') === 'car' ? 'car' : 'motorbike'),
  );
  useEffect(() => localStorage.setItem('karcis-class', vc), [vc]);
  const [phase, setPhase] = useState<Phase>({ k: 'pick' });
  const [details, setDetails] = useState(false);
  const [camera, setCamera] = useState(false);
  const [topUpNote, setTopUpNote] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (phase.k !== 'ticket') return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [phase.k]);
  const failMessage = (err: Error & { code?: string }) => (err instanceof TypeError || /failed to fetch|network/i.test(err.message) ? t('noSignalPay') : err.message);

  useEffect(() => {
    localStorage.setItem('karcis-persona', persona);
  }, [persona]);

  async function getTicket(p = pointId, v = vc) {
    setPhase({ k: 'scanning' });
    try {
      const scan = await api<ScanResp>('/scan', { pointId: p, vehicleClass: v });
      setPhase({ k: 'ticket', scan });
    } catch (e) {
      const err = e as ApiError;
      setPhase({ k: 'failed', message: failMessage(err), code: err.code });
    }
  }

  async function pay(scan: ScanResp, attempt = 0): Promise<void> {
    if (Date.now() > scan.expiresAt) return setPhase({ k: 'failed', scan, message: t('ticketExpired'), code: 'expired' });
    if (attempt === 0 && typeof me?.balance === 'number' && (me.largestPayment ?? me.balance) < scan.tariff) return setPhase({ k: 'failed', scan, message: t('lowBalance'), code: 'low_balance' });
    const since = performance.now();
    setPhase({ k: 'paying', scan, since });
    try {
      const r = await api<PayResp>('/pay', { paymentHash: scan.paymentHash, persona });
      const clientMs = performance.now() - since;
      if (r.ok) setPhase({ k: 'paid', scan, pay: r, clientMs });
      else setPhase({ k: 'failed', scan, message: r.humanError ?? 'The payment did not go through. Nothing was charged.', code: r.status });
      reload();
    } catch (e) {
      const err = e as ApiError;
      if (err.code === 'split_updating' && attempt < 3) {
        // The city changed the split: get a fresh ticket at the new split and pay it.
        setPhase({ k: 'paying', scan, since, updating: true });
        await new Promise((r) => setTimeout(r, 1500));
        try {
          const fresh = await api<ScanResp>('/scan', { pointId: scan.point.id, vehicleClass: scan.vehicleClass });
          return pay(fresh, attempt + 1);
        } catch (e2) {
          setPhase({ k: 'failed', scan, message: (e2 as Error).message, code: 'split_updating' });
          return;
        }
      }
      setPhase({ k: 'failed', scan, message: failMessage(err), code: err.code });
    }
  }

  const point = config?.points.find((p) => p.id === pointId);

  return (
    <div className="wallet stack">
      {!embedded && (
        <div className="row between wrap">
          <div>
            <div className="kicker">KARCIS wallet</div>
            <h1 className="page-title" style={{ fontSize: 30 }}>
              {t('tagline')}
            </h1>
          </div>
        </div>
      )}

      <div className="card">
        <div className="row between wrap">
          <div>
            <div className="kpi-label">{t('balance')}</div>
            <div className="mono bal-num">
              {me?.balance === null || me?.balance === undefined ? '…' : rp(me.balance)}
            </div>
          </div>
          {!fixedPersona && (
            <select value={persona} onChange={(e) => setPersona(e.target.value as 'motorist-1')} style={{ width: 'auto' }} aria-label="Demo wallet">
              <option value="motorist-1">{lang === 'id' ? 'Dompet demo 1' : 'Demo wallet 1'}</option>
              <option value="motorist-2">{lang === 'id' ? 'Dompet demo 2' : 'Demo wallet 2'}</option>
            </select>
          )}
        </div>
        <div className="row wrap small muted" style={{ marginTop: 6 }}>
          <span>{t('prepaid')}</span>
          <MockBadge>{lang === 'id' ? 'token uji tIDR' : 'tIDR test token'}</MockBadge>
          <MockBadge>{lang === 'id' ? 'dompet demo di server' : 'hosted demo wallet'}</MockBadge>
        </div>
        <div className="row small" style={{ marginTop: 8 }}>
          <button className="btn ghost" style={{ padding: '4px 10px' }} onClick={() => setTopUpNote(true)}>
            {t('topUp')} <MockBadge>{lang === 'id' ? 'simulasi' : 'simulated'}</MockBadge>
          </button>
        </div>
        {topUpNote && <TopUpSheet persona={persona} onClose={() => setTopUpNote(false)} />}
      </div>

      {(phase.k === 'pick' || phase.k === 'scanning') && (
        <div className="card stack">
          <div className="row between">
            <h3 style={{ margin: 0 }}>{t('choosePoint')}</h3>
            {typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia && (
              <button className="btn ghost" aria-pressed={camera} onClick={() => setCamera((c) => !c)}>
                📷 {t('scanVest')}
              </button>
            )}
          </div>
          {!navigator.mediaDevices?.getUserMedia && <div className="small muted">{t('cameraHint')}</div>}
          {config && !point && <div className="banner warn small">{t('unknownPoint')} ({pointId})</div>}
          {camera && (
            <QrScanner
              onResult={(url) => {
                setCamera(false);
                const u = new URL(url, location.origin);
                const p = u.searchParams.get('point');
                if (p) {
                  setPointId(p);
                  void getTicket(p, vc);
                }
              }}
            />
          )}
          <div className="point-pick">
            {config?.points.map((p) => (
              <button key={p.id} className={p.id === pointId ? 'on' : ''} onClick={() => setPointId(p.id)}>
                <b>{p.street}</b> <span className="muted small">· {p.area}</span>
                <div className="small muted">
                  {p.id} · {t('attendant')}: {p.attendantName}
                </div>
              </button>
            ))}
          </div>
          <div className="seg" role="group" aria-label="Vehicle">
            <button className={vc === 'motorbike' ? 'on' : ''} aria-pressed={vc === 'motorbike'} onClick={() => setVc('motorbike')}>
              {t('motorbike')} · {rp(config?.tariffs.motorbike ?? 2000)}
            </button>
            <button className={vc === 'car' ? 'on' : ''} aria-pressed={vc === 'car'} onClick={() => setVc('car')}>
              {t('car')} · {rp(config?.tariffs.car ?? 5000)}
            </button>
          </div>
          <button className={`btn primary big${embedded ? " stick-bottom" : ""}`} disabled={phase.k === 'scanning' || !point} onClick={() => getTicket()}>
            {phase.k === 'scanning' ? <span className="spinner" /> : null} {t('getTicket')}
          </button>
        </div>
      )}

      {(phase.k === 'ticket' || phase.k === 'paying') && (
        <div className="ticket stack" style={{ ['--cut' as string]: '96px' }}>
          <div className="row between">
            <div>
              <div className="kicker">{phase.scan.point.id}</div>
              <div style={{ fontSize: 22, fontWeight: 800 }}>{phase.scan.point.street}</div>
              <div className="small muted">
                {phase.scan.vehicleClass === 'car' ? t('car') : t('motorbike')} · {t('attendant')} {phase.scan.point.attendantName}
              </div>
            </div>
            <div className="mono" style={{ fontSize: 30, fontWeight: 800 }}>
              {rp(phase.scan.tariff)}
            </div>
          </div>
          <hr className="perf" />
          <div className="small muted">{t('whereMoneyGoes')}</div>
          <SplitBar shares={phase.scan.shares} />
          <SplitLegend shares={phase.scan.shares} />
          {phase.scan.quotaMet && <div className="banner ok small">{t('quotaMet')}</div>}
          <div className="small muted">{t('holdsShare')}</div>
          {phase.k === 'ticket' && (
            <div className="small muted" aria-live="off">
              {phase.scan.expiresAt > now
                ? `${t('expiresIn')} ${Math.floor((phase.scan.expiresAt - now) / 60_000)}:${String(Math.floor(((phase.scan.expiresAt - now) % 60_000) / 1000)).padStart(2, '0')}`
                : t('ticketExpired')}
            </div>
          )}
          {phase.k === 'paying' && phase.updating && <div className="banner warn small">{t('splitUpdating')}</div>}
          <button className="btn att big" disabled={phase.k === 'paying'} onClick={() => phase.k === 'ticket' && pay(phase.scan)}>
            {phase.k === 'paying' ? (
              <>
                <span className="spinner" /> {t('paying')}
              </>
            ) : (
              `${t('pay')} ${rp(phase.scan.tariff)}`
            )}
          </button>
          <button className="btn ghost" onClick={() => setDetails((d) => !d)}>
            {t('details')}
          </button>
          {details && <TechDetails scan={phase.scan} />}
        </div>
      )}

      {phase.k === 'paid' && (
        <div className="ticket stack" style={{ ['--cut' as string]: '120px' }}>
          <div className="row between">
            <div>
              <div className="kicker" style={{ color: 'var(--ok)' }}>
                ✓ {t('paid')}
              </div>
              <div style={{ fontSize: 22, fontWeight: 800 }}>
                {phase.scan.point.street} · {rp(phase.scan.tariff)}
              </div>
            </div>
          </div>
          <div>
            <div className="small muted">{t('arrivedIn')}</div>
            <div className="kpi" style={{ color: 'var(--att)' }}>
              {((phase.pay.scanToPaidMs ?? phase.clientMs) / 1000).toFixed(2)} s
            </div>
            <div className="tiny muted">Measured on the server from the Pay call to the attendant&apos;s invoice reading Paid.</div>
          </div>
          <div className="match-box">
            <div className="small">{t('matchCode')}</div>
            <div className="match-code mono">{matchCode(phase.scan.paymentHash)}</div>
            <div className="small">{t('showAttendant')}</div>
          </div>
          <hr className="perf" />
          <SplitBar shares={phase.scan.shares} />
          <SplitLegend shares={phase.scan.shares} />
          <div className="row wrap">
            <Link className="btn" to={`/receipts/${phase.scan.paymentHash}`}>
              {t('receipt')} →
            </Link>
            <button className="btn primary" onClick={() => setPhase({ k: 'pick' })}>
              {t('newTicket')}
            </button>
          </div>
        </div>
      )}

      {phase.k === 'failed' && (
        <div className="card stack">
          <div className="banner bad">
            {st(phase.message)} {!/nothing|tidak ada yang ditagih/i.test(st(phase.message)) && t('nothingCharged')}
          </div>
          <div className="row">
            <button className="btn primary" onClick={() => (phase.scan ? getTicket(phase.scan.point.id, phase.scan.vehicleClass) : setPhase({ k: 'pick' }))}>
              {t('tryAgain')}
            </button>
            <button className="btn ghost" onClick={() => setPhase({ k: 'pick' })}>
              {t('back')}
            </button>
          </div>
          {phase.code && <div className="tiny muted mono">code: {phase.code}</div>}
        </div>
      )}

      {!embedded && me?.recent && me.recent.length > 0 && (
        <div className="card">
          <h3>{t('history')}</h3>
          {me.recent.slice(0, 8).map((r) => (
            <Link key={r.paymentHash} to={`/receipts/${r.paymentHash}`} className="feed-item" style={{ textDecoration: 'none' }}>
              <span className="badge">{r.pointId}</span>
              <span className="small muted feed-when">
                {wib(r.startedAt)}
                {r.status !== 'Success' ? ` · ${r.status}` : ''} · <b className="mono">{matchCode(r.paymentHash)}</b>
                {r.refunded && <span className="feed-flag"> · {t('refunded')}</span>}
                {!r.refunded && r.disputeStatus && r.disputeStatus !== 'rejected' && <span className="feed-flag"> · {t('reported')}</span>}
              </span>
              <span className={`amount${r.refunded ? ' refunded-amt' : ''}`}>{r.refunded ? <s>−{rp(r.tariff)}</s> : `−${rp(r.tariff)}`}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function TechDetails({ scan }: { scan: ScanResp }) {
  return (
    <div className="small stack" style={{ background: 'var(--paper)', padding: 12, borderRadius: 10 }}>
      <div>
        Route: you → hub (fee {scan.rates.hub}) → supervisor (fee rate {scan.rates.supervisor?.toLocaleString('en')} ppm) → city (fee rate{' '}
        {scan.rates.city?.toLocaleString('en')} ppm) → attendant
      </div>
      <div>
        Paid with <code>send_payment</code>, <code>max_fee_amount</code> = {rp(scan.maxFeeAmount)}, <code>max_fee_rate</code> = {scan.maxFeeRate}‰. If the fees on the route
        rise above the cap, Fiber refuses the payment and nothing is charged.
      </div>
      <div className="mono tiny" style={{ wordBreak: 'break-all' }}>
        invoice: {scan.invoice}
      </div>
      <div className="mono tiny">payment hash: {scan.paymentHash}</div>
      <div className="mono tiny">split v{scan.split.version}: city {scan.split.city}% / attendant {scan.split.attendant}% / supervisor {scan.split.supervisor}%</div>
    </div>
  );
}

/**
 * Reads the vest QR with the camera. Uses the browser's own BarcodeDetector where there is one (Chrome on Android) and
 * a small JavaScript decoder everywhere else (Safari on iPhone, Firefox), loaded only when needed.
 */
function QrScanner({ onResult }: { onResult: (text: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // The parent re-renders on every balance poll; keep the camera running across those.
  const done = useRef(onResult);
  done.current = onResult;
  useEffect(() => {
    let stream: MediaStream | undefined;
    let stop = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      } catch {
        setProblem('Kamera tidak diizinkan. Pilih titik parkir dari daftar, atau izinkan kamera di pengaturan browser. · Camera not allowed: pick the point from the list, or allow the camera in the browser settings.');
        return;
      }
      const v = video.current;
      if (!v) return;
      v.srcObject = stream;
      await v.play().catch(() => undefined);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const Native = (window as any).BarcodeDetector;
      const det = Native ? new Native({ formats: ['qr_code'] }) : null;
      const jsQR = det ? null : (await import('jsqr')).default;
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      while (!stop) {
        let text: string | undefined;
        if (det) {
          const codes = await det.detect(v).catch(() => []);
          text = codes[0]?.rawValue;
        } else if (jsQR && ctx && v.videoWidth) {
          const w = Math.min(640, v.videoWidth);
          const h = Math.round((v.videoHeight / v.videoWidth) * w);
          canvas.width = w;
          canvas.height = h;
          ctx.drawImage(v, 0, 0, w, h);
          text = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' })?.data;
        }
        if (text) {
          done.current(text);
          break;
        }
        await new Promise((r) => setTimeout(r, 200));
      }
    })();
    return () => {
      stop = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  if (problem) return <div className="banner warn small">{problem}</div>;
  return <video ref={video} playsInline muted style={{ width: '100%', borderRadius: 12, background: '#000' }} />;
}
