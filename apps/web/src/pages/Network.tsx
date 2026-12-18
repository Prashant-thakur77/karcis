import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, rp, short, useEvents, useLive, ROLE_LABEL, type Receipt } from '../api';
import { useT, useServerText } from '../i18n';

interface Node {
  role: string;
  pubkey: string | null;
  online: boolean;
}
interface Chan {
  from: string;
  to: string | null;
  local: number;
  remote: number;
  capacity: number;
  level: 'ok' | 'low' | 'empty' | 'offline';
  outpoint: string | null;
  feeRate: number | null;
  pendingTlcs: number;
}
interface Operator {
  nodes: Node[];
  liquidity: Chan[];
}

/** Where each node sits on the map (viewBox 1000 x 520), route order left to right. */
const POS: Record<string, [number, number]> = {
  'motorist-1': [90, 150],
  'motorist-2': [90, 370],
  hub: [290, 260],
  supervisor: [490, 260],
  city: [690, 260],
  'attendant-a': [900, 110],
  'attendant-b': [900, 260],
  'attendant-c': [900, 410],
};
/** Phone layout: the same route top to bottom (viewBox 440 x 880). */
const POS_V: Record<string, [number, number]> = {
  'motorist-1': [110, 70],
  'motorist-2': [330, 70],
  hub: [220, 240],
  supervisor: [220, 410],
  city: [220, 580],
  'attendant-a': [60, 790],
  'attendant-b': [220, 790],
  'attendant-c': [380, 790],
};
const SPINE = new Set(['hub', 'supervisor', 'city']);
function useNarrow() {
  const q = '(max-width: 700px)';
  const [n, setN] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setN(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return n;
}
const COLOR: Record<string, string> = {
  hub: 'var(--hub)',
  supervisor: 'var(--sup-fill)',
  city: 'var(--city-fill)',
  'attendant-a': 'var(--att-fill)',
  'attendant-b': 'var(--att-fill)',
  'attendant-c': 'var(--att-fill)',
  'motorist-1': 'var(--ink)',
  'motorist-2': 'var(--ink)',
};
const INITIAL: Record<string, string> = { hub: 'H', supervisor: 'S', city: 'C', 'attendant-a': 'A', 'attendant-b': 'B', 'attendant-c': 'C', 'motorist-1': 'M1', 'motorist-2': 'M2' };
const ROLE_ID: Record<string, string> = {
  hub: 'Hub (operator / bank)',
  supervisor: 'Korlap',
  city: 'Pemkot',
  'attendant-a': 'Jukir A',
  'attendant-b': 'Jukir B',
  'attendant-c': 'Jukir C',
  'motorist-1': 'Pengendara demo 1',
  'motorist-2': 'Pengendara demo 2',
};
const roleName = (role: string, id: boolean) => (id ? ROLE_ID : ROLE_LABEL)[role] ?? role;
const nodeLabel = (role: string, id = false) => roleName(role, id).replace(' (operator / bank)', '');
const LEVEL_ID: Record<string, string> = { ok: 'baik', low: 'rendah', empty: 'kosong', offline: 'mati' };
const EXPLORER = 'https://testnet.explorer.nervos.org/transaction/';
const reduce = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** One edge per node pair: channels between the same two nodes are added up. */
function pairs(liq: Chan[]) {
  const m = new Map<string, Chan & { channels: number }>();
  for (const c of liq) {
    if (!c.to) continue;
    const k = `${c.from}>${c.to}`;
    const prev = m.get(k);
    if (!prev) m.set(k, { ...c, channels: 1 });
    else
      m.set(k, {
        ...prev,
        local: prev.local + c.local,
        remote: prev.remote + c.remote,
        capacity: prev.capacity + c.capacity,
        level: prev.level === 'ok' || c.level === 'ok' ? 'ok' : prev.level === 'low' || c.level === 'low' ? 'low' : 'empty',
        channels: prev.channels + 1,
      });
  }
  return [...m.values()];
}

interface Flow {
  id: string;
  hops: string[];
  gains: Record<string, number>;
  at: number;
}

/** Live map of the eight KARCIS nodes and the channels between them, with each payment drawn as it happens. */
export default function NetworkPage() {
  const { data, reload } = useLive<Operator>('/operator', 15_000);
  const [sel, setSel] = useState<string>('city');
  const { lang } = useT();
  const id = lang === 'id';
  const L = (i: string, en: string) => (id ? i : en);
  const srv = useServerText();
  const [flows, setFlows] = useState<Receipt[]>([]);
  const [anim, setAnim] = useState<Flow | null>(null);
  const [t, setT] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const raf = useRef<number | null>(null);
  const v = useNarrow();
  const P = v ? POS_V : POS;
  const TW = v ? 96 : 88;

  const play = useCallback((r: Receipt) => {
    const payer = r.payer ?? 'motorist-1';
    const flow: Flow = {
      id: r.paymentHash,
      hops: [payer, 'hub', 'supervisor', 'city', r.attendant],
      gains: { hub: r.shares.hub, supervisor: r.shares.supervisor, city: r.shares.city, [r.attendant]: r.shares.attendant },
      at: Date.now(),
    };
    setFlows((f) => [r, ...f.filter((x) => x.paymentHash !== r.paymentHash)].slice(0, 6));
    if (raf.current) cancelAnimationFrame(raf.current);
    setAnim(flow);
    if (reduce()) {
      setT(1);
      return;
    }
    const start = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / 1800);
      setT(p);
      if (p < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  }, []);

  useEffect(() => () => void (raf.current && cancelAnimationFrame(raf.current)), []);

  useEffect(() => {
    api<{ receipts: Receipt[] }>('/receipts?limit=6')
      .then((d) => setFlows(d.receipts.filter((r) => r.status === 'Success')))
      .catch(() => {});
  }, []);

  useEvents((e) => {
    if (e.type === 'payment' && e.receipt.status === 'Success') {
      play(e.receipt);
      setTimeout(reload, 900);
    }
  });

  async function send() {
    setBusy(true);
    setMsg(null);
    try {
      const scan = await api<{ paymentHash: string }>('/scan', { pointId: 'SBY-TJN-01', vehicleClass: 'motorbike' });
      const r = await api<{ ok?: boolean; status?: string; payToSuccessMs?: number }>('/pay', { paymentHash: scan.paymentHash, persona: 'motorist-1' });
      const secs = ((r.payToSuccessMs ?? 0) / 1000).toFixed(2);
      setMsg(
        r.status === 'Success'
          ? L(`Dibayar dalam ${secs.replace('.', ',')} dtk. Lihat pembayaran melintasi peta.`, `Paid in ${secs} s. Watch it cross the map.`)
          : L(`Tidak dibayar: ${r.status}. Tidak ada yang ditagih.`, `Not paid: ${r.status}. Nothing was charged.`),
      );
    } catch (e) {
      setMsg(L(`Tidak dibayar: ${srv((e as Error).message)} Tidak ada yang ditagih.`, `Not paid: ${(e as Error).message}. Nothing was charged.`));
    } finally {
      setBusy(false);
    }
  }

  const nodes = data?.nodes ?? [];
  const edges = pairs(data?.liquidity ?? []);
  const online = (role: string) => nodes.find((n) => n.role === role)?.online ?? false;

  // Where the moving token is, and which nodes it has already passed.
  let token: [number, number] | null = null;
  let reached = 0;
  if (anim && t < 1.25) {
    const segs = anim.hops.length - 1;
    const f = Math.min(t, 0.9999) * segs;
    const i = Math.floor(f);
    const a = P[anim.hops[i]!]!;
    const b = P[anim.hops[i + 1]!]!;
    const k = f - i;
    const ease = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
    token = t >= 1 ? null : [a[0] + (b[0] - a[0]) * ease, a[1] + (b[1] - a[1]) * ease];
    reached = t >= 1 ? anim.hops.length : i + 1;
  }
  const passed = new Set(anim ? anim.hops.slice(0, reached) : []);

  const selNode = nodes.find((n) => n.role === sel);
  const selChans = (data?.liquidity ?? []).filter((c) => c.from === sel || c.to === sel);

  return (
    <div className="stack net">
      <div>
        <div className="kicker">{L('Jaringannya', 'The network')}</div>
        <h1 className="page-title">{L('Delapan node, satu rute, langsung', 'Eight nodes, one route, live')}</h1>
        <p className="lead-app">
          {L(
            'Inilah jaringan Fiber di balik setiap pembayaran KARCIS, dibaca dari node setiap beberapa detik. Setiap garis adalah kanal pembayaran dengan saldo di sisi pengirim dan tarif biaya yang ditetapkan pemiliknya. Saat ada yang membayar, pembayaran melintasi peta dan setiap node menunjukkan bagian yang ia simpan.',
            'This is the Fiber network behind every KARCIS payment, read from the nodes every few seconds. Each line is a payment channel with its balance on the sending side and the fee rate its owner set. When anyone pays, the payment crosses the map and each node shows what it kept.',
          )}
        </p>
      </div>

      <section className="card net-map-card" aria-labelledby="map-h">
        <div className="net-bar">
          <h2 className="h-card" id="map-h" style={{ margin: 0 }}>
            {L('Peta rute', 'Route map')}
          </h2>
          <button className="btn primary" onClick={send} disabled={busy}>
            {busy ? L('Membayar di testnet…', 'Paying on testnet…') : L('Kirim Rp2.000 melintasinya', 'Send Rp2.000 across it')}
          </button>
        </div>
        {msg && (
          <p className="small" role="status">
            {msg}
          </p>
        )}
        <div className="net-map-wrap">
          <svg className={`net-map ${v ? 'v' : ''}`} viewBox={v ? '0 0 440 880' : '0 50 1000 430'} role="group" aria-label={L('Peta delapan node KARCIS dan kanal pembayaran di antaranya. Tabel di bawah memuat kanal yang sama.', 'Map of the eight KARCIS nodes and the payment channels between them. The table below lists the same channels.')}>
            {edges.map((e) => {
              const a = P[e.from];
              const b = e.to ? P[e.to] : undefined;
              if (!a || !b) return null;
              const share = e.capacity ? e.local / e.capacity : 0;
              const at = v && e.from === 'city' ? 0.7 : 0.5;
              const mx = a[0] + (b[0] - a[0]) * at;
              const my = a[1] + (b[1] - a[1]) * at;
              const payer = e.from.startsWith('motorist');
              const rate = payer ? L('prabayar', 'prepaid') : e.feeRate === null ? '–' : e.feeRate === 0 ? L('biaya 0', 'fee 0') : v ? e.feeRate.toLocaleString('en') : `${e.feeRate.toLocaleString('en')} ppm`;
              const hot = anim && passed.has(e.from) && passed.has(e.to!) && anim.hops.indexOf(e.to!) === anim.hops.indexOf(e.from) + 1;
              return (
                <g key={`${e.from}>${e.to}`} className={`net-edge ${e.level} ${hot ? 'hot' : ''}`}>
                  <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
                  <g transform={`translate(${mx - TW / 2} ${my - 17})`}>
                    <rect className="net-tag" width={TW} height="34" rx="3" />
                    <text x={TW / 2} y="13" textAnchor="middle" className="net-rate">
                      {rate}
                    </text>
                    <rect x="8" y="20" width={TW - 16} height="6" className="net-cap" />
                    <rect x="8" y="20" width={Math.max(1, (TW - 16) * share)} height="6" className={`net-local ${e.level}`} />
                  </g>
                </g>
              );
            })}
            {Object.entries(P).map(([role, [x, y]]) => {
              const side = v && SPINE.has(role);
              const gain = anim && passed.has(role) ? anim.gains[role] : undefined;
              return (
                <g
                  key={role}
                  className={`net-node ${sel === role ? 'sel' : ''} ${online(role) ? '' : 'off'}`}
                  transform={`translate(${x} ${y})`}
                  tabIndex={0}
                  role="button"
                  aria-pressed={sel === role}
                  onClick={() => setSel(role)}
                  onKeyDown={(ev) => (ev.key === 'Enter' || ev.key === ' ') && (ev.preventDefault(), setSel(role))}
                >
                  <circle r="30" style={{ fill: COLOR[role] }} />
                  <text className="net-init" textAnchor="middle" y="6" aria-hidden="true">
                    {INITIAL[role]}
                  </text>
                  <text className="net-label" textAnchor={side ? 'start' : 'middle'} x={side ? 42 : 0} y={side ? 6 : 50}>
                    {nodeLabel(role, id)}
                  </text>
                  {gain !== undefined && gain > 0 && (
                    <text className="net-gain" textAnchor={side ? 'end' : 'middle'} x={side ? -42 : 0} y={side ? 6 : -40} aria-hidden="true">
                      +{rp(gain)}
                    </text>
                  )}
                </g>
              );
            })}
            {token && <circle className="net-token" cx={token[0]} cy={token[1]} r="11" />}
          </svg>
        </div>
        <div className="net-legend small muted">
          <span>
            <i className="net-sw ok" /> {L('saldo di sisi pengirim', 'balance on the sending side')}
          </span>
          <span>
            <i className="net-sw low" /> {L('rendah, perlu diisi ulang', 'low, a refill is due')}
          </span>
          <span>
            {L(
              'Tarif biaya dalam bagian per juta dari jumlah yang diteruskan; pembayar tidak membayar biaya di kanal prabayarnya sendiri',
              'Fee rates in parts per million of the amount forwarded; the payer pays no fee on its own prepaid channel',
            )}
          </span>
        </div>
      </section>

      <div className="net-cols">
        <section className="card stack" aria-labelledby="node-h">
          <h2 className="h-card" id="node-h" style={{ margin: 0 }}>
            {roleName(sel, id)}
          </h2>
          <div className="small">
            <span className={`badge ${selNode?.online ? 'ok' : 'bad'}`}>{selNode?.online ? L('Menyala', 'Online') : L('Mati', 'Offline')}</span>
          </div>
          <div className="small mono net-key">{selNode?.pubkey ?? '–'}</div>
          <ul className="net-chans">
            {selChans.map((c) => (
              <li key={`${c.from}${c.to}${c.outpoint}`}>
                <b>
                  {c.from} → {c.to}
                </b>{' '}
                <span className="mono">{rp(c.local)}</span> {L(`dari ${rp(c.capacity)} di sisi pengirim`, `of ${rp(c.capacity)} on the sending side`)} ·{' '}
                {c.feeRate === null ? '–' : `${c.feeRate.toLocaleString('en')} ppm`}
                {c.outpoint && (
                  <>
                    {' '}
                    ·{' '}
                    <a href={EXPLORER + c.outpoint.slice(0, 66)} target="_blank" rel="noreferrer">
                      {L('tx pendanaan', 'funding tx')}
                    </a>
                  </>
                )}
              </li>
            ))}
            {!selChans.length && <li className="muted">{L('Tidak ada kanal maju dari node ini.', 'No forward channels from this node.')}</li>}
          </ul>
          <p className="small muted">
            {L(
              'Pilih node mana pun di peta. Hanya arah pembayaran setiap kanal yang ditampilkan; pencairan berjalan kembali lewat kanal yang sama dengan biaya 0.',
              'Pick any node on the map. Only the paying direction of each channel is shown; cash-outs run back along the same channels at fee 0.',
            )}
          </p>
        </section>

        <section className="card stack" aria-labelledby="flows-h">
          <h2 className="h-card" id="flows-h" style={{ margin: 0 }}>
            {L('Pembayaran terbaru di rute ini', 'Latest payments across the route')}
          </h2>
          <ol className="net-flows">
            {flows.map((r) => (
              <li key={r.paymentHash}>
                <Link to={`/receipts/${r.paymentHash}`} className="mono">
                  {short(r.paymentHash)}
                </Link>{' '}
                {rp(r.tariff)} · {L('jukir', 'attendant')} {rp(r.shares.attendant)}, {L('Pemkot', 'city')} {rp(r.shares.city)}, {L('korlap', 'supervisor')} {rp(r.shares.supervisor)}
                {r.scanToPaidMs !== null && (
                  <span className="muted"> · {id ? `${(r.scanToPaidMs / 1000).toFixed(2).replace('.', ',')} dtk` : `${(r.scanToPaidMs / 1000).toFixed(2)} s`}</span>
                )}
              </li>
            ))}
            {!flows.length && <li className="muted">{L('Belum ada pembayaran.', 'No payments yet.')}</li>}
          </ol>
        </section>
      </div>

      <section className="card stack" aria-labelledby="tbl-h">
        <h2 className="h-card" id="tbl-h" style={{ margin: 0 }}>
          {L('Semua kanal di rute', 'Every channel on the route')}
        </h2>
        <div className="scroll-x" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">{L('Dari → ke', 'From → to')}</th>
                <th scope="col">{L('Sisi pengirim', 'Sending side')}</th>
                <th scope="col">{L('Kapasitas', 'Capacity')}</th>
                <th scope="col">{L('Tarif biaya', 'Fee rate')}</th>
                <th scope="col">{L('Status', 'State')}</th>
                <th scope="col">{L('Di chain', 'On chain')}</th>
              </tr>
            </thead>
            <tbody>
              {(data?.liquidity ?? [])
                .filter((c) => c.to)
                .map((c) => (
                  <tr key={`${c.from}${c.to}${c.outpoint}`}>
                    <td>
                      {c.from} → {c.to}
                    </td>
                    <td className="mono">{rp(c.local)}</td>
                    <td className="mono">{rp(c.capacity)}</td>
                    <td className="mono">{c.feeRate === null ? '–' : c.feeRate.toLocaleString('en')}</td>
                    <td>
                      <span className={`badge ${c.level === 'ok' ? 'ok' : c.level === 'low' ? 'warn' : 'bad'}`}>{id ? (LEVEL_ID[c.level] ?? c.level) : c.level}</span>
                    </td>
                    <td>
                      {c.outpoint ? (
                        <a href={EXPLORER + c.outpoint.slice(0, 66)} target="_blank" rel="noreferrer" className="mono small">
                          {short(c.outpoint.slice(0, 66))}
                        </a>
                      ) : (
                        '–'
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <p className="small muted">
          {L(
            'Saldo dalam tIDR, token uji di mana 1 unit mewakili Rp1. Semua node berjalan di satu server pada versi ini; lihat',
            'Balances are tIDR, a test token where 1 unit stands for Rp1. Every node runs on one server in this build; see',
          )}{' '}
          <Link to="/check">{L('Cek langsung', 'Check it live')}</Link> {L('untuk apa yang diuji ulang di setiap kunjungan.', 'for what is re-tested on each visit.')}
        </p>
      </section>
    </div>
  );
}
