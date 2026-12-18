import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { computeSplit, type SplitResult } from '@karcis/fee-math';
import { rp } from '../api';
import { useT } from '../i18n';

/** Three roles on the same route: the payee at the end, the party whose node sits just before it, and the first party after the hub. */
interface Preset {
  id: string;
  label: string;
  labelId: string;
  note: string;
  noteId: string;
  live: boolean;
  tariff: number;
  roles: [string, string, string]; // [payee, middle, first]
  rolesId: [string, string, string];
  pct: [number, number, number];
}

const PRESETS: Preset[] = [
  {
    id: 'parking',
    label: 'Street parking',
    labelId: 'Parkir tepi jalan',
    note: "Surabaya's 2026 split. This is the one running live on CKB testnet.",
    noteId: 'Pembagian Surabaya 2026. Inilah yang berjalan langsung di CKB testnet.',
    live: true,
    tariff: 2000,
    roles: ['Attendant', 'City', 'Supervisor'],
    rolesId: ['Jukir', 'Pemkot', 'Korlap'],
    pct: [40, 50, 10],
  },
  {
    id: 'ojek',
    label: 'Motorbike taxi fare',
    labelId: 'Ongkos ojek',
    note: 'The driver is paid inside the payment the rider makes; the platform and the driver cooperative take their part on the way.',
    noteId: 'Pengemudi dibayar di dalam pembayaran penumpang; platform dan koperasi pengemudi mengambil bagiannya di perjalanan.',
    live: false,
    tariff: 15000,
    roles: ['Driver', 'Platform', 'Cooperative'],
    rolesId: ['Pengemudi', 'Platform', 'Koperasi'],
    pct: [80, 15, 5],
  },
  {
    id: 'village',
    label: 'Tourist village ticket',
    labelId: 'Tiket desa wisata',
    note: 'An entrance ticket where the village group, the regency and the guide association each get their part at the gate.',
    noteId: 'Tiket masuk di mana Pokdarwis, kabupaten dan himpunan pemandu masing-masing mendapat bagiannya di gerbang.',
    live: false,
    tariff: 10000,
    roles: ['Village group', 'Regency', 'Guides'],
    rolesId: ['Pokdarwis', 'Kabupaten', 'Pemandu'],
    pct: [60, 30, 10],
  },
  {
    id: 'angkot',
    label: 'Minibus fare',
    labelId: 'Ongkos angkot',
    note: 'A route minibus where the driver, the vehicle owner and the route association share each fare.',
    noteId: 'Angkot trayek di mana sopir, pemilik kendaraan dan paguyuban trayek berbagi setiap ongkos.',
    live: false,
    tariff: 5000,
    roles: ['Driver', 'Owner', 'Route assoc.'],
    rolesId: ['Sopir', 'Pemilik', 'Paguyuban'],
    pct: [70, 25, 5],
  },
  {
    id: 'busker',
    label: 'Street performer tip',
    labelId: 'Saweran pengamen',
    note: 'A tip at a busking spot, shared with the venue and the arts community that books the pitch.',
    noteId: 'Saweran di titik mengamen, dibagi dengan pemilik tempat dan komunitas seni yang mengatur lapaknya.',
    live: false,
    tariff: 10000,
    roles: ['Performer', 'Venue', 'Community'],
    rolesId: ['Pengamen', 'Tempat', 'Komunitas'],
    pct: [85, 10, 5],
  },
];

function result(tariff: number, pct: [number, number, number]): { r?: SplitResult; error?: string } {
  try {
    return { r: computeSplit(tariff, { attendant: pct[0], city: pct[1], supervisor: pct[2] }) };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

/** Find the smallest tariff step at which this split is exact, so the designer can suggest a price. */
function exactSteps(pct: [number, number, number], around: number) {
  const out: number[] = [];
  const base = Math.round(around / 100) * 100;
  for (let t = Math.max(100, base - 5000); t <= base + 5000; t += 100) {
    const { r } = result(t, pct);
    if (r?.exact) out.push(t);
  }
  return out.sort((a, b) => Math.abs(a - around) - Math.abs(b - around)).slice(0, 4).sort((a, b) => a - b);
}

/** Design a shared fee for any three parties on the KARCIS route, and get the exact Fiber settings for it. */
export default function UsesPage() {
  const { lang } = useT();
  const id = lang === 'id';
  const L = (i: string, en: string) => (id ? i : en);
  const [params, setParams] = useSearchParams();
  const start = PRESETS.find((p) => p.id === params.get('p')) ?? PRESETS[0]!;
  const [preset, setPreset] = useState(start.id);
  const [tariff, setTariff] = useState(Number(params.get('t')) || start.tariff);
  const [ownRoles, setRoles] = useState<[string, string, string]>(start.roles);
  const [pct, setPct] = useState<[number, number, number]>(start.pct);

  const p = PRESETS.find((x) => x.id === preset);
  // A preset shows its role names in the reader's language; typed names stay as typed.
  const roles: [string, string, string] = p ? (id ? p.rolesId : p.roles) : ownRoles;
  const { r, error } = useMemo(() => result(tariff, pct), [tariff, pct]);
  const sum = pct[0] + pct[1] + pct[2];
  const suggestions = useMemo(() => (r && !r.exact ? exactSteps(pct, tariff) : []), [r, pct, tariff]);

  function pick(x: Preset) {
    setPreset(x.id);
    setTariff(x.tariff);
    setRoles(id ? x.rolesId : x.roles);
    setPct(x.pct);
    setParams({ p: x.id }, { replace: true });
  }
  const setP = (i: number, v: number) => {
    const next = [...pct] as [number, number, number];
    next[i] = Math.max(0, Math.min(100, Math.round(v) || 0));
    setPct(next);
    setPreset('custom');
  };
  const setR = (i: number, v: string) => {
    const next = [...roles] as [string, string, string];
    next[i] = v.slice(0, 24);
    setRoles(next);
    setPreset('custom');
  };

  const shares = r ? [r.expected.attendant, r.expected.city, r.expected.supervisor] : [0, 0, 0];
  const config = r
    ? JSON.stringify(
        {
          invoice: { on: roles[0], amount: Math.floor(r.expected.attendant), udt: 'tIDR' },
          update_channel: [
            { node: roles[1], channel: `${roles[1]} → ${roles[0]}`, tlc_fee_proportional_millionths: r.cityRate },
            { node: roles[2], channel: `${roles[2]} → ${roles[1]}`, tlc_fee_proportional_millionths: r.supervisorRate },
          ],
          send_payment: { max_fee_amount: r.maxFeeAmount, max_fee_rate: r.minMaxFeeRate },
        },
        null,
        2,
      )
    : '';

  return (
    <div className="stack uses">
      <div>
        <div className="kicker">{L('Di luar parkir', 'Beyond parking')}</div>
        <h1 className="page-title">{L('Bagi biaya bersama apa pun', 'Split any shared fee')}</h1>
        <p className="lead-app">
          {L(
            'Rute yang sama bisa dipakai di mana pun satu pembayaran harus dibagi antara tiga pihak. Pilih contoh atau ketik sendiri: halaman ini menghitung tarif biaya yang akan ditarik setiap node, apakah setiap bagian pas sampai rupiah, dan pengaturan untuk menjalankannya di Fiber.',
            'The same route works wherever one payment has to be shared between three parties. Pick a case or type your own: the page works out the fee rates each node would charge, whether every share comes out to the exact rupiah, and the settings to run it on Fiber.',
          )}
        </p>
      </div>

      <div className="uses-presets" role="group" aria-label={L('Contoh kasus', 'Example cases')}>
        {PRESETS.map((x) => (
          <button key={x.id} className={`chip-btn${preset === x.id ? ' on' : ''}`} aria-pressed={preset === x.id} onClick={() => pick(x)}>
            {id ? x.labelId : x.label}
          </button>
        ))}
        {preset === 'custom' && <span className="chip-btn on">{L('Buatan Anda', 'Your own')}</span>}
      </div>

      <section className="card stack">
        <div className="row between">
          <h2 className="h-card" style={{ margin: 0 }}>
            {p ? (id ? p.labelId : p.label) : L('Pembagian buatan Anda', 'Your own split')}
          </h2>
          <span className={`badge ${p?.live ? 'ok' : ''}`}>{p?.live ? L('langsung di testnet', 'live on testnet') : L('hanya kalkulator', 'calculator only')}</span>
        </div>
        {p && <div className="small muted">{id ? p.noteId : p.note}</div>}

        <div className="uses-grid">
          <label className="uses-field">
            <span>{L('Harga dibayar (Rp)', 'Price paid (Rp)')}</span>
            <input type="number" min={100} max={10_000_000} step={100} value={tariff} onChange={(e) => setTariff(Math.max(1, Math.round(Number(e.target.value)) || 1))} />
          </label>
          {[0, 1, 2].map((i) => (
            <div className="uses-role" key={i}>
              <label className="uses-field">
                <span>
                  {i === 0
                    ? L('Dibayar lewat invoice', 'Paid by invoice')
                    : i === 1
                      ? L('Menyimpan biaya (lompatan terakhir)', 'Keeps a fee (last hop)')
                      : L('Menyimpan biaya (lompatan pertama)', 'Keeps a fee (first hop)')}
                </span>
                <input value={roles[i]} onChange={(e) => setR(i, e.target.value)} aria-label={L(`Nama peran ${i + 1}`, `Role ${i + 1} name`)} />
              </label>
              <label className="uses-field pct">
                <span>%</span>
                <input type="number" min={0} max={100} value={pct[i]} onChange={(e) => setP(i, Number(e.target.value))} aria-label={L(`Persen ${roles[i]}`, `${roles[i]} percent`)} />
              </label>
            </div>
          ))}
        </div>
        {sum !== 100 && <div className="banner bad small">{L(`Jumlah bagian ${sum}%, bukan 100%.`, `The shares add up to ${sum}%, not 100%.`)}</div>}
        {error && sum === 100 && <div className="banner bad small">{error}</div>}
      </section>

      {r && (
        <section className="card stack" aria-live="polite">
          <div className="row between">
            <h2 className="h-card" style={{ margin: 0 }}>
              {L(`Satu pembayaran ${rp(tariff)}`, `One payment of ${rp(tariff)}`)}
            </h2>
            <span className={`badge ${r.exact ? 'ok' : 'warn'}`}>{r.exact ? L('pas sampai rupiah', 'exact to the rupiah') : L('tidak pas', 'not exact')}</span>
          </div>
          <ol className="uses-route">
            <li>
              <b>{L('Pembayar', 'Payer')}</b>
              <span>{L(`mengirim ${rp(tariff)}`, `sends ${rp(tariff)}`)}</span>
            </li>
            <li>
              <b>Hub</b>
              <span>{L('biaya 0', 'fee 0')}</span>
            </li>
            <li>
              <b>{roles[2]}</b>
              <span>
                {L('menyimpan', 'keeps')} {rp(r.fees.supervisor)} · {r.supervisorRate.toLocaleString('en-US')} ppm
              </span>
            </li>
            <li>
              <b>{roles[1]}</b>
              <span>
                {L('menyimpan', 'keeps')} {rp(r.fees.city)} · {r.cityRate.toLocaleString('en-US')} ppm
              </span>
            </li>
            <li className="end">
              <b>{roles[0]}</b>
              <span>invoice {rp(Math.floor(r.expected.attendant))}</span>
            </li>
          </ol>
          <div className="uses-bar" aria-hidden>
            {shares.map((v, i) => (
              <span key={i} style={{ flexGrow: Math.max(v, 0.0001) }} className={`seg s${i}`}>
                {roles[i]} {pct[i]}%
              </span>
            ))}
          </div>
          {!r.exact && (
            <div className="small">
              {r.reason}.{' '}
              {suggestions.length > 0
                ? L(`Harga di dekatnya yang terbagi pas: ${suggestions.map((t) => rp(t)).join(', ')}.`, `Prices near this one that split exactly: ${suggestions.map((t) => rp(t)).join(', ')}.`)
                : L('Coba harga kelipatan 100.', 'Try a price that is a multiple of 100.')}
            </div>
          )}
          <div className="small muted">
            {L(
              `Batas biaya pembayar ${rp(r.maxFeeAmount)} (harga dikurangi invoice), jadi jika sebuah node menaikkan biayanya, pembayaran gagal alih-alih menagih lebih.`,
              `The payer's fee cap is ${rp(r.maxFeeAmount)} (the price minus the invoice), so if a node raises its fee the payment fails instead of charging more.`,
            )}
          </div>
          <details>
            <summary>{L('Pengaturan Fiber untuk pembagian ini', 'Fiber settings for this split')}</summary>
            <pre className="uses-code">{config}</pre>
          </details>
        </section>
      )}

      <div className="small muted">
        {L(
          'Hanya parkir tepi jalan yang berjalan di jaringan testnet di balik situs ini. Contoh lain dihitung dengan rumus biaya yang sama seperti pembayaran langsung; bagian, tarif dan batas biayanya adalah yang dibutuhkan node-node tersebut.',
          'Only street parking runs on the testnet network behind this site. The other cases are worked out with the same fee maths the live payments use; the shares, rates and fee cap are what those nodes would need.',
        )}
      </div>
    </div>
  );
}
